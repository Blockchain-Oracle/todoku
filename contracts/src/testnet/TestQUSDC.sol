// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title TestQUSDC
/// @notice QIE TESTNET ONLY. A stand-in for QUSDC (6 decimals), because QUSDC is not deployed on QIE testnet.
/// Anyone can take a small amount from the faucet to try "pay with QUSDC"; the test router mints it for swaps.
/// It has no value and is never deployed to mainnet (the deploy script refuses chain 1990).
contract TestQUSDC is ERC20, Ownable {
    uint256 public constant FAUCET_AMOUNT = 50e6; // 50 test QUSDC
    uint256 public constant FAUCET_COOLDOWN = 1 hours;

    mapping(address => bool) public minters;
    mapping(address => uint256) public lastFaucet;

    error NotMinter();
    error FaucetCooldown();
    error MainnetForbidden();

    constructor(address owner_) ERC20("Todoku Test QUSDC", "tQUSDC") Ownable(owner_) {
        if (block.chainid == 1990) revert MainnetForbidden();
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function setMinter(address minter, bool allowed) external onlyOwner {
        minters[minter] = allowed;
    }

    function mint(address to, uint256 amount) external {
        if (!minters[msg.sender] && msg.sender != owner()) revert NotMinter();
        _mint(to, amount);
    }

    /// @notice 50 test QUSDC to the caller, once an hour.
    function faucet() external {
        uint256 last = lastFaucet[msg.sender];
        if (last != 0 && block.timestamp < last + FAUCET_COOLDOWN) revert FaucetCooldown();
        lastFaucet[msg.sender] = block.timestamp;
        _mint(msg.sender, FAUCET_AMOUNT);
    }
}
