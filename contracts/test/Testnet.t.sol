// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";

import {TodokuEscrow} from "../src/TodokuEscrow.sol";
import {TestQiedexRouter} from "../src/testnet/TestQiedexRouter.sol";
import {TestQUSDC} from "../src/testnet/TestQUSDC.sol";

/// @notice The testnet stand-ins behave like QIEDEX + QUSDC for the escrow, and refuse mainnet.
contract TestnetStackTest is Test {
    address internal operator = makeAddr("operator");
    address internal wqie = makeAddr("wqie");
    TestQUSDC internal qusdc;
    TestQiedexRouter internal router;

    function setUp() public {
        vm.chainId(1983);
        qusdc = new TestQUSDC(operator);
        router = new TestQiedexRouter(operator, wqie, address(qusdc), 6e12);
        vm.prank(operator);
        qusdc.setMinter(address(router), true);
    }

    function test_routerSwapsExactAndRefundsLeftover() public {
        address payer = makeAddr("payer");
        vm.deal(payer, 100 ether);
        address[] memory path = new address[](2);
        path[0] = wqie;
        path[1] = address(qusdc);
        vm.prank(payer);
        router.swapETHForExactTokens{value: 100 ether}(5e6, path, payer, block.timestamp);
        assertEq(qusdc.balanceOf(payer), 5e6);
        assertEq(payer.balance, 100 ether - 5e6 * 6e12);
    }

    function test_escrowPaysWithQieThroughTheTestRouter() public {
        uint256 signerKey = 0xB0B;
        TodokuEscrow escrow = new TodokuEscrow(
            TodokuEscrow.Config({
                admin: makeAddr("admin"),
                adminTransferDelay: 1 days,
                operator: operator,
                pauser: operator,
                treasury: makeAddr("treasury"),
                quoteSigner: vm.addr(signerKey),
                qusdc: address(qusdc),
                router: address(router),
                wqie: wqie,
                reclaimDelay: 10 minutes,
                maxOrder: 100e6,
                maxPayTotal: 2_000e6,
                maxPotBalance: 5_000e6,
                maxLines: 20
            })
        );
        address payer = makeAddr("payer");
        vm.deal(payer, 50 ether);
        bytes32[] memory ids = new bytes32[](1);
        ids[0] = keccak256("testnet-order");
        uint256[] memory amounts = new uint256[](1);
        amounts[0] = 3_500_000;
        TodokuEscrow.Quote memory q =
            TodokuEscrow.Quote({payer: payer, orderIds: ids, amounts: amounts, expiry: block.timestamp + 60});
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, escrow.quoteDigest(q));

        vm.prank(payer);
        escrow.payWithQIE{value: 50 ether}(q, abi.encodePacked(r, s, v));
        assertEq(qusdc.balanceOf(address(escrow)), 3_500_000);
        assertEq(payer.balance, 50 ether - 3_500_000 * 6e12, "leftover returned");
    }

    function test_faucetCooldown() public {
        address user = makeAddr("user");
        vm.startPrank(user);
        qusdc.faucet();
        vm.expectRevert(TestQUSDC.FaucetCooldown.selector);
        qusdc.faucet();
        vm.warp(block.timestamp + 1 hours);
        qusdc.faucet();
        vm.stopPrank();
        assertEq(qusdc.balanceOf(user), 100e6);
    }

    function test_refusesMainnet() public {
        vm.chainId(1990);
        vm.expectRevert(TestQUSDC.MainnetForbidden.selector);
        new TestQUSDC(operator);
    }
}
