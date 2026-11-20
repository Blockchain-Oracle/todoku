// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

interface ITestQUSDC {
    function mint(address to, uint256 amount) external;
}

/// @title TestQiedexRouter
/// @notice QIE TESTNET ONLY. Stands in for the QIEDEX router (not deployed on QIE testnet) so the escrow's
/// pay-with-QIE path runs unchanged: `swapETHForExactTokens` takes native QIE, delivers exactly `amountOut`
/// test QUSDC to `to`, and refunds leftover QIE to msg.sender, the same way the real router behaves.
/// The price is set by the owner from mainnet QIEDEX, so testnet amounts look like real ones.
contract TestQiedexRouter is Ownable {
    address public immutable WETH;
    ITestQUSDC public immutable QUSDC;
    /// @notice Wei of test QIE per 1 test-QUSDC base unit (1e-6 QUSDC).
    uint256 public weiPerUnit;

    event PriceUpdated(uint256 weiPerUnit);

    error MainnetForbidden();
    error Expired();
    error InvalidPath();
    error ExcessiveInputAmount();
    error RefundFailed();

    constructor(address owner_, address wqie, address qusdc, uint256 weiPerUnit_) Ownable(owner_) {
        if (block.chainid == 1990) revert MainnetForbidden();
        WETH = wqie;
        QUSDC = ITestQUSDC(qusdc);
        weiPerUnit = weiPerUnit_;
    }

    function setPrice(uint256 weiPerUnit_) external onlyOwner {
        weiPerUnit = weiPerUnit_;
        emit PriceUpdated(weiPerUnit_);
    }

    function swapETHForExactTokens(uint256 amountOut, address[] calldata path, address to, uint256 deadline)
        external
        payable
        returns (uint256[] memory amounts)
    {
        if (block.timestamp > deadline) revert Expired();
        if (path.length != 2 || path[0] != WETH || path[1] != address(QUSDC)) revert InvalidPath();
        uint256 amountIn = amountOut * weiPerUnit;
        if (amountIn > msg.value) revert ExcessiveInputAmount();

        QUSDC.mint(to, amountOut);
        if (msg.value > amountIn) {
            (bool ok,) = payable(msg.sender).call{value: msg.value - amountIn}("");
            if (!ok) revert RefundFailed();
        }
        amounts = new uint256[](2);
        amounts[0] = amountIn;
        amounts[1] = amountOut;
    }

    /// @notice Test QIE paid in for swaps stays here; the owner can recover it.
    function withdraw(address payable to) external onlyOwner {
        (bool ok,) = to.call{value: address(this).balance}("");
        if (!ok) revert RefundFailed();
    }
}
