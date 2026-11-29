// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import {TodokuEscrow} from "./TodokuEscrow.sol";

/// @title PayInbox
/// @notice Pay a Todoku bill by sending plain QIE, from any wallet or an exchange, to that bill's own address.
/// @dev One inbox per order, created by `PayInboxFactory` with CREATE2, so its address is known (and can be shown as
/// a QR) before it exists. The address holds no code until it is used, so even a 2,300-gas exchange withdrawal lands.
/// An inbox has exactly two ways out, and anyone may trigger either:
///   1. `pay`: pay ITS order (`orderKey`) into the escrow with a quote Todoku's server signed for this inbox as payer;
///      leftover QIE goes to `refundTo`. The escrow then holds the money exactly as for any other payment.
///   2. `sweep` / `sweepToken` / `reclaim`: everything it holds (QIE, a QUSDC refund from the escrow, a reclaim after
///      the escrow's window) goes to `refundTo`, fixed when the address was derived.
/// Nobody, Todoku included, can send its money anywhere else. Not upgradeable.
contract PayInbox {
    using SafeERC20 for IERC20;

    TodokuEscrow public immutable ESCROW;
    IERC20 public immutable QUSDC;
    /// @notice Where every refund and leftover goes. Part of the address, so it can't change.
    address payable public immutable REFUND_TO;
    /// @notice The escrow order id this inbox may pay, and nothing else.
    bytes32 public immutable ORDER_KEY;

    event InboxPaid(bytes32 indexed orderKey, uint256 qieSent);
    event InboxSwept(address indexed to, uint256 qie, uint256 qusdc);

    error WrongOrder();
    error NothingToPay();
    error RefundFailed();

    constructor(TodokuEscrow escrow, IERC20 qusdc, address payable refundTo, bytes32 orderKey) {
        ESCROW = escrow;
        QUSDC = qusdc;
        REFUND_TO = refundTo;
        ORDER_KEY = orderKey;
    }

    /// @dev Accepts QIE from anyone: a late or second transfer, and the escrow's leftover after a swap.
    receive() external payable {}

    /// @notice Pays this inbox's order with everything it holds in QIE (the escrow swaps exactly the quoted QUSDC and
    /// returns the rest here), then sends the leftover to `refundTo`.
    function pay(TodokuEscrow.Quote calldata q, bytes calldata signature) external {
        if (q.orderIds.length != 1 || q.orderIds[0] != ORDER_KEY) revert WrongOrder();
        uint256 balance = address(this).balance;
        if (balance == 0) revert NothingToPay();
        ESCROW.payWithQIE{value: balance}(q, signature);
        emit InboxPaid(ORDER_KEY, balance - address(this).balance);
        _sendNative();
    }

    /// @notice Sends every QIE and QUSDC this inbox holds to `refundTo` (an underpay, a late transfer, an escrow refund).
    function sweep() external {
        uint256 qie = _sendNative();
        uint256 qusdc = QUSDC.balanceOf(address(this));
        if (qusdc > 0) QUSDC.safeTransfer(REFUND_TO, qusdc);
        emit InboxSwept(REFUND_TO, qie, qusdc);
    }

    /// @notice Sends any other token that landed here by mistake to `refundTo`.
    function sweepToken(IERC20 token) external {
        uint256 amount = token.balanceOf(address(this));
        if (amount > 0) token.safeTransfer(REFUND_TO, amount);
    }

    /// @notice After the escrow's reclaim window, takes this inbox's order back (the escrow only lets its payer do
    /// that) and sends the QUSDC to `refundTo`.
    function reclaim() external {
        ESCROW.reclaim(ORDER_KEY);
        uint256 qusdc = QUSDC.balanceOf(address(this));
        if (qusdc > 0) QUSDC.safeTransfer(REFUND_TO, qusdc);
        emit InboxSwept(REFUND_TO, 0, qusdc);
    }

    function _sendNative() private returns (uint256 amount) {
        amount = address(this).balance;
        if (amount == 0) return 0;
        (bool ok,) = REFUND_TO.call{value: amount}("");
        if (!ok) revert RefundFailed();
    }
}

/// @title PayInboxFactory
/// @notice Derives and creates bill inboxes. `inboxOf` answers before anything is deployed; `deployAndPay` and
/// `deployAndSweep` create the inbox on first use and act in the same transaction. Anyone may call them; the inbox's
/// own rules decide where money can go.
contract PayInboxFactory {
    TodokuEscrow public immutable ESCROW;
    IERC20 public immutable QUSDC;

    event InboxCreated(address indexed inbox, bytes32 indexed orderKey, address indexed refundTo);

    constructor(TodokuEscrow escrow, IERC20 qusdc) {
        ESCROW = escrow;
        QUSDC = qusdc;
    }

    function inboxOf(bytes32 orderKey, address payable refundTo) public view returns (address) {
        bytes32 hash = keccak256(
            abi.encodePacked(bytes1(0xff), address(this), _salt(orderKey, refundTo), keccak256(_initCode(orderKey, refundTo)))
        );
        return address(uint160(uint256(hash)));
    }

    function deploy(bytes32 orderKey, address payable refundTo) public returns (PayInbox inbox) {
        address at = inboxOf(orderKey, refundTo);
        if (at.code.length > 0) return PayInbox(payable(at));
        inbox = new PayInbox{salt: _salt(orderKey, refundTo)}(ESCROW, QUSDC, refundTo, orderKey);
        emit InboxCreated(address(inbox), orderKey, refundTo);
    }

    function deployAndPay(bytes32 orderKey, address payable refundTo, TodokuEscrow.Quote calldata q, bytes calldata signature)
        external
        returns (PayInbox inbox)
    {
        inbox = deploy(orderKey, refundTo);
        inbox.pay(q, signature);
    }

    function deployAndSweep(bytes32 orderKey, address payable refundTo) external returns (PayInbox inbox) {
        inbox = deploy(orderKey, refundTo);
        inbox.sweep();
    }

    function _salt(bytes32 orderKey, address refundTo) private pure returns (bytes32) {
        return keccak256(abi.encode(orderKey, refundTo));
    }

    function _initCode(bytes32 orderKey, address payable refundTo) private view returns (bytes memory) {
        return abi.encodePacked(type(PayInbox).creationCode, abi.encode(ESCROW, QUSDC, refundTo, orderKey));
    }
}
