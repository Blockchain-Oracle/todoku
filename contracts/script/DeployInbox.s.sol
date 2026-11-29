// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {PayInboxFactory} from "../src/PayInbox.sol";
import {TodokuEscrow} from "../src/TodokuEscrow.sol";

/// @notice Deploys a PayInboxFactory for one escrow (production or staging) on QIE mainnet: pay a bill by sending QIE
/// to its own address (S4). Env: ESCROW. The factory holds no money and has no owner.
contract DeployInbox is Script {
    address internal constant QUSDC = 0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5;

    function run() external returns (PayInboxFactory factory) {
        require(block.chainid == 1990, "QIE mainnet only");
        TodokuEscrow escrow = TodokuEscrow(payable(vm.envAddress("ESCROW")));
        vm.startBroadcast();
        factory = new PayInboxFactory(escrow, IERC20(QUSDC));
        vm.stopBroadcast();
        console2.log("PayInboxFactory", address(factory), "for escrow", address(escrow));
    }
}
