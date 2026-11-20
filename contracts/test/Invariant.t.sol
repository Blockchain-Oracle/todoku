// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";

import {TodokuEscrow} from "../src/TodokuEscrow.sol";
import {MockQUSDC} from "./mocks/Mocks.sol";
import {EscrowBase} from "./Base.t.sol";

/// @notice Drives random sequences of payments, settlements, reclaims and drop-pot actions, keeping a ghost
/// ledger of what the escrow should owe.
contract EscrowHandler is Test {
    TodokuEscrow internal immutable escrow;
    MockQUSDC internal immutable qusdc;
    uint256 internal immutable signerKey;
    address internal immutable operator;
    address internal immutable treasury;

    address[] internal payers;
    bytes32[] public orderIds;
    mapping(bytes32 => bool) internal heldGhost;
    mapping(bytes32 => uint256) internal amountGhost;

    bytes32 internal constant POT = keccak256("invariant-pot");
    address internal immutable funder;
    bool internal potOpen;

    /// @notice Every QUSDC that ever left the escrow went to one of these.
    uint256 public outToTreasury;
    uint256 public outToPayers;
    uint256 public outToFunder;
    uint256 public totalIn;

    uint256 internal nonce;

    constructor(TodokuEscrow escrow_, MockQUSDC qusdc_, uint256 signerKey_, address operator_, address treasury_) {
        escrow = escrow_;
        qusdc = qusdc_;
        signerKey = signerKey_;
        operator = operator_;
        treasury = treasury_;
        funder = makeAddr("inv-funder");
        for (uint256 i; i < 4; ++i) {
            payers.push(makeAddr(string(abi.encodePacked("inv-payer-", vm.toString(i)))));
        }
    }

    function heldSum() external view returns (uint256 sum) {
        for (uint256 i; i < orderIds.length; ++i) {
            if (heldGhost[orderIds[i]]) sum += amountGhost[orderIds[i]];
        }
    }

    function pay(uint256 payerSeed, uint256 amountSeed) external {
        address who = payers[payerSeed % payers.length];
        uint256 amount = bound(amountSeed, 1, 100e6);
        bytes32 id = keccak256(abi.encode("inv", nonce++));

        bytes32[] memory ids = new bytes32[](1);
        ids[0] = id;
        uint256[] memory amounts = new uint256[](1);
        amounts[0] = amount;
        TodokuEscrow.Quote memory q =
            TodokuEscrow.Quote({payer: who, orderIds: ids, amounts: amounts, expiry: block.timestamp + 60});
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, escrow.quoteDigest(q));

        qusdc.mint(who, amount);
        vm.startPrank(who);
        qusdc.approve(address(escrow), amount);
        escrow.payWithQUSDC(q, abi.encodePacked(r, s, v));
        vm.stopPrank();

        orderIds.push(id);
        heldGhost[id] = true;
        amountGhost[id] = amount;
        totalIn += amount;
    }

    function release(uint256 seed) external {
        bytes32 id = _pickHeld(seed);
        if (id == bytes32(0) || escrow.orderPot(id) != bytes32(0)) return;
        vm.prank(operator);
        escrow.release(id);
        heldGhost[id] = false;
        outToTreasury += amountGhost[id];
    }

    function refund(uint256 seed) external {
        bytes32 id = _pickHeld(seed);
        if (id == bytes32(0) || escrow.orderPot(id) != bytes32(0)) return;
        address payer = escrow.getOrder(id).payer;
        uint256 before = qusdc.balanceOf(payer);
        vm.prank(operator);
        escrow.refund(id, 1);
        heldGhost[id] = false;
        outToPayers += qusdc.balanceOf(payer) - before;
    }

    function reclaim(uint256 seed) external {
        bytes32 id = _pickHeld(seed);
        if (id == bytes32(0) || escrow.orderPot(id) != bytes32(0)) return;
        vm.warp(block.timestamp + escrow.RECLAIM_DELAY());
        address payer = escrow.getOrder(id).payer;
        vm.prank(payer);
        escrow.reclaim(id);
        heldGhost[id] = false;
        outToPayers += amountGhost[id];
    }

    function openPot(uint256 amountSeed) external {
        if (potOpen) return;
        uint256 amount = bound(amountSeed, 10e6, 1_000e6);
        TodokuEscrow.PotQuote memory pq = TodokuEscrow.PotQuote({
            potId: POT,
            funder: funder,
            amount: amount,
            perClaim: 5e6,
            endsAt: block.timestamp + 365 days,
            expiry: block.timestamp + 60
        });
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, escrow.potQuoteDigest(pq));
        qusdc.mint(funder, amount);
        vm.startPrank(funder);
        qusdc.approve(address(escrow), amount);
        escrow.fundPotWithQUSDC(pq, abi.encodePacked(r, s, v));
        vm.stopPrank();
        potOpen = true;
        totalIn += amount;
    }

    function claimAndSettle(bool deliver) external {
        if (!potOpen) return;
        TodokuEscrow.Pot memory pot = escrow.getPot(POT);
        if (pot.balance < pot.perClaim || block.timestamp >= pot.endsAt) return;
        bytes32 id = keccak256(abi.encode("claim", nonce++));
        vm.startPrank(operator);
        escrow.claimFromPot(POT, id);
        if (deliver) {
            escrow.release(id);
            outToTreasury += pot.perClaim;
        } else {
            escrow.refund(id, 1); // back into the pot
        }
        vm.stopPrank();
    }

    function _pickHeld(uint256 seed) internal view returns (bytes32) {
        uint256 n = orderIds.length;
        if (n == 0) return bytes32(0);
        for (uint256 i; i < n; ++i) {
            bytes32 id = orderIds[(seed + i) % n];
            if (heldGhost[id]) return id;
        }
        return bytes32(0);
    }
}

contract EscrowInvariantTest is EscrowBase {
    EscrowHandler internal handler;

    function setUp() public override {
        super.setUp();
        handler = new EscrowHandler(escrow, qusdc, signerKey, operator, treasury);
        targetContract(address(handler));
    }

    /// I1: the escrow always holds at least what it owes.
    function invariant_solvent() public view {
        (uint256 balance, uint256 liabilities) = escrow.solvency();
        assertGe(balance, liabilities);
    }

    /// I2: liabilities equal held orders plus pot balances.
    function invariant_liabilitiesMatchLedger() public view {
        bytes32 pot = keccak256("invariant-pot");
        assertEq(escrow.totalLiabilities(), handler.heldSum() + escrow.getPot(pot).balance);
    }

    /// I4: money only leaves to the treasury, payers or the funder, and the books close exactly.
    function invariant_conservation() public view {
        uint256 out = handler.outToTreasury() + handler.outToPayers() + handler.outToFunder();
        assertEq(handler.totalIn(), out + qusdc.balanceOf(address(escrow)));
    }

    /// I5: no native QIE ever sits in the escrow.
    function invariant_noNativeLeft() public view {
        assertEq(address(escrow).balance, 0);
    }
}
