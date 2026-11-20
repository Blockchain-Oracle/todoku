// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice 6-decimal stand-in for QUSDC in unit tests (the fork test uses the real one).
contract MockQUSDC is ERC20 {
    constructor() ERC20("Mock QUSDC", "mQUSDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @notice Behaves like the QIEDEX router's swapETHForExactTokens: takes native QIE, delivers exactly
/// `amountOut` tokens to `to`, and refunds leftover native QIE to msg.sender (not to `to`).
contract MockRouter {
    MockQUSDC public immutable token;
    /// @notice Wei of native QIE per 1 token base unit.
    uint256 public weiPerUnit;

    constructor(MockQUSDC token_, uint256 weiPerUnit_) {
        token = token_;
        weiPerUnit = weiPerUnit_;
    }

    function setPrice(uint256 weiPerUnit_) external {
        weiPerUnit = weiPerUnit_;
    }

    function swapETHForExactTokens(uint256 amountOut, address[] calldata path, address to, uint256 deadline)
        external
        payable
        returns (uint256[] memory amounts)
    {
        require(block.timestamp <= deadline, "UniswapV2Router: EXPIRED");
        require(path.length == 2 && path[1] == address(token), "UniswapV2Router: INVALID_PATH");
        uint256 amountIn = amountOut * weiPerUnit;
        require(amountIn <= msg.value, "UniswapV2Router: EXCESSIVE_INPUT_AMOUNT");
        token.mint(to, amountOut);
        if (msg.value > amountIn) {
            (bool ok,) = payable(msg.sender).call{value: msg.value - amountIn}("");
            require(ok, "TransferHelper: ETH_TRANSFER_FAILED");
        }
        amounts = new uint256[](2);
        amounts[0] = amountIn;
        amounts[1] = amountOut;
    }
}
