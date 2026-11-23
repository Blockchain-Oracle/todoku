import { AGENT, REWARDS } from "@/config/constants";

/**
 * Reward arithmetic (C12, C21, D10), kept pure so it can be tested and shown before payment. Every reward is a
 * share of what Todoku earns on the order, so the programme can never pay out more than an order makes.
 */

/** What the quote snapshotted about pricing and rewards (`orders.terms`). */
export interface RewardTermsSnapshot {
  commission?: number;
  commissionCap?: number | null;
  commissionFlat?: number | null;
  rewards?: { multiplier: number; tier: Tier };
  /** The wallet whose invite link the payer arrived with (checked again on release). */
  ref?: string | null;
}

export type Tier = "default" | "paidId" | "verified";

export function tierFor(identity: { isPaidId: boolean; verified: boolean }): { tier: Tier; multiplier: number } {
  if (identity.verified) return { tier: "verified", multiplier: REWARDS.tierMultiplier.verified };
  if (identity.isPaidId) return { tier: "paidId", multiplier: REWARDS.tierMultiplier.paidId };
  return { tier: "default", multiplier: REWARDS.tierMultiplier.default };
}

/** Todoku's gross margin on an order: the provider's % commission (capped), or a flat amount for exam PINs. */
export function commissionLocal(terms: RewardTermsSnapshot, amountLocal: number): number {
  if (terms.commissionFlat) return terms.commissionFlat;
  const percent = amountLocal * (terms.commission ?? 0);
  return terms.commissionCap ? Math.min(percent, terms.commissionCap) : percent;
}

const kobo = (n: number) => Math.floor(n * 100) / 100;

export function cashbackLocal(commission: number, multiplier: number): number {
  return kobo(Math.min(commission * REWARDS.cashbackShare * multiplier, REWARDS.perOrderMaxLocal));
}

export function referralLocal(commission: number): number {
  return kobo(Math.min(commission * REWARDS.referralShare, REWARDS.perOrderMaxLocal));
}

/** A shop's share of an order placed through its storefront link (C10, D34). */
export function shopLocal(commission: number): number {
  return kobo(Math.min(commission * AGENT.shopShare, REWARDS.perOrderMaxLocal));
}

/** What is left of a want once the wallet's and the programme's 24-hour caps are counted. */
export function withinCaps(want: number, walletToday: number, programToday: number): number {
  return kobo(Math.max(0, Math.min(want, REWARDS.perWalletDailyLocal - walletToday, REWARDS.programDailyLocal - programToday)));
}
