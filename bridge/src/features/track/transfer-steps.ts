import { formatUnits } from "viem";

import { findChain } from "@/engine/chains";
import { LANE_INFO } from "@/engine/route";
import type { ServerTransfer } from "@/features/flow/api";
import type { StepView } from "@/features/flow/use-runner";
import { formatAmount } from "@/lib/format";

/** The same timeline as the review modal's, derived from the server's record (rule 3: one record, every surface). */
export function stepsFromTransfer(t: ServerTransfer): StepView[] {
  const lane = LANE_INFO[t.lane];
  const source = findChain(t.from.chainId)?.name ?? "";
  const amount = formatAmount(Number(formatUnits(BigInt(t.from.amount), t.from.decimals)));
  const started = new Date(t.createdAt).getTime();
  const qie = (raw: string | null) => formatAmount(Number(formatUnits(BigInt(raw ?? "0"), 18)));
  const filled = t.state !== "started" && t.state !== "refunded";
  const steps: StepView[] = [
    { id: "deposit", label: `Sent ${amount} ${t.from.symbol} on ${source}`, chainId: t.from.chainId, who: "you", state: t.tx.source ? "done" : "progress", tx: t.tx.source ?? undefined },
    {
      id: "fill",
      label: `Relay delivers WQIE on ${lane.name}`,
      chainId: lane.chainId,
      who: "wait",
      state: t.state === "refunded" ? "failed" : filled ? "done" : "progress",
      tx: (t.state === "refunded" ? t.tx.refund : t.tx.fill) ?? undefined,
      note: t.state === "refunded" ? `Relay refunded ${t.from.symbol} on ${source}` : t.wqieArrived ? `${qie(t.wqieArrived)} WQIE arrived` : undefined,
      startedAt: started,
    },
    {
      id: "burn",
      label: `Burn WQIE on ${lane.name} for QIE`,
      chainId: lane.chainId,
      who: "you",
      state: t.tx.burn ? "done" : t.state === "filled" || t.state === "partial" ? "active" : "preview",
      tx: t.tx.burn ?? undefined,
      note: !t.tx.burn && (t.state === "filled" || t.state === "partial") ? "Waiting for your signature: open the bridge with this wallet to finish" : undefined,
    },
    {
      id: "release",
      label: "QIE's bridge pays QIE on QIE",
      chainId: 1990,
      who: "wait",
      state: t.state === "done" ? "done" : t.state === "burned" || t.state === "stalled" ? "progress" : "preview",
      tx: t.tx.release ?? undefined,
      etaSeconds: lane.medianSeconds,
      startedAt: t.burnedAt ? new Date(t.burnedAt).getTime() : undefined,
      note:
        t.state === "done"
          ? `${qie(t.releasedQie)} QIE arrived`
          : t.state === "stalled"
            ? "QIE's bridge hasn't released yet. Your funds are safe in its contract; it usually finishes in a minute."
            : undefined,
    },
  ];
  return steps;
}

export function stateLabel(t: ServerTransfer): { text: string; tone: "live" | "done" | "refund" | "warn" } {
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
