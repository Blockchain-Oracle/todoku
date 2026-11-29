import { formatUnits } from "viem";

import { QIE_CHAIN_ID } from "@/config/qie";
import { findChain } from "@/engine/chains";
import { LANE_INFO } from "@/engine/route";
import { legState } from "@/engine/legs";
import { needsFinish, type ServerTransfer } from "@/features/flow/api";
import type { StepView } from "@/features/flow/use-runner";
import { formatAmount, shortAddress } from "@/lib/format";

/**
 * A plan's legs as the server holds them: sent legs are in progress (their tx checked on chain), landed legs are done
 * with what arrived. Relay legs are Relay's work once sent; every other leg is the sender's signature.
 */
function planStepsFromTransfer(t: ServerTransfer): StepView[] {
  const legs = t.legs ?? [];
  const states = legs.map(legState);
  const next = states.findIndex((st) => st !== "landed");
  return legs.map((l, i) => ({
    id: l.id,
    label: l.label,
    chainId: l.chainId,
    who: "you" as const,
    state: states[i] === "landed" ? ("done" as const) : states[i] === "sent" ? ("progress" as const) : ("preview" as const),
    tx: l.tx ?? undefined,
    note: l.arrived && t.to && i === legs.length - 1 ? `${formatAmount(Number(formatUnits(BigInt(l.arrived), t.to.decimals)))} ${t.to.symbol} arrived` : undefined,
    startedAt: i === next && l.tx ? new Date(t.updatedAt).getTime() : undefined,
  }));
}

/**
 * The same timeline as the card's tracker, in the same words, derived from the server's record (rule 3). `mine` is
 * false for anyone looking at someone else's transfer (the explorer, a shared link): their steps belong to the sender.
 */
export function stepsFromTransfer(t: ServerTransfer, mine = true): StepView[] {
  if (t.kind === "plan") return planStepsFromTransfer(t);
  const whose = mine ? "your" : "the sender's";
  const lane = LANE_INFO[t.lane];
  const source = findChain(t.from.chainId)?.name ?? "";
  const amount = formatAmount(Number(formatUnits(BigInt(t.from.amount), t.from.decimals)));
  const started = new Date(t.createdAt).getTime();
  const qie = (raw: string | null) => formatAmount(Number(formatUnits(BigInt(raw ?? "0"), 18)));
  const filled = t.state !== "started" && t.state !== "refunded";
  const waitingOnYou = !t.tx.burn && (t.state === "filled" || t.state === "partial");
  const steps: StepView[] = [
    { id: "deposit", label: `Send ${amount} ${t.from.symbol} on ${source}`, chainId: t.from.chainId, who: "you", state: t.tx.source ? "done" : "progress", tx: t.tx.source ?? undefined },
    {
      id: "fill",
      label: `Relay moves it to ${lane.name}`,
      chainId: lane.chainId,
      who: "wait",
      state: t.state === "refunded" ? "failed" : filled ? "done" : "progress",
      tx: (t.state === "refunded" ? t.tx.refund : t.tx.fill) ?? undefined,
      note: t.state === "refunded" ? `Relay sent your ${t.from.symbol} back on ${source}` : undefined,
      startedAt: started,
      etaSeconds: 30,
      etaBy: "Relay",
    },
    {
      id: "burn",
      label: t.wqieArrived ? `Release ${qie(t.burnAmount ?? t.wqieArrived)} QIE` : "Release your QIE",
      chainId: lane.chainId,
      who: "you",
      state: t.tx.burn ? "done" : "preview",
      tx: t.tx.burn ?? undefined,
      note: waitingOnYou ? `Waiting for ${whose} signature on ${lane.name}` : undefined,
    },
    {
      id: "release",
      label: "Native QIE lands on QIE",
      chainId: QIE_CHAIN_ID,
      who: "wait",
      state: t.state === "done" ? "done" : t.state === "burned" || t.state === "stalled" ? "progress" : "preview",
      tx: t.tx.release ?? undefined,
      etaSeconds: lane.medianSeconds,
      startedAt: t.burnedAt ? new Date(t.burnedAt).getTime() : undefined,
      note:
        t.state === "done"
          ? `${qie(t.releasedQie)} QIE arrived`
          : t.state === "stalled"
            ? "QIE's bridge hasn't paid yet. The money is safe in its contract."
            : undefined,
    },
  ];
  const waitingToFinish = needsFinish(t) && t.state === "done";
  const last = t.tx.finish ? "done" : "preview";
  if (t.deliver === "wqie") steps.push({ id: "wrap", label: "Wrap into WQIE on QIE", chainId: QIE_CHAIN_ID, who: "you", state: t.tx.finish ? "done" : last, note: waitingToFinish ? `Waiting for ${whose} signature on QIE` : undefined });
  if (t.recipient) steps.push({ id: "send", label: `Send to ${shortAddress(t.recipient)} on QIE`, chainId: QIE_CHAIN_ID, who: "you", state: t.tx.finish ? "done" : last, tx: t.tx.finish ?? undefined, note: waitingToFinish && t.deliver !== "wqie" ? `Waiting for ${whose} signature on QIE` : undefined });
  return steps;
}

export function stateLabel(t: ServerTransfer): { text: string; tone: "live" | "done" | "refund" | "warn" } {
  if (t.kind === "plan") return t.state === "done" ? { text: "Delivered", tone: "done" } : { text: "In progress", tone: "live" };
  if (t.state === "done" && needsFinish(t)) return { text: "Needs your signature", tone: "warn" };
  switch (t.state) {
    case "done":
      return { text: "Delivered", tone: "done" };
    case "refunded":
      return { text: "Refunded", tone: "refund" };
    case "stalled":
      return { text: "Waiting on QIE's bridge", tone: "warn" };
    case "filled":
    case "partial":
      return { text: "Needs your signature", tone: "warn" };
    case "failed":
      return { text: "Failed", tone: "warn" };
    default:
      return { text: "In progress", tone: "live" };
  }
}

/** The user has a step to sign: the card can continue it (/?t=<id>). */
export function canContinue(t: ServerTransfer): boolean {
  if (t.kind === "plan") {
    if (t.state === "done" || t.state === "refunded" || t.state === "failed") return false;
    const states = (t.legs ?? []).map(legState);
    const next = states.findIndex((st) => st !== "landed");
    // The user is needed for the next pending leg once everything before it has landed (or to watch a sent one land).
    return next >= 0;
  }
  return (!t.tx.burn && (t.state === "filled" || t.state === "partial")) || (t.state === "done" && needsFinish(t));
}
