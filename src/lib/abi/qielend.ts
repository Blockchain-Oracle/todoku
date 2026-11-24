import { parseAbi } from "viem";

/**
 * QIELend (a Compound V2 fork on QIE mainnet). Its calls return Compound error codes instead of reverting, so every
 * state-changing call is simulated first (the return value must be 0) and its receipt is checked for `Failure`.
 * Checked on a mainnet fork (2026-11-24): an over-limit borrow is a successful transaction that returns 3 and logs
 * Failure(3, 14, 4), moving nothing.
 */

export const wqieAbi = parseAbi([
  "function deposit() payable",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
]);

export const qTokenAbi = parseAbi([
  "function mint(uint256 mintAmount) returns (uint256)",
  "function borrow(uint256 borrowAmount) returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "function exchangeRateStored() view returns (uint256)",
  "function borrowBalanceStored(address account) view returns (uint256)",
  "function getCash() view returns (uint256)",
  "function borrowRatePerBlock() view returns (uint256)",
  "event Failure(uint256 code, uint256 info, uint256 detail)",
  "event Mint(address minter, uint256 mintAmount, uint256 mintTokens)",
  "event Borrow(address borrower, uint256 borrowAmount, uint256 accountBorrows, uint256 totalBorrows)",
]);

export const comptrollerAbi = parseAbi([
  "function enterMarkets(address[] cTokens) returns (uint256[])",
  "function getAccountLiquidity(address account) view returns (uint256, uint256, uint256)",
  "function checkMembership(address account, address cToken) view returns (bool)",
  "function markets(address cToken) view returns (bool, uint256, bool)",
  "function borrowGuardianPaused(address cToken) view returns (bool)",
  "function mintGuardianPaused(address cToken) view returns (bool)",
  "event MarketEntered(address cToken, address account)",
  "event Failure(uint256 code, uint256 info, uint256 detail)",
]);

export const lendOracleAbi = parseAbi(["function getUnderlyingPrice(address cToken) view returns (uint256)"]);

export const aggregatorAbi = parseAbi([
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
]);

/** Compound's TokenErrorReporter codes that a person can act on, in words. */
export const LEND_ERROR_COPY: Record<number, string> = {
  3: "QIELend refused it: the loan would go over what your collateral allows, or the market is paused.",
  12: "QIELend wasn’t allowed to take your QIE yet. Approve it again.",
  13: "Not enough in your wallet for this step.",
  14: "QIELend’s pool doesn’t have that much QUSDC right now.",
};

export function lendErrorCopy(code: number): string {
  return LEND_ERROR_COPY[code] ?? `QIELend said no (code ${code}). Nothing moved.`;
}
