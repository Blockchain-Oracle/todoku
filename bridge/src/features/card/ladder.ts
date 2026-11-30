import { COPY } from "@/config/copy";
import { blocks, type ConditionId, type Fix } from "@/engine/graph";
import type { Route } from "@/engine/route";
import type { Token } from "@/engine/tokens";
import { type Vm, VM_NAME } from "@/engine/vm";

/**
 * The card's button ladder: the first missing thing wins,
 * the button names it, the note under the card says why in full (never cut off), and when a fix exists the button is
 * that fix. Only Review is in the primary colour (rule 5). Pure, so every rung is testable.
 */

export type Act = { kind: "connect"; vm?: Vm } | { kind: "review" } | Fix;

export interface Rung {
  label: string;
  act?: Act;
  disabled?: boolean;
  /** "fix" buttons are secondary; only Review (and Connect) are primary. */
  tone: "primary" | "fix" | "idle";
  note?: { tone: "info" | "warn" | "error"; text: string };
}

export interface LadderInput {
  wallet: "connected" | "restoring" | "none";
  /** False when the connected wallet is a contract (QIE's bridge pays the same address). */
  walletOk: boolean;
  from: Token | null;
  to: Token | null;
  /** The amount typed, in base units (null when empty or not a number). */
  raw: bigint | null;
  balance: { state: "loading" | "unread" | "known"; raw: bigint; text: string };
  chainName: string;
  recipient: { status: "none" | "ok" | "checking" | "bad"; reason?: string };
  route: Route | undefined;
  /** The price on screen belongs to another input. */
  stale: boolean;
  fetching: boolean;
  error: string | null;
  /** The smallest amount a route takes, and that in USD ("about $0.42"), when every route said "too small". */
  minimum: { amount: string; usd: string | null } | null;
  /** Dashed rows already on screen (their reason isn't repeated in the note: bug B15). */
  unavailableRows: number;
  notice: string | null;
  /** A Solana, Tron or TON source: its own wallet sends (the EVM wallet still receives and signs the release). */
  source?: { vm: Vm; connected: boolean };
  /** A Solana, Tron or TON destination: the address there that gets it (a connected wallet). */
  dest?: { vm: Vm; address: string | null };
}

/** Short button words per refusal; the full reason goes in the note. */
const SHORT: Record<ConditionId, string> = {
  "lane-paused": "QIE's bridge is paused",
  "lane-reserve": "Too large for QIE's bridge now",
  "eth-cap": "Over today's Ethereum limit",
  "thin-pool": "Review",
  "too-large": "Too large for today's pools",
  "bridge-reserve": "Too large for QIE's bridge now",
  "gas-short": "Not enough for the network fee",
};

export function ladder(i: LadderInput): Rung {
  if (i.wallet === "restoring") return { label: "Restoring your wallet…", disabled: true, tone: "idle" };
  // Sending from Solana, Tron or TON: that wallet first (it's where the money starts), then the EVM wallet that receives
  // on BNB Chain and signs QIE's release.
  const fromOther = Boolean(i.source && i.source.vm !== "evm");
  if (i.source && fromOther && !i.source.connected)
    return { label: `Connect a ${VM_NAME[i.source.vm]} wallet to send`, act: { kind: "connect", vm: i.source.vm }, tone: "primary", note: { tone: "info", text: COPY.twoWallets(VM_NAME[i.source.vm]) } };
  if (i.wallet === "none") {
    if (fromOther) return { label: "Connect an EVM wallet to receive", act: { kind: "connect" }, tone: "primary", note: { tone: "info", text: COPY.evmReceives } };
    const note = i.from && i.raw && !i.route && i.minimum && !i.stale ? { tone: "info" as const, text: COPY.belowMin(i.minimum.amount, i.from.symbol) } : undefined;
    return { label: "Connect wallet", act: { kind: "connect" }, tone: "primary", note };
  }
  if (!i.walletOk) return { label: "This wallet can't use QIE's bridge", disabled: true, tone: "idle", note: { tone: "error", text: COPY.contractWallet } };
  if (!i.from) return { label: "Pick a token to send", act: { kind: "pick", label: "Pick a token to send", side: "from" }, tone: "fix" };
  if (!i.to) return { label: "Pick what you get", act: { kind: "pick", label: "Pick what you get", side: "to" }, tone: "fix" };
  if (i.dest && i.dest.vm !== "evm" && !i.dest.address)
    return { label: `Connect a ${VM_NAME[i.dest.vm]} wallet to receive`, act: { kind: "connect", vm: i.dest.vm }, tone: "primary", note: { tone: "info", text: COPY.destWallet(VM_NAME[i.dest.vm]) } };
  if (!i.raw || i.raw === 0n) return { label: "Enter an amount", disabled: true, tone: "idle" };

  // A balance not read yet (or a failed read) is unknown, never zero.
  if (i.balance.state === "loading") return { label: "Reading your balance…", disabled: true, tone: "idle" };
  if (i.balance.state === "unread") return { label: `Can't read your ${i.from.symbol} right now`, disabled: true, tone: "idle", note: { tone: "info", text: COPY.balanceUnread(i.from.symbol, i.chainName) } };
  if (i.raw > i.balance.raw) return { label: `Not enough ${i.from.symbol}`, disabled: true, tone: "idle", note: { tone: "info", text: COPY.insufficient(i.balance.text, i.from.symbol, i.chainName) } };

  if (i.recipient.status === "checking") return { label: "Checking the name…", disabled: true, tone: "idle" };
  if (i.recipient.status === "bad") return { label: "Check the recipient", act: { kind: "settings", label: "Open settings" }, tone: "fix", note: { tone: "error", text: i.recipient.reason ?? "" } };

  if (!i.route) {
    if (i.fetching || i.stale) return { label: "Finding routes…", disabled: true, tone: "idle" };
    if (i.error) return { label: "Routes unavailable", disabled: true, tone: "idle", note: { tone: "error", text: i.error } };
    if (i.minimum) {
      const usd = i.minimum.usd ? ` (about ${i.minimum.usd})` : "";
      return {
        label: `Use ${i.minimum.amount} ${i.from.symbol}`,
        act: { kind: "amount", label: `Use ${i.minimum.amount} ${i.from.symbol}`, amount: i.minimum.amount },
        tone: "fix",
        note: { tone: "info", text: `${COPY.belowMin(i.minimum.amount, i.from.symbol)}${usd}. ${COPY.minimumWhy}` },
      };
    }
    return { label: "No route right now", disabled: true, tone: "idle", note: i.unavailableRows ? undefined : { tone: "info", text: i.notice ?? COPY.noRoute(i.from.symbol, i.chainName) } };
  }

  const refusal = blocks(i.route.conditions);
  if (refusal) {
    const note = { tone: "error" as const, text: refusal.copy };
    if (refusal.fix) return { label: refusal.fix.label, act: refusal.fix, tone: "fix", note };
    return { label: SHORT[refusal.id], disabled: true, tone: "idle", note };
  }
  if (i.stale) return { label: "Updating price…", disabled: true, tone: "idle" };
  const warning = i.route.conditions.find((c) => !c.blocks);
  return { label: "Review", act: { kind: "review" }, tone: "primary", note: warning ? { tone: "warn", text: warning.copy } : undefined };
}
