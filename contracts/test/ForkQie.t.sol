// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {TodokuEscrow} from "../src/TodokuEscrow.sol";

/// @notice Runs the escrow against QIE mainnet state: the real QIEDEX router, QUSDC and WQIE.
/// Skipped unless QIE_FORK=true (it needs the public QIE RPC).
contract ForkQieTest is Test {
    address internal constant QUSDC = 0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5;
    address internal constant ROUTER = 0x08cd2e72e156D8563B4351eb4065C262A9f553Ef;
    address internal constant WQIE = 0x0087904D95BEe9E5F24dc8852804b547981A9139;

    TodokuEscrow internal escrow;
    uint256 internal signerKey = 0xA11CE;
    address internal operator = makeAddr("operator");
    address internal treasury = makeAddr("treasury");
    address internal payer = makeAddr("payer");

    bool internal enabled;

    function setUp() public {
        enabled = vm.envOr("QIE_FORK", false);
        if (!enabled) return;
        vm.createSelectFork("qie");
        assertEq(block.chainid, 1990, "QIE mainnet");
        escrow = new TodokuEscrow(
            TodokuEscrow.Config({
                admin: makeAddr("admin"),
                adminTransferDelay: 1 days,
                operator: operator,
                pauser: makeAddr("pauser"),
                treasury: treasury,
                quoteSigner: vm.addr(signerKey),
                qusdc: QUSDC,
                router: ROUTER,
                wqie: WQIE,
                reclaimDelay: 24 hours,
                maxOrder: 100e6,
                maxPayTotal: 2_000e6,
                maxPotBalance: 5_000e6,
                maxLines: 20
            })
        );
    }

    function _quote(bytes32 id, uint256 amount) internal view returns (TodokuEscrow.Quote memory q, bytes memory sig) {
        bytes32[] memory ids = new bytes32[](1);
        ids[0] = id;
        uint256[] memory amounts = new uint256[](1);
        amounts[0] = amount;
        q = TodokuEscrow.Quote({payer: payer, orderIds: ids, amounts: amounts, expiry: block.timestamp + 120});
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, escrow.quoteDigest(q));
        sig = abi.encodePacked(r, s, v);
    }

    /// The real router swaps QIE into exactly the quoted QUSDC and refunds leftover QIE to the escrow, which
    /// forwards it to the payer in the same transaction.
    function test_fork_payWithQIE_thenRelease() public {
        if (!enabled) return;
        uint256 amount = 2e6; // 2 QUSDC
        uint256 sent = 100 ether; // far more QIE than 2 QUSDC costs
        vm.deal(payer, sent);

        (TodokuEscrow.Quote memory q, bytes memory sig) = _quote(keccak256("fork-qie"), amount);
        vm.prank(payer);
        escrow.payWithQIE{value: sent}(q, sig);

        assertEq(IERC20(QUSDC).balanceOf(address(escrow)), amount, "escrow holds exactly 2 QUSDC");
        assertEq(address(escrow).balance, 0, "no QIE stuck in the escrow");
        uint256 spent = sent - payer.balance;
        assertGt(spent, 0, "some QIE was spent");
        assertLt(spent, 50 ether, "most of the QIE came back");
        emit log_named_decimal_uint("QIE spent for 2 QUSDC", spent, 18);

        vm.prank(operator);
        escrow.release(keccak256("fork-qie"));
        assertEq(IERC20(QUSDC).balanceOf(treasury), amount, "treasury received the release");
    }

    function test_fork_payWithQUSDC_thenRefund() public {
        if (!enabled) return;
        uint256 amount = 3e6;
        deal(QUSDC, payer, amount);
        (TodokuEscrow.Quote memory q, bytes memory sig) = _quote(keccak256("fork-qusdc"), amount);
        vm.startPrank(payer);
        IERC20(QUSDC).approve(address(escrow), amount);
        escrow.payWithQUSDC(q, sig);
        vm.stopPrank();

        vm.prank(operator);
        escrow.refund(keccak256("fork-qusdc"), 1);
        assertEq(IERC20(QUSDC).balanceOf(payer), amount, "payer refunded in full");
    }
}
