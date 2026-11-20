// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";

/// @notice Chainlink-compatible read interface, the same one QIE Oracle's feeds implement.
interface AggregatorV3Interface {
    function decimals() external view returns (uint8);
    function description() external view returns (string memory);
    function version() external view returns (uint256);
    function getRoundData(uint80 roundId)
        external
        view
        returns (uint80, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);
    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);
}

/// @title FiatRateFeed
/// @notice A local-currency / US dollar rate that Todoku prices bills with, published on QIE so any QIE app can
/// read it. One deployment per currency: "NGN / USD" (Nigerian naira) first, then "KES / USD" (Kenyan shilling),
/// "GHS / USD" (Ghanaian cedi) and "ZAR / USD" (South African rand) as those airtime routes open.
/// Same shape as QIE Oracle's verified `AggregatorV3` feeds: owner-updated rounds, `latestRoundData()`.
/// @dev `answer` is US dollars per 1 unit of the local currency, scaled by 10**decimals (8).
/// Example for NGN: ₦1,440 per $1 → 1e8 / 1440 ≈ 69,444.
contract FiatRateFeed is AggregatorV3Interface, Ownable2Step {
    struct Round {
        int256 answer;
        uint64 startedAt;
        uint64 updatedAt;
        uint80 answeredInRound;
    }

    uint8 private immutable _decimals;
    string private _description;
    uint256 public constant override version = 1;

    mapping(uint80 roundId => Round) private _rounds;
    uint80 public latestRoundId;

    event AnswerUpdated(int256 indexed current, uint256 indexed roundId, uint256 updatedAt);

    error NonPositiveAnswer();
    error RoundNotFound();

    constructor(string memory description_, uint8 decimals_, address initialOwner) Ownable(initialOwner) {
        _description = description_;
        _decimals = decimals_;
    }

    /// @notice Publish a new answer as a new round.
    function updateAnswer(int256 answer) external onlyOwner returns (uint80 roundId) {
        if (answer <= 0) revert NonPositiveAnswer();
        roundId = latestRoundId + 1;
        // Block timestamps fit in 64 bits for billions of years.
        // forge-lint: disable-next-line(unsafe-typecast)
        uint64 ts = uint64(block.timestamp);
        _rounds[roundId] = Round({answer: answer, startedAt: ts, updatedAt: ts, answeredInRound: roundId});
        latestRoundId = roundId;
        emit AnswerUpdated(answer, roundId, ts);
    }

    function decimals() external view override returns (uint8) {
        return _decimals;
    }

    function description() external view override returns (string memory) {
        return _description;
    }

    function getRoundData(uint80 roundId)
        external
        view
        override
        returns (uint80, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        Round memory r = _rounds[roundId];
        if (r.updatedAt == 0) revert RoundNotFound();
        return (roundId, r.answer, r.startedAt, r.updatedAt, r.answeredInRound);
    }

    function latestRoundData()
        external
        view
        override
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        roundId = latestRoundId;
        Round memory r = _rounds[roundId];
        if (r.updatedAt == 0) revert RoundNotFound();
        return (roundId, r.answer, r.startedAt, r.updatedAt, r.answeredInRound);
    }
}
