// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

import {TodokuEscrow} from "../src/TodokuEscrow.sol";
import {EscrowBase} from "./Base.t.sol";

contract TodokuEscrowTest is EscrowBase {
    bytes32 internal constant ID = keccak256("order-1");

    // ── Paying with QUSDC ────────────────────────────────────────────────────────────────────────

    function test_payWithQUSDC_holdsTheOrder() public {
        _payQusdc(payer, ID, 10 * ONE);

        TodokuEscrow.Order memory order = escrow.getOrder(ID);
        assertEq(order.payer, payer);
        assertEq(order.amount, 10 * ONE);
        assertEq(uint8(order.status), uint8(TodokuEscrow.Status.Held));
        assertEq(qusdc.balanceOf(address(escrow)), 10 * ONE);
        assertEq(escrow.totalLiabilities(), 10 * ONE);
    }

    function test_payWithQUSDC_emitsOrderPaid() public {
        qusdc.mint(payer, 5 * ONE);
        vm.startPrank(payer);
        qusdc.approve(address(escrow), 5 * ONE);
        TodokuEscrow.Quote memory q = _quote(payer, ID, 5 * ONE);
        vm.expectEmit(true, true, false, true, address(escrow));
        emit TodokuEscrow.OrderPaid(ID, payer, 5 * ONE, TodokuEscrow.Asset.QUSDC);
        escrow.payWithQUSDC(q, _sign(q));
        vm.stopPrank();
    }

    // ── Paying with native QIE through the router ────────────────────────────────────────────────

    function test_payWithQIE_swapsExactAndReturnsLeftover() public {
        uint256 amount = 10 * ONE;
        uint256 needed = amount * WEI_PER_UNIT;
        uint256 sent = needed + 3 ether; // the payer sends more than the swap needs
        vm.deal(payer, sent);

        TodokuEscrow.Quote memory q = _quote(payer, ID, amount);
        bytes memory sig = _sign(q);
        vm.prank(payer);
        escrow.payWithQIE{value: sent}(q, sig);

        assertEq(qusdc.balanceOf(address(escrow)), amount, "escrow holds exactly the quoted QUSDC");
        assertEq(payer.balance, sent - needed, "leftover QIE returned to the payer");
        assertEq(address(escrow).balance, 0, "no native QIE left in the escrow");
        assertEq(uint8(_status(ID)), uint8(TodokuEscrow.Status.Held));
    }

    function test_payWithQIE_revertsWhenPriceMoved() public {
        uint256 amount = 10 * ONE;
        vm.deal(payer, amount * WEI_PER_UNIT);
        router.setPrice(WEI_PER_UNIT * 2); // the pool moved: the QIE sent is no longer enough

        TodokuEscrow.Quote memory q = _quote(payer, ID, amount);
        bytes memory sig = _sign(q);
        vm.prank(payer);
        vm.expectRevert(bytes("UniswapV2Router: EXCESSIVE_INPUT_AMOUNT"));
        escrow.payWithQIE{value: amount * WEI_PER_UNIT}(q, sig);
        assertEq(uint8(_status(ID)), uint8(TodokuEscrow.Status.None), "nothing recorded");
    }

    function test_receive_onlyFromRouter() public {
        vm.deal(payer, 1 ether);
        vm.prank(payer);
        (bool ok,) = address(escrow).call{value: 1 ether}("");
        assertFalse(ok);
    }

    // ── Quote checks ─────────────────────────────────────────────────────────────────────────────

    function test_quote_cannotBeReplayed() public {
        _payQusdc(payer, ID, 5 * ONE);
        qusdc.mint(payer, 5 * ONE);
        vm.startPrank(payer);
        qusdc.approve(address(escrow), 5 * ONE);
        TodokuEscrow.Quote memory q = _quote(payer, ID, 5 * ONE);
        bytes memory sig = _sign(q);
        vm.expectRevert(abi.encodeWithSelector(TodokuEscrow.OrderExists.selector, ID));
        escrow.payWithQUSDC(q, sig);
        vm.stopPrank();
    }

    function test_quote_rejectsExpired() public {
        TodokuEscrow.Quote memory q = _quote(payer, ID, ONE);
        bytes memory sig = _sign(q);
        vm.warp(block.timestamp + 61);
        vm.prank(payer);
        vm.expectRevert(TodokuEscrow.QuoteExpired.selector);
        escrow.payWithQUSDC(q, sig);
    }

    function test_quote_rejectsAnotherPayer() public {
        TodokuEscrow.Quote memory q = _quote(payer, ID, ONE);
        bytes memory sig = _sign(q);
        vm.prank(makeAddr("stranger"));
        vm.expectRevert(TodokuEscrow.WrongPayer.selector);
        escrow.payWithQUSDC(q, sig);
    }

    function test_quote_rejectsWrongSigner() public {
        TodokuEscrow.Quote memory q = _quote(payer, ID, ONE);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(0xBAD, escrow.quoteDigest(q));
        vm.prank(payer);
        vm.expectRevert(TodokuEscrow.BadSignature.selector);
        escrow.payWithQUSDC(q, abi.encodePacked(r, s, v));
    }

    function test_quote_rejectsTamperedAmount() public {
        TodokuEscrow.Quote memory q = _quote(payer, ID, ONE);
        bytes memory sig = _sign(q);
        q.amounts[0] = 2 * ONE;
        vm.prank(payer);
        vm.expectRevert(TodokuEscrow.BadSignature.selector);
        escrow.payWithQUSDC(q, sig);
    }

    function test_quote_rejectsOverMaxOrder() public {
        TodokuEscrow.Quote memory q = _quote(payer, ID, 101 * ONE);
        bytes memory sig = _sign(q);
        vm.prank(payer);
        vm.expectRevert(TodokuEscrow.AmountOutOfRange.selector);
        escrow.payWithQUSDC(q, sig);
    }

    function test_bulkQuote_opensEveryLine() public {
        bytes32[] memory ids = new bytes32[](3);
        uint256[] memory amounts = new uint256[](3);
        for (uint256 i; i < 3; ++i) {
            ids[i] = keccak256(abi.encode("bulk", i));
            amounts[i] = (i + 1) * ONE;
        }
        TodokuEscrow.Quote memory q =
            TodokuEscrow.Quote({payer: payer, orderIds: ids, amounts: amounts, expiry: block.timestamp + 60});
        qusdc.mint(payer, 6 * ONE);
        vm.startPrank(payer);
        qusdc.approve(address(escrow), 6 * ONE);
        escrow.payWithQUSDC(q, _sign(q));
        vm.stopPrank();

        assertEq(escrow.totalLiabilities(), 6 * ONE);
        for (uint256 i; i < 3; ++i) {
            assertEq(uint8(_status(ids[i])), uint8(TodokuEscrow.Status.Held));
        }
    }

    // ── Release, refund, reclaim ─────────────────────────────────────────────────────────────────

    function test_release_paysTreasury() public {
        _payQusdc(payer, ID, 10 * ONE);
        vm.prank(operator);
        escrow.release(ID);
        assertEq(qusdc.balanceOf(treasury), 10 * ONE);
        assertEq(escrow.totalLiabilities(), 0);
        assertEq(uint8(_status(ID)), uint8(TodokuEscrow.Status.Released));
    }

    function test_refund_paysPayerBack() public {
        _payQusdc(payer, ID, 10 * ONE);
        vm.prank(operator);
        escrow.refund(ID, 1);
        assertEq(qusdc.balanceOf(payer), 10 * ONE);
        assertEq(escrow.totalLiabilities(), 0);
        assertEq(uint8(_status(ID)), uint8(TodokuEscrow.Status.Refunded));
    }

    function test_settleOnlyOnce() public {
        _payQusdc(payer, ID, 10 * ONE);
        vm.startPrank(operator);
        escrow.release(ID);
        vm.expectRevert(abi.encodeWithSelector(TodokuEscrow.NotHeld.selector, ID));
        escrow.refund(ID, 1);
        vm.expectRevert(abi.encodeWithSelector(TodokuEscrow.NotHeld.selector, ID));
        escrow.release(ID);
        vm.stopPrank();
    }

    function test_onlyOperatorSettles() public {
        _payQusdc(payer, ID, 10 * ONE);
        bytes32 role = escrow.OPERATOR_ROLE();
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, payer, role));
        escrow.release(ID);
    }

    function test_reclaim_afterDelay() public {
        _payQusdc(payer, ID, 10 * ONE);
        vm.warp(block.timestamp + RECLAIM);
        vm.prank(payer);
        escrow.reclaim(ID);
        assertEq(qusdc.balanceOf(payer), 10 * ONE);
        assertEq(uint8(_status(ID)), uint8(TodokuEscrow.Status.Reclaimed));
    }

    function test_reclaim_tooEarly() public {
        _payQusdc(payer, ID, 10 * ONE);
        vm.warp(block.timestamp + RECLAIM - 1);
        vm.prank(payer);
        vm.expectRevert(TodokuEscrow.TooEarly.selector);
        escrow.reclaim(ID);
    }

    function test_reclaim_onlyPayer() public {
        _payQusdc(payer, ID, 10 * ONE);
        vm.warp(block.timestamp + RECLAIM);
        vm.prank(makeAddr("stranger"));
        vm.expectRevert(TodokuEscrow.NotPayer.selector);
        escrow.reclaim(ID);
    }

    // ── Pause never traps money ──────────────────────────────────────────────────────────────────

    function test_pause_blocksIntakeAndRelease_butNotRefundOrReclaim() public {
        bytes32 a = keccak256("a");
        bytes32 b = keccak256("b");
        _payQusdc(payer, a, 5 * ONE);
        _payQusdc(payer, b, 5 * ONE);

        vm.prank(pauser);
        escrow.pause();

        // Intake blocked.
        TodokuEscrow.Quote memory q = _quote(payer, keccak256("c"), ONE);
        bytes memory sig = _sign(q);
        vm.prank(payer);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        escrow.payWithQUSDC(q, sig);

        // Release blocked.
        vm.prank(operator);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        escrow.release(a);

        // Refund works.
        vm.prank(operator);
        escrow.refund(a, 2);
        assertEq(uint8(_status(a)), uint8(TodokuEscrow.Status.Refunded));

        // Reclaim works.
        vm.warp(block.timestamp + RECLAIM);
        vm.prank(payer);
        escrow.reclaim(b);
        assertEq(qusdc.balanceOf(payer), 10 * ONE);
    }

    // ── Drop pots ────────────────────────────────────────────────────────────────────────────────

    bytes32 internal constant POT = keccak256("pot-1");

    function _fundPot(uint256 amount, uint256 perClaim, uint256 endsAt) internal {
        TodokuEscrow.PotQuote memory pq = TodokuEscrow.PotQuote({
            potId: POT,
            funder: funder,
            amount: amount,
            perClaim: perClaim,
            endsAt: endsAt,
            expiry: block.timestamp + 60
        });
        qusdc.mint(funder, amount);
        vm.startPrank(funder);
        qusdc.approve(address(escrow), amount);
        escrow.fundPotWithQUSDC(pq, _signPot(pq));
        vm.stopPrank();
    }

    function test_pot_claimDeliverAndRefundToPot() public {
        uint256 endsAt = block.timestamp + 7 days;
        _fundPot(10 * ONE, 2 * ONE, endsAt);
        assertEq(escrow.totalLiabilities(), 10 * ONE);

        bytes32 c1 = keccak256("claim-1");
        bytes32 c2 = keccak256("claim-2");
        vm.startPrank(operator);
        escrow.claimFromPot(POT, c1);
        escrow.claimFromPot(POT, c2);
        assertEq(escrow.getPot(POT).balance, 6 * ONE);

        escrow.release(c1); // delivered: paid to the treasury
        escrow.refund(c2, 1); // failed: back into the pot
        vm.stopPrank();

        assertEq(qusdc.balanceOf(treasury), 2 * ONE);
        assertEq(escrow.getPot(POT).balance, 8 * ONE);
        assertEq(escrow.totalLiabilities(), 8 * ONE);
    }

    function test_pot_reclaimAfterEnd_goesToFunder() public {
        uint256 endsAt = block.timestamp + 1 days;
        _fundPot(10 * ONE, 2 * ONE, endsAt);
        bytes32 c1 = keccak256("claim-1");
        vm.prank(operator);
        escrow.claimFromPot(POT, c1);

        vm.warp(endsAt);
        vm.prank(operator);
        vm.expectRevert(TodokuEscrow.PotEnded.selector);
        escrow.claimFromPot(POT, keccak256("late"));

        // Anyone can trigger; the money only goes to the funder.
        vm.prank(makeAddr("anyone"));
        escrow.reclaimPot(POT);
        assertEq(qusdc.balanceOf(funder), 8 * ONE);

        // A claim still in flight after the end refunds to the funder, not the pot.
        vm.prank(operator);
        escrow.refund(c1, 1);
        assertEq(qusdc.balanceOf(funder), 10 * ONE);
        assertEq(escrow.totalLiabilities(), 0);
    }

    function test_pot_topUpMustMatch() public {
        uint256 endsAt = block.timestamp + 1 days;
        _fundPot(4 * ONE, 2 * ONE, endsAt);
        TodokuEscrow.PotQuote memory pq = TodokuEscrow.PotQuote({
            potId: POT,
            funder: funder,
            amount: ONE,
            perClaim: 3 * ONE, // different from the pot's perClaim
            endsAt: endsAt,
            expiry: block.timestamp + 60
        });
        qusdc.mint(funder, ONE);
        vm.startPrank(funder);
        qusdc.approve(address(escrow), ONE);
        bytes memory sig = _signPot(pq);
        vm.expectRevert(TodokuEscrow.PotMismatch.selector);
        escrow.fundPotWithQUSDC(pq, sig);
        vm.stopPrank();
    }

    // ── Admin ────────────────────────────────────────────────────────────────────────────────────

    function test_sweepExcess_onlyMovesSurplus() public {
        _payQusdc(payer, ID, 10 * ONE);
        qusdc.mint(address(escrow), 3 * ONE); // a stray transfer
        vm.prank(admin);
        escrow.sweepExcess(admin);
        assertEq(qusdc.balanceOf(admin), 3 * ONE);
        assertEq(qusdc.balanceOf(address(escrow)), 10 * ONE);

        vm.prank(admin);
        vm.expectRevert(TodokuEscrow.NothingToSweep.selector);
        escrow.sweepExcess(admin);
    }

    function test_constructor_rejectsShortReclaim() public {
        TodokuEscrow.Config memory config = TodokuEscrow.Config({
            admin: admin,
            adminTransferDelay: 1 days,
            operator: operator,
            pauser: pauser,
            treasury: treasury,
            quoteSigner: signer,
            qusdc: address(qusdc),
            router: address(router),
            wqie: wqie,
            reclaimDelay: 9 minutes,
            maxOrder: 100 * ONE,
            maxPayTotal: 2_000 * ONE,
            maxPotBalance: 5_000 * ONE,
            maxLines: 20
        });
        vm.expectRevert(TodokuEscrow.ReclaimDelayTooShort.selector);
        new TodokuEscrow(config);
    }
}
