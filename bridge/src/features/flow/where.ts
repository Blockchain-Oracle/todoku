import { findChain } from "@/engine/chains";

import type { Phase, StepView } from "./use-runner";

/**
 * Where a transfer stands, in one line (Hashi's tracker states, revamp R5): who holds the money now, what we're
 * waiting for, whether the tab can close, and whether cancelling is still possible. Pure, from the steps alone, so the
 * card's tracker, the tab title and the toasts agree.
 */
export interface Where {
  /** "In your wallet on Base · your signature is next" */
  line: string;
  /** The server watches from here on: closing the tab changes nothing. */
  safeToClose: boolean;
  /** Nothing has left the wallet yet. */
  canCancel: boolean;
  /** The step everyone is looking at (for the tab title). */
  live: StepView | null;
}

const chainName = (id: number) => findChain(id)?.name ?? "";

export function whereItStands(steps: StepView[], phase: Phase, recorded: boolean): Where {
  const live = steps.find((s) => s.state === "active" || s.state === "progress") ?? null;
  const sent = steps.some((s) => s.tx || s.state === "done");
  const canCancel = phase === "running" && !sent;
  if (phase === "done") return { line: "Delivered", safeToClose: true, canCancel: false, live: null };
  if (phase === "refunded") return { line: "Sent back to where it came from", safeToClose: true, canCancel: false, live: null };
  if (phase === "failed") {
    const stopped = steps.find((s) => s.state === "failed");
    return {
      line: sent ? `Stopped at "${stopped?.label ?? "a step"}" · your money waits at your own address` : "Stopped before anything was sent",
      safeToClose: recorded || !sent,
      canCancel: false,
      live: null,
    };
  }
  if (!live) return { line: sent ? "Working…" : "Getting ready…", safeToClose: false, canCancel, live: null };
  if (live.who === "you") {
    const where = chainName(live.chainId);
    return {
      line: sent ? `Waiting in your wallet${where ? ` on ${where}` : ""} · your signature is next` : `Still in your wallet${where ? ` on ${where}` : ""} · sign to start`,
      // A signature can only happen here: keep the tab open until it's done.
      safeToClose: false,
      canCancel,
      live,
    };
  }
  // Someone else's leg: the router named on the step, QIE's bridge on a release, Todoku when it's sending gas.
  const holder = live.id.includes("cover") || live.id.startsWith("gas") ? "Todoku" : (live.etaBy ?? "QIE's bridge");
  const where = chainName(live.chainId);
  return {
    line: holder === "Todoku" ? `Todoku is sending gas${where ? ` on ${where}` : ""}` : `${holder} has it · landing on ${where}`,
    // Someone else's leg, and the server has the record: it keeps going with the tab closed.
    safeToClose: recorded,
    canCancel: false,
    live,
  };
}
