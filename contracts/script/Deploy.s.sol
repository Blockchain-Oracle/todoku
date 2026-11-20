// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console2} from "forge-std/Script.sol";

import {FiatRateFeed} from "../src/FiatRateFeed.sol";
import {TodokuEscrow} from "../src/TodokuEscrow.sol";

/// @notice Deploys a TodokuEscrow (staging or production) on QIE mainnet.
/// Env: ADMIN, OPERATOR, TREASURY, QUOTE_SIGNER, RECLAIM_DELAY_SECONDS. The operator is also the pauser, so the
/// worker can pause intake on its own; only the admin (a cold wallet) can unpause.
contract DeployEscrow is Script {
    address internal constant QUSDC = 0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5;
    address internal constant ROUTER = 0x08cd2e72e156D8563B4351eb4065C262A9f553Ef;
    address internal constant WQIE = 0x0087904D95BEe9E5F24dc8852804b547981A9139;

    function run() external returns (TodokuEscrow escrow) {
        require(block.chainid == 1990, "QIE mainnet only");
        address operator = vm.envAddress("OPERATOR");
        TodokuEscrow.Config memory config = TodokuEscrow.Config({
            admin: vm.envAddress("ADMIN"),
            adminTransferDelay: 1 days,
            operator: operator,
            pauser: operator,
            treasury: vm.envAddress("TREASURY"),
            quoteSigner: vm.envAddress("QUOTE_SIGNER"),
            qusdc: QUSDC,
            router: ROUTER,
            wqie: WQIE,
            reclaimDelay: vm.envUint("RECLAIM_DELAY_SECONDS"),
            maxOrder: 100e6,
            maxPayTotal: 2_000e6,
            maxPotBalance: 5_000e6,
            maxLines: 20
        });

        vm.startBroadcast();
        escrow = new TodokuEscrow(config);
        vm.stopBroadcast();

        console2.log("TodokuEscrow", address(escrow));
        console2.log("reclaim delay (s)", escrow.RECLAIM_DELAY());
    }
}

/// @notice Deploys one local-currency / USD rate feed on QIE mainnet.
/// Env: FEED_OWNER (the operator), FEED_DESCRIPTION (for example "NGN / USD").
contract DeployFeed is Script {
    function run() external returns (FiatRateFeed feed) {
        require(block.chainid == 1990, "QIE mainnet only");
        string memory description = vm.envString("FEED_DESCRIPTION");
        vm.startBroadcast();
        feed = new FiatRateFeed(description, 8, vm.envAddress("FEED_OWNER"));
        vm.stopBroadcast();
        console2.log("FiatRateFeed", description, address(feed));
    }
}
