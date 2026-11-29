/**
 * A plan leg's real state, shared by the server and the browser: pending → sent (the user's tx is confirmed) →
 * landed (what it brings has arrived). "done" is the old single state, read as landed only when its arrival is known
 * or the leg is one atomic transaction on QIE.
 */

/** Legs that finish in their own single transaction on QIE: confirmed means landed. */
export const ATOMIC_LEGS: ReadonlySet<string> = new Set(["unwrap", "wrap", "dex", "qusdc-mint", "qusdc-redeem", "send"]);

export type LegState = "pending" | "sent" | "landed";

export function legState(l: { kind: string; state: string; arrived?: string; tx: string | null }): LegState {
  if (l.state === "landed") return "landed";
  if (l.state === "done") return l.arrived || ATOMIC_LEGS.has(l.kind) ? "landed" : "sent";
  if (l.state === "sent" || l.tx) return "sent";
  return "pending";
}
