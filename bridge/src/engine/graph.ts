import type { Token } from "./tokens";

/**
 * The availability graph's vocabulary (context/bridge/fidelity/capability-graph.yaml): every reason a route can't run
 * or costs extra, and the one tap that fixes it. The quote server attaches conditions to routes; the card's button,
 * its note line, the route rows and the review all render these, so a "can't" reads the same everywhere (rules 2–3).
 */

/** The one tap that fixes a condition. */
export type Fix =
  /** Set the amount, in the "send" token's units ("Use 0.42 USDC"). */
  | { kind: "amount"; label: string; amount: string }
  /** Change one or both sides ("Send WBNB home", "Bring QIE in"). */
  | { kind: "pair"; label: string; from?: Token | null; to?: Token | null }
  /** Open the token picker for one side. */
  | { kind: "pick"; label: string; side: "from" | "to" }
  | { kind: "settings"; label: string };

export type ConditionId =
  | "lane-paused"
  | "lane-reserve"
  | "eth-cap"
  | "thin-pool"
  | "too-large"
  | "bridge-reserve"
  /** No gas on a chain the person signs on, and nothing covers it (fee cover used, empty or off). */
  | "gas-short";

export interface Condition {
  id: ConditionId;
  copy: string;
  /** Blocks the route (a refusal) or only warns (a cost shown in the read-back). */
  blocks: boolean;
  fix?: Fix;
}

/**
 * How the network fee is paid on one chain the person signs on (Hashi's lesson: gas is never a dead end).
 * - held: they already hold it.
 * - keeps: the native coin is also the input; the amount keeps the fee back.
 * - gasless: USDC with a permit; Relay pays the gas, the person signs a message.
 * - relay: Relay delivers the gas with the fill (topupGas).
 * - cover: Todoku's fee-cover wallet sends it just before the step.
 * - short: none of the above (a "gas-short" condition says what to do).
 */
export type GasHow = "held" | "keeps" | "gasless" | "relay" | "cover" | "short";

export interface GasLine {
  chainId: number;
  /** The chain's native coin ("ETH"). */
  symbol: string;
  how: GasHow;
  /** Native base units this chain's steps need, with the margin (a string: it travels as JSON). */
  need: string;
  /** That, in USD (null when no price). */
  usd: number | null;
  /** What the person holds there now, or null when it wasn't read (unknown is never zero). */
  have: string | null;
}

export const blocks = (conditions: readonly Condition[]) => conditions.find((c) => c.blocks) ?? null;
