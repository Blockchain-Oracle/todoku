import { formatUnits } from "viem";

import { QIE_CHAIN_ID } from "@/config/qie";
import { findChain } from "@/engine/chains";
import { LANE_INFO, ROUTER_NAME } from "@/engine/route";
import { legState } from "@/engine/legs";
import { needsFinish, type ServerTransfer } from "@/features/flow/api";
import type { StepView } from "@/features/flow/use-runner";
import { formatAmount, shortAddress } from "@/lib/format";

/**
 * A plan's legs as the server holds them, in the card's own shape (bug B19): each leg is the sender's signature, and a
 * Relay or bridge leg then lands by someone else's hand (Relay, or QIE's bridge), never "sender signs".
 */
function planStepsFromTransfer(t: ServerTransfer): StepView[] {
  const legs = t.legs ?? [];
  const states = legs.map(legState);
  const next = states.findIndex((st) => st !== "landed");
  const startedAt = new Date(t.updatedAt).getTime();
  return legs.flatMap((l, i): StepView[] => {
    const st = states[i];
    const last = i === legs.length - 1;
    const arrived = l.arrived && t.to && last ? `${formatAmount(Number(formatUnits(BigInt(l.arrived), t.to.decimals)))} ${t.to.symbol} arrived` : undefined;
    const signed: StepView = {
      id: `${i}-sign`,
      label: l.label,
      chainId: l.chainId,
      who: "you",
      state: st === "pending" ? "preview" : "done",
      tx: l.tx ?? undefined,
      note: l.kind === "relay" || l.kind === "bridge" ? undefined : arrived,
    };
    if (l.kind !== "relay" && l.kind !== "bridge") return [signed];
    const by = l.kind === "relay" ? "Relay" : "QIE's bridge";
    const land: StepView = {
      id: `${i}-land`,
      label: l.kind === "relay" ? "Relay delivers it" : "QIE's bridge pays it out",
      chainId: l.target?.chainId ?? l.chainId,
      who: "wait",
      state: st === "landed" ? "done" : st === "sent" ? "progress" : "preview",
      note: arrived,
      etaBy: by,
      startedAt: i === next && st === "sent" ? startedAt : undefined,
    };
    return [signed, land];
  });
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
      label: `${ROUTER_NAME[t.router] ?? "Relay"} moves it to ${lane.name}`,
      chainId: lane.chainId,
      who: "wait",
      state: t.state === "refunded" ? "failed" : filled ? "done" : "progress",
      tx: (t.state === "refunded" ? t.tx.refund : t.tx.fill) ?? undefined,
      note: t.state === "refunded" ? `${ROUTER_NAME[t.router] ?? "Relay"} sent your ${t.from.symbol} back on ${source}` : undefined,
      startedAt: started,
      etaSeconds: 30,
      etaBy: ROUTER_NAME[t.router] ?? "Relay",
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

/** The user has a step to sign: the card can continue it (/?t=<id>). */
export function canContinue(t: ServerTransfer): boolean {
  if (t.kind === "plan") {
    if (t.state === "done" || t.state === "refunded" || t.state === "failed" || t.state === "cancelled") return false;
    const states = (t.legs ?? []).map(legState);
    const next = states.findIndex((st) => st !== "landed");
    // The user is needed for the next pending leg once everything before it has landed (or to watch a sent one land).
    return next >= 0;
  }
  return (!t.tx.burn && (t.state === "filled" || t.state === "partial")) || (t.state === "done" && needsFinish(t));
}
