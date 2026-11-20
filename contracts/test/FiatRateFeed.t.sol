// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

import {FiatRateFeed} from "../src/FiatRateFeed.sol";

contract FiatRateFeedTest is Test {
    FiatRateFeed internal feed;
    address internal owner = makeAddr("owner");

    function setUp() public {
        feed = new FiatRateFeed("NGN / USD", 8, owner);
    }

    function test_publishesRounds() public {
        vm.prank(owner);
        feed.updateAnswer(69_444);
        (uint80 roundId, int256 answer,, uint256 updatedAt,) = feed.latestRoundData();
        assertEq(roundId, 1);
        assertEq(answer, 69_444);
        assertEq(updatedAt, block.timestamp);
        assertEq(feed.description(), "NGN / USD");
        assertEq(feed.decimals(), 8);
    }

    function test_onlyOwnerUpdates() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, address(this)));
        feed.updateAnswer(1);
    }

    function test_rejectsNonPositive() public {
        vm.prank(owner);
        vm.expectRevert(FiatRateFeed.NonPositiveAnswer.selector);
        feed.updateAnswer(0);
    }

    function test_noRoundsYet() public {
        vm.expectRevert(FiatRateFeed.RoundNotFound.selector);
        feed.latestRoundData();
    }
}
