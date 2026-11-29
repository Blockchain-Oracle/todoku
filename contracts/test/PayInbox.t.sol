// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {TodokuEscrow} from "../src/TodokuEscrow.sol";
import {PayInbox, PayInboxFactory} from "../src/PayInbox.sol";
import {EscrowBase} from "./Base.t.sol";

/// @notice Pay a bill by sending plain QIE to its own address (S4): the address is known before it exists, and the
/// money can only pay that order into the escrow or go back to the refund address.
contract PayInboxTest is EscrowBase {
    PayInboxFactory internal factory;
    bytes32 internal constant KEY = keccak256("inbox-order-1");
    address payable internal refundTo = payable(makeAddr("refundTo"));
    address internal stranger = makeAddr("stranger");

    uint256 internal constant AMOUNT = 10 * ONE;

    function setUp() public override {
        super.setUp();
        factory = new PayInboxFactory(escrow, qusdc);
    }

    function _inboxQuote(address inbox, bytes32 id, uint256 amount, uint256 ttl) internal view returns (TodokuEscrow.Quote memory q) {
        q = _quote(inbox, id, amount);
        q.expiry = block.timestamp + ttl;
    }

    function test_addressIsKnownBeforeDeployAndHoldsPlainTransfers() public {
        address inbox = factory.inboxOf(KEY, refundTo);
        assertEq(inbox.code.length, 0, "no code before use");
        vm.deal(stranger, 100 ether);
        vm.prank(stranger);
        // A plain transfer with the 2,300-gas stipend (an exchange withdrawal) still lands on the empty address.
        payable(inbox).transfer(70 ether);
        assertEq(inbox.balance, 70 ether);
    }

    function test_deployAndPay_paysTheOrderAndReturnsLeftover() public {
        address inbox = factory.inboxOf(KEY, refundTo);
        uint256 needed = AMOUNT * WEI_PER_UNIT;
        vm.deal(inbox, needed + 2 ether); // the payer sent a little more than the price

        TodokuEscrow.Quote memory q = _inboxQuote(inbox, KEY, AMOUNT, 60);
        vm.prank(stranger); // anyone can trigger it; the inbox's rules decide where money goes
        factory.deployAndPay(KEY, refundTo, q, _sign(q));

        TodokuEscrow.Order memory order = escrow.getOrder(KEY);
        assertEq(order.payer, inbox, "the inbox is the order's payer");
        assertEq(uint8(order.status), uint8(TodokuEscrow.Status.Held));
        assertEq(qusdc.balanceOf(address(escrow)), AMOUNT);
        assertEq(refundTo.balance, 2 ether, "leftover QIE goes to the refund address");
        assertEq(inbox.balance, 0);
    }

    function test_pay_refusesAnotherOrder() public {
        address inbox = factory.inboxOf(KEY, refundTo);
        vm.deal(inbox, AMOUNT * WEI_PER_UNIT);
        TodokuEscrow.Quote memory q = _inboxQuote(inbox, keccak256("someone-else"), AMOUNT, 60);
        bytes memory sig = _sign(q);
        vm.expectRevert(PayInbox.WrongOrder.selector);
        factory.deployAndPay(KEY, refundTo, q, sig);
    }

    function test_underpay_staysUntilSweptToRefundAddress() public {
        address inbox = factory.inboxOf(KEY, refundTo);
        vm.deal(inbox, (AMOUNT * WEI_PER_UNIT) / 2); // only half arrived
        TodokuEscrow.Quote memory q = _inboxQuote(inbox, KEY, AMOUNT, 60);
        bytes memory sig = _sign(q);
        vm.expectRevert(bytes("UniswapV2Router: EXCESSIVE_INPUT_AMOUNT"));
        factory.deployAndPay(KEY, refundTo, q, sig);
        assertEq(uint8(_status(KEY)), uint8(TodokuEscrow.Status.None), "nothing paid");

        vm.prank(stranger);
        factory.deployAndSweep(KEY, refundTo);
        assertEq(refundTo.balance, (AMOUNT * WEI_PER_UNIT) / 2, "everything back to the refund address");
    }

    function test_expiredQuote_reverts() public {
        address inbox = factory.inboxOf(KEY, refundTo);
        vm.deal(inbox, AMOUNT * WEI_PER_UNIT);
        TodokuEscrow.Quote memory q = _inboxQuote(inbox, KEY, AMOUNT, 60);
        bytes memory sig = _sign(q);
        vm.warp(block.timestamp + 61);
        vm.expectRevert(TodokuEscrow.QuoteExpired.selector);
        factory.deployAndPay(KEY, refundTo, q, sig);
    }

    function test_escrowRefund_isSweptToRefundAddressInQusdc() public {
        address inbox = factory.inboxOf(KEY, refundTo);
        vm.deal(inbox, AMOUNT * WEI_PER_UNIT);
        TodokuEscrow.Quote memory q = _inboxQuote(inbox, KEY, AMOUNT, 60);
        factory.deployAndPay(KEY, refundTo, q, _sign(q));

        vm.prank(operator);
        escrow.refund(KEY, 1); // delivery failed: the escrow pays its payer (the inbox) back in QUSDC
        assertEq(qusdc.balanceOf(inbox), AMOUNT);

        vm.prank(stranger);
        PayInbox(payable(inbox)).sweep();
        assertEq(qusdc.balanceOf(refundTo), AMOUNT, "the refund reaches the person");
        assertEq(qusdc.balanceOf(inbox), 0);
    }

    function test_reclaim_afterWindow_goesToRefundAddress() public {
        address inbox = factory.inboxOf(KEY, refundTo);
        vm.deal(inbox, AMOUNT * WEI_PER_UNIT);
        TodokuEscrow.Quote memory q = _inboxQuote(inbox, KEY, AMOUNT, 60);
        factory.deployAndPay(KEY, refundTo, q, _sign(q));

        vm.warp(block.timestamp + RECLAIM + 1);
        vm.prank(stranger); // anyone can take a stuck order back for the person
        PayInbox(payable(inbox)).reclaim();
        assertEq(qusdc.balanceOf(refundTo), AMOUNT);
        assertEq(uint8(_status(KEY)), uint8(TodokuEscrow.Status.Reclaimed));
    }

    function test_secondTransferAfterPaying_isSwept() public {
        address inbox = factory.inboxOf(KEY, refundTo);
        vm.deal(inbox, AMOUNT * WEI_PER_UNIT);
        TodokuEscrow.Quote memory q = _inboxQuote(inbox, KEY, AMOUNT, 60);
        factory.deployAndPay(KEY, refundTo, q, _sign(q));

        vm.deal(stranger, 5 ether);
        vm.prank(stranger);
        payable(inbox).transfer(5 ether); // someone paid twice
        factory.deployAndSweep(KEY, refundTo); // already deployed: just sweeps
        assertEq(refundTo.balance, 5 ether);
    }

    function test_deploy_isIdempotent() public {
        PayInbox a = factory.deploy(KEY, refundTo);
        PayInbox b = factory.deploy(KEY, refundTo);
        assertEq(address(a), address(b));
        assertEq(address(a), factory.inboxOf(KEY, refundTo));
        assertEq(a.REFUND_TO(), refundTo);
        assertEq(a.ORDER_KEY(), KEY);
    }

    function test_differentRefundAddress_isADifferentInbox() public view {
        assertTrue(factory.inboxOf(KEY, refundTo) != factory.inboxOf(KEY, payable(stranger)));
    }
}
