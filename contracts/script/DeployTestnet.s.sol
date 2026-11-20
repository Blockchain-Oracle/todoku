// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console2} from "forge-std/Script.sol";

import {FiatRateFeed} from "../src/FiatRateFeed.sol";
import {TodokuEscrow} from "../src/TodokuEscrow.sol";
import {TestQiedexRouter} from "../src/testnet/TestQiedexRouter.sol";
import {TestQUSDC} from "../src/testnet/TestQUSDC.sol";

/// @notice QIE TESTNET (chain 1983) development stack: test QUSDC, a test QIEDEX router priced from mainnet,
/// the real TodokuEscrow (10-minute reclaim so the self-refund can be tried quickly) and an NGN/USD feed.
/// Broadcast with the operator key: the operator owns the test token, router and feed.
/// Env: ADMIN, TREASURY, QUOTE_SIGNER, WEI_PER_UNIT (test QIE wei per 1e-6 QUSDC), WQIE_PLACEHOLDER.
contract DeployTestnet is Script {
    function run() external {
        require(block.chainid == 1983, "QIE testnet only");
        address operator = msg.sender;
        address wqie = vm.envAddress("WQIE_PLACEHOLDER");

        vm.startBroadcast();
        TestQUSDC qusdc = new TestQUSDC(operator);
        TestQiedexRouter router = new TestQiedexRouter(operator, wqie, address(qusdc), vm.envUint("WEI_PER_UNIT"));
        qusdc.setMinter(address(router), true);

        TodokuEscrow escrow = new TodokuEscrow(
            TodokuEscrow.Config({
                admin: vm.envAddress("ADMIN"),
                adminTransferDelay: 1 days,
                operator: operator,
                pauser: operator,
                treasury: vm.envAddress("TREASURY"),
                quoteSigner: vm.envAddress("QUOTE_SIGNER"),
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
        FiatRateFeed feed = new FiatRateFeed("NGN / USD", 8, operator);
        vm.stopBroadcast();

        console2.log("TestQUSDC", address(qusdc));
        console2.log("TestQiedexRouter", address(router));
        console2.log("TodokuEscrow", address(escrow));
        console2.log("FiatRateFeed NGN/USD", address(feed));
    }
}
