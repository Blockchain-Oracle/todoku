// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControlDefaultAdminRules} from
    "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice The QIEDEX router (a Uniswap V2 Router02 clone). It refunds leftover native QIE to msg.sender.
interface IQiedexRouter {
    function swapETHForExactTokens(uint256 amountOut, address[] calldata path, address to, uint256 deadline)
        external
        payable
        returns (uint256[] memory amounts);
}

/// @title TodokuEscrow
/// @notice Holds each bill payment until the bill is delivered. On delivery the operator releases it to the
/// treasury; on failure the operator refunds the payer; and after `RECLAIM_DELAY` the payer can take it back
/// themselves, whatever the operator does. Payments arrive in QUSDC, or in native QIE swapped on QIEDEX into an
/// exact QUSDC amount inside the same transaction. Drop pots hold a funder's budget and turn each claim into a
/// normal held order.
/// @dev Escrowed QUSDC can only ever leave to the treasury, the stored payer, or a pot's funder. Events carry
/// order ids and amounts only, never phone or meter numbers. Not upgradeable by design.
contract TodokuEscrow is AccessControlDefaultAdminRules, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ── Roles ────────────────────────────────────────────────────────────────────────────────────
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    // ── Types ────────────────────────────────────────────────────────────────────────────────────
    enum Status {
        None,
        Held,
        Released,
        Refunded,
        Reclaimed
    }

    enum Asset {
        QUSDC,
        QIE
    }

    /// @dev One storage slot: 160 + 56 + 32 + 8 bits.
    struct Order {
        address payer;
        uint56 amount;
        uint32 paidAt;
        Status status;
    }

    struct Pot {
        address funder;
        uint64 balance;
        uint32 endsAt;
        uint64 perClaim;
        uint32 claims;
    }

    /// @notice A quote signed by the backend. One order is a length-1 array; an agent bulk sale has up to
    /// `maxLines` lines, each its own order.
    struct Quote {
        address payer;
        bytes32[] orderIds;
        uint256[] amounts;
        uint256 expiry;
    }

    struct PotQuote {
        bytes32 potId;
        address funder;
        uint256 amount;
        uint256 perClaim;
        uint256 endsAt;
        uint256 expiry;
    }

    /// @dev EIP-712 is computed here directly: OpenZeppelin 5.6's EIP712 imports Strings → Bytes, which uses
    /// `mcopy`, an opcode QIE (Paris + PUSH0) does not have.
    string public constant EIP712_NAME = "TodokuEscrow";
    string public constant EIP712_VERSION = "1";
    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    bytes32 private constant QUOTE_TYPEHASH =
        keccak256("Quote(address payer,bytes32[] orderIds,uint256[] amounts,uint256 expiry)");
    bytes32 private constant POT_QUOTE_TYPEHASH = keccak256(
        "PotQuote(bytes32 potId,address funder,uint256 amount,uint256 perClaim,uint256 endsAt,uint256 expiry)"
    );

    // ── Immutables ───────────────────────────────────────────────────────────────────────────────
    IERC20 public immutable QUSDC;
    IQiedexRouter public immutable ROUTER;
    address public immutable WQIE;
    /// @notice After this long, the payer can reclaim a held order themselves.
    uint256 public immutable RECLAIM_DELAY;
    /// @notice The shortest reclaim window this contract accepts (staging deployments use it).
    uint256 public constant MIN_RECLAIM_DELAY = 10 minutes;
    bytes32 private immutable _CACHED_DOMAIN_SEPARATOR;
    uint256 private immutable _CACHED_CHAIN_ID;

    // ── State ────────────────────────────────────────────────────────────────────────────────────
    mapping(bytes32 orderId => Order) private _orders;
    mapping(bytes32 potId => Pot) private _pots;
    mapping(bytes32 orderId => bytes32 potId) public orderPot;

    address public treasury;
    address public quoteSigner;
    /// @notice Largest single order, in QUSDC base units (6 decimals).
    uint256 public maxOrder;
    /// @notice Largest single payment (sum of lines), in QUSDC base units.
    uint256 public maxPayTotal;
    /// @notice Largest pot balance, in QUSDC base units.
    uint256 public maxPotBalance;
    /// @notice Most lines in one quote.
    uint256 public maxLines;
    /// @notice QUSDC owed to payers and funders: held orders plus pot balances.
    uint256 public totalLiabilities;

    // ── Events ───────────────────────────────────────────────────────────────────────────────────
    event OrderPaid(bytes32 indexed orderId, address indexed payer, uint256 amount, Asset asset);
    event PaymentReceived(address indexed payer, Asset asset, uint256 totalQusdc, uint256 qieSpent);
    event OrderReleased(bytes32 indexed orderId, uint256 amount);
    event OrderRefunded(bytes32 indexed orderId, address indexed to, uint256 amount, uint8 reason);
    event OrderRefundedToPot(bytes32 indexed orderId, bytes32 indexed potId, uint256 amount, uint8 reason);
    event OrderReclaimed(bytes32 indexed orderId, address indexed to, uint256 amount);
    event PotFunded(bytes32 indexed potId, address indexed funder, uint256 amount, uint256 endsAt, Asset asset);
    event PotOrderCreated(bytes32 indexed potId, bytes32 indexed orderId, uint256 amount);
    event PotReclaimed(bytes32 indexed potId, address indexed funder, uint256 amount);
    event TreasuryUpdated(address treasury);
    event QuoteSignerUpdated(address quoteSigner);
    event LimitsUpdated(uint256 maxOrder, uint256 maxPayTotal, uint256 maxPotBalance, uint256 maxLines);
    event ExcessSwept(address indexed to, uint256 amount);

    // ── Errors ───────────────────────────────────────────────────────────────────────────────────
    error ZeroAddress();
    error ReclaimDelayTooShort();
    error QuoteExpired();
    error WrongPayer();
    error BadSignature();
    error BadLines();
    error AmountOutOfRange();
    error OrderExists(bytes32 orderId);
    error NotHeld(bytes32 orderId);
    error NotPayer();
    error TooEarly();
    error QusdcMismatch();
    error QieRefundFailed();
    error OnlyRouter();
    error PotEnded();
    error PotMismatch();
    error PotNotEnded();
    error PotTooLarge();
    error PotEmpty();
    error NothingToSweep();

    /// @notice Constructor arguments, grouped to keep the constructor within the EVM stack limit.
    struct Config {
        address admin;
        uint48 adminTransferDelay;
        address operator;
        address pauser;
        address treasury;
        address quoteSigner;
        address qusdc;
        address router;
        address wqie;
        uint256 reclaimDelay;
        uint256 maxOrder;
        uint256 maxPayTotal;
        uint256 maxPotBalance;
        uint256 maxLines;
    }

    constructor(Config memory config) AccessControlDefaultAdminRules(config.adminTransferDelay, config.admin) {
        if (
            config.operator == address(0) || config.pauser == address(0) || config.treasury == address(0)
                || config.quoteSigner == address(0) || config.qusdc == address(0) || config.router == address(0)
                || config.wqie == address(0)
        ) revert ZeroAddress();
        if (config.reclaimDelay < MIN_RECLAIM_DELAY) revert ReclaimDelayTooShort();

        QUSDC = IERC20(config.qusdc);
        ROUTER = IQiedexRouter(config.router);
        WQIE = config.wqie;
        RECLAIM_DELAY = config.reclaimDelay;
        _CACHED_CHAIN_ID = block.chainid;
        _CACHED_DOMAIN_SEPARATOR = _buildDomainSeparator();

        _grantRole(OPERATOR_ROLE, config.operator);
        _grantRole(PAUSER_ROLE, config.pauser);

        treasury = config.treasury;
        quoteSigner = config.quoteSigner;
        _setLimits(config.maxOrder, config.maxPayTotal, config.maxPotBalance, config.maxLines);
    }

    // ── Paying ───────────────────────────────────────────────────────────────────────────────────

    /// @notice Pay one or more orders with native QIE. The QIE is swapped on QIEDEX into exactly the quoted
    /// QUSDC; leftover QIE goes straight back to the payer.
    function payWithQIE(Quote calldata q, bytes calldata signature) external payable nonReentrant whenNotPaused {
        uint256 total = _openOrders(q, signature, Asset.QIE);

        address[] memory path = new address[](2);
        path[0] = WQIE;
        path[1] = address(QUSDC);

        uint256 before = QUSDC.balanceOf(address(this));
        uint256[] memory amounts = ROUTER.swapETHForExactTokens{value: msg.value}(total, path, address(this), q.expiry);
        if (QUSDC.balanceOf(address(this)) - before != total) revert QusdcMismatch();

        uint256 qieSpent = amounts[0];
        uint256 leftover = msg.value - qieSpent;
        if (leftover > 0) {
            (bool ok,) = payable(msg.sender).call{value: leftover}("");
            if (!ok) revert QieRefundFailed();
        }
        emit PaymentReceived(msg.sender, Asset.QIE, total, qieSpent);
    }

    /// @notice Pay one or more orders with QUSDC (approve the escrow first).
    function payWithQUSDC(Quote calldata q, bytes calldata signature) external nonReentrant whenNotPaused {
        uint256 total = _openOrders(q, signature, Asset.QUSDC);
        emit PaymentReceived(msg.sender, Asset.QUSDC, total, 0);
        _pullQusdc(msg.sender, total);
    }

    /// @dev Accepts native QIE only from the router (its leftover refund during payWithQIE / fundPotWithQIE).
    receive() external payable {
        if (msg.sender != address(ROUTER)) revert OnlyRouter();
    }

    // ── Settling ─────────────────────────────────────────────────────────────────────────────────

    /// @notice The bill was delivered: the payment goes to the treasury.
    function release(bytes32 orderId) external nonReentrant onlyRole(OPERATOR_ROLE) whenNotPaused {
        Order storage order = _held(orderId);
        uint256 amount = order.amount;
        order.status = Status.Released;
        totalLiabilities -= amount;
        emit OrderReleased(orderId, amount);
        QUSDC.safeTransfer(treasury, amount);
    }

    /// @notice The bill failed: the payment goes back to the payer, or back to the drop pot it came from.
    /// @dev Works while paused, so a pause can never trap a refund.
    function refund(bytes32 orderId, uint8 reason) external nonReentrant onlyRole(OPERATOR_ROLE) {
        Order storage order = _held(orderId);
        uint256 amount = order.amount;
        order.status = Status.Refunded;

        bytes32 potId = orderPot[orderId];
        if (potId != bytes32(0)) {
            Pot storage pot = _pots[potId];
            if (block.timestamp < pot.endsAt) {
                // The claim failed: the money stays in the pot for the next claimer (still a liability).
                // amount came out of this pot, so it fits in 64 bits.
                // forge-lint: disable-next-line(unsafe-typecast)
                pot.balance += uint64(amount);
                emit OrderRefundedToPot(orderId, potId, amount, reason);
                return;
            }
            totalLiabilities -= amount;
            emit OrderRefunded(orderId, pot.funder, amount, reason);
            QUSDC.safeTransfer(pot.funder, amount);
            return;
        }

        totalLiabilities -= amount;
        emit OrderRefunded(orderId, order.payer, amount, reason);
        QUSDC.safeTransfer(order.payer, amount);
    }

    /// @notice After the reclaim window, the payer takes back a payment that was never settled.
    /// @dev Only the payer may call it, so nobody can grief a late delivery. Works while paused.
    function reclaim(bytes32 orderId) external nonReentrant {
        Order storage order = _held(orderId);
        if (msg.sender != order.payer) revert NotPayer();
        if (block.timestamp < uint256(order.paidAt) + RECLAIM_DELAY) revert TooEarly();
        uint256 amount = order.amount;
        order.status = Status.Reclaimed;
        totalLiabilities -= amount;
        emit OrderReclaimed(orderId, order.payer, amount);
        QUSDC.safeTransfer(order.payer, amount);
    }

    // ── Drop pots ────────────────────────────────────────────────────────────────────────────────

    /// @notice Create or top up a drop pot with native QIE (swapped into exactly `pq.amount` QUSDC).
    function fundPotWithQIE(PotQuote calldata pq, bytes calldata signature)
        external
        payable
        nonReentrant
        whenNotPaused
    {
        _openPot(pq, signature, Asset.QIE);

        address[] memory path = new address[](2);
        path[0] = WQIE;
        path[1] = address(QUSDC);

        uint256 before = QUSDC.balanceOf(address(this));
        uint256[] memory amounts =
            ROUTER.swapETHForExactTokens{value: msg.value}(pq.amount, path, address(this), pq.expiry);
        if (QUSDC.balanceOf(address(this)) - before != pq.amount) revert QusdcMismatch();

        uint256 leftover = msg.value - amounts[0];
        if (leftover > 0) {
            (bool ok,) = payable(msg.sender).call{value: leftover}("");
            if (!ok) revert QieRefundFailed();
        }
    }

    /// @notice Create or top up a drop pot with QUSDC (approve the escrow first).
    function fundPotWithQUSDC(PotQuote calldata pq, bytes calldata signature) external nonReentrant whenNotPaused {
        _openPot(pq, signature, Asset.QUSDC);
        _pullQusdc(msg.sender, pq.amount);
    }

    /// @notice Reserve one claim's worth from a pot as a held order. The order then follows the normal
    /// lifecycle: release on delivery, refund to the pot on failure.
    function claimFromPot(bytes32 potId, bytes32 orderId) external onlyRole(OPERATOR_ROLE) whenNotPaused {
        Pot storage pot = _pots[potId];
        if (pot.funder == address(0)) revert PotMismatch();
        if (block.timestamp >= pot.endsAt) revert PotEnded();
        if (pot.balance < pot.perClaim) revert PotEmpty();
        if (_orders[orderId].status != Status.None) revert OrderExists(orderId);

        uint64 amount = pot.perClaim;
        pot.balance -= amount;
        pot.claims += 1;
        // perClaim <= maxOrder <= uint56 max (checked in _openPot and _setLimits).
        // forge-lint: disable-next-line(unsafe-typecast)
        uint56 amount56 = uint56(amount);
        _orders[orderId] = Order({payer: pot.funder, amount: amount56, paidAt: _now32(), status: Status.Held});
        orderPot[orderId] = potId;
        // Liabilities are unchanged: the amount moves from the pot to a held order.
        emit PotOrderCreated(potId, orderId, amount);
    }

    /// @notice After a pot ends, its remaining balance returns to the funder. Anyone may trigger it.
    function reclaimPot(bytes32 potId) external nonReentrant {
        Pot storage pot = _pots[potId];
        if (pot.funder == address(0)) revert PotMismatch();
        if (block.timestamp < pot.endsAt) revert PotNotEnded();
        uint256 amount = pot.balance;
        if (amount == 0) revert PotEmpty();
        pot.balance = 0;
        totalLiabilities -= amount;
        emit PotReclaimed(potId, pot.funder, amount);
        QUSDC.safeTransfer(pot.funder, amount);
    }

    // ── Admin ────────────────────────────────────────────────────────────────────────────────────

    function pause() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    function setTreasury(address treasury_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (treasury_ == address(0)) revert ZeroAddress();
        treasury = treasury_;
        emit TreasuryUpdated(treasury_);
    }

    function setQuoteSigner(address quoteSigner_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (quoteSigner_ == address(0)) revert ZeroAddress();
        quoteSigner = quoteSigner_;
        emit QuoteSignerUpdated(quoteSigner_);
    }

    function setLimits(uint256 maxOrder_, uint256 maxPayTotal_, uint256 maxPotBalance_, uint256 maxLines_)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        _setLimits(maxOrder_, maxPayTotal_, maxPotBalance_, maxLines_);
    }

    /// @notice Moves only QUSDC above what is owed (for example, a top-up after an external burn is fixed).
    function sweepExcess(address to) external nonReentrant onlyRole(DEFAULT_ADMIN_ROLE) {
        if (to == address(0)) revert ZeroAddress();
        uint256 balance = QUSDC.balanceOf(address(this));
        if (balance <= totalLiabilities) revert NothingToSweep();
        uint256 excess = balance - totalLiabilities;
        emit ExcessSwept(to, excess);
        QUSDC.safeTransfer(to, excess);
    }

    // ── Views ────────────────────────────────────────────────────────────────────────────────────

    function getOrder(bytes32 orderId) external view returns (Order memory) {
        return _orders[orderId];
    }

    function getPot(bytes32 potId) external view returns (Pot memory) {
        return _pots[potId];
    }

    /// @notice QUSDC held versus QUSDC owed. Healthy when balance >= liabilities.
    function solvency() external view returns (uint256 balance, uint256 liabilities) {
        return (QUSDC.balanceOf(address(this)), totalLiabilities);
    }

    /// @notice The EIP-712 domain separator used for quote signatures.
    function DOMAIN_SEPARATOR() external view returns (bytes32) {
        return _domainSeparator();
    }

    function quoteDigest(Quote calldata q) external view returns (bytes32) {
        return _quoteDigest(q);
    }

    function potQuoteDigest(PotQuote calldata pq) external view returns (bytes32) {
        return _potQuoteDigest(pq);
    }

    // ── Internals ────────────────────────────────────────────────────────────────────────────────

    function _openOrders(Quote calldata q, bytes calldata signature, Asset asset) private returns (uint256 total) {
        if (q.payer != msg.sender) revert WrongPayer();
        if (block.timestamp > q.expiry) revert QuoteExpired();
        uint256 lines = q.orderIds.length;
        if (lines == 0 || lines != q.amounts.length || lines > maxLines) revert BadLines();
        if (ECDSA.recover(_quoteDigest(q), signature) != quoteSigner) revert BadSignature();

        uint256 limit = maxOrder;
        uint32 paidAt = _now32();
        for (uint256 i; i < lines; ++i) {
            bytes32 orderId = q.orderIds[i];
            uint256 amount = q.amounts[i];
            if (amount == 0 || amount > limit) revert AmountOutOfRange();
            if (_orders[orderId].status != Status.None) revert OrderExists(orderId);
            // amount <= maxOrder <= uint56 max (checked above and in _setLimits).
            // forge-lint: disable-next-line(unsafe-typecast)
            uint56 amount56 = uint56(amount);
            _orders[orderId] = Order({payer: msg.sender, amount: amount56, paidAt: paidAt, status: Status.Held});
            total += amount;
            emit OrderPaid(orderId, msg.sender, amount, asset);
        }
        if (total > maxPayTotal) revert AmountOutOfRange();
        totalLiabilities += total;
    }

    function _openPot(PotQuote calldata pq, bytes calldata signature, Asset asset) private {
        if (pq.funder != msg.sender) revert WrongPayer();
        if (block.timestamp > pq.expiry) revert QuoteExpired();
        if (pq.amount == 0 || pq.perClaim == 0 || pq.perClaim > maxOrder) revert AmountOutOfRange();
        if (pq.endsAt <= block.timestamp || pq.endsAt > type(uint32).max) revert PotEnded();
        if (ECDSA.recover(_potQuoteDigest(pq), signature) != quoteSigner) revert BadSignature();

        Pot storage pot = _pots[pq.potId];
        if (pot.funder == address(0)) {
            pot.funder = pq.funder;
            // endsAt <= uint32 max and perClaim <= maxOrder <= uint56 max are checked above.
            // forge-lint: disable-next-line(unsafe-typecast)
            pot.endsAt = uint32(pq.endsAt);
            // forge-lint: disable-next-line(unsafe-typecast)
            pot.perClaim = uint64(pq.perClaim);
        } else if (pot.funder != pq.funder || pot.endsAt != pq.endsAt || pot.perClaim != pq.perClaim) {
            revert PotMismatch();
        }

        uint256 newBalance = uint256(pot.balance) + pq.amount;
        if (newBalance > maxPotBalance) revert PotTooLarge();
        // newBalance <= maxPotBalance <= uint64 max (checked in _setLimits).
        // forge-lint: disable-next-line(unsafe-typecast)
        pot.balance = uint64(newBalance);
        totalLiabilities += pq.amount;
        emit PotFunded(pq.potId, pq.funder, pq.amount, pq.endsAt, asset);
    }

    function _pullQusdc(address from, uint256 amount) private {
        uint256 before = QUSDC.balanceOf(address(this));
        QUSDC.safeTransferFrom(from, address(this), amount);
        if (QUSDC.balanceOf(address(this)) - before != amount) revert QusdcMismatch();
    }

    /// @dev Block time as uint32 (valid until the year 2106).
    function _now32() private view returns (uint32) {
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint32(block.timestamp);
    }

    function _held(bytes32 orderId) private view returns (Order storage order) {
        order = _orders[orderId];
        if (order.status != Status.Held) revert NotHeld(orderId);
    }

    function _setLimits(uint256 maxOrder_, uint256 maxPayTotal_, uint256 maxPotBalance_, uint256 maxLines_)
        private
    {
        // Order amounts are stored in 56 bits and pot balances in 64 bits.
        if (
            maxOrder_ == 0 || maxOrder_ > type(uint56).max || maxPayTotal_ < maxOrder_ || maxPotBalance_ == 0
                || maxPotBalance_ > type(uint64).max || maxLines_ == 0
        ) revert AmountOutOfRange();
        maxOrder = maxOrder_;
        maxPayTotal = maxPayTotal_;
        maxPotBalance = maxPotBalance_;
        maxLines = maxLines_;
        emit LimitsUpdated(maxOrder_, maxPayTotal_, maxPotBalance_, maxLines_);
    }

    function _buildDomainSeparator() private view returns (bytes32) {
        return keccak256(
            abi.encode(
                DOMAIN_TYPEHASH,
                keccak256(bytes(EIP712_NAME)),
                keccak256(bytes(EIP712_VERSION)),
                block.chainid,
                address(this)
            )
        );
    }

    function _domainSeparator() private view returns (bytes32) {
        return block.chainid == _CACHED_CHAIN_ID ? _CACHED_DOMAIN_SEPARATOR : _buildDomainSeparator();
    }

    function _hashTypedData(bytes32 structHash) private view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", _domainSeparator(), structHash));
    }

    function _quoteDigest(Quote calldata q) private view returns (bytes32) {
        return _hashTypedData(
            keccak256(
                abi.encode(
                    QUOTE_TYPEHASH,
                    q.payer,
                    keccak256(abi.encodePacked(q.orderIds)),
                    keccak256(abi.encodePacked(q.amounts)),
                    q.expiry
                )
            )
        );
    }

    function _potQuoteDigest(PotQuote calldata pq) private view returns (bytes32) {
        return _hashTypedData(
            keccak256(abi.encode(POT_QUOTE_TYPEHASH, pq.potId, pq.funder, pq.amount, pq.perClaim, pq.endsAt, pq.expiry))
        );
    }
}
