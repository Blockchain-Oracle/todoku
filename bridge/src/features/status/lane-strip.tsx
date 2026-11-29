import { connection } from "next/server";

import { laneState } from "@/server/lanes";

const qie = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });

function Dot({ tone }: { tone: "ok" | "warn" | "off" }) {
  const colour = tone === "ok" ? "bg-success" : tone === "warn" ? "bg-live" : "bg-muted-foreground";
  return <span aria-hidden className={`inline-block size-2 rounded-full ${colour}`} />;
}

/** QIE's two bridge lanes, read live: open or paused, what each can pay out on QIE, today's Ethereum allowance. */
export async function LaneStrip() {
  await connection();
  const lanes = await laneState();
  const bscOpen = lanes.bsc.paused === false;
  const items = [
    {
      key: "bsc",
      tone: lanes.bsc.paused === null ? "off" : bscOpen ? "ok" : "warn",
      label: "QIE Bridge · BNB Chain",
      value: lanes.bsc.paused === null ? "Not answering" : bscOpen ? `${qie.format(Number(lanes.bsc.reserveQie ?? 0))} QIE ready` : "Paused",
    },
    {
      key: "eth",
      tone: lanes.eth.inLeftQie === null ? "off" : "ok",
      label: "QIE Bridge · Ethereum",
      value: lanes.eth.inLeftQie === null ? "Not answering" : `${qie.format(Number(lanes.eth.inLeftQie))} QIE left today`,
    },
  ] as const;
  return (
    <ul className="flex flex-col items-center gap-2 sm:flex-row sm:gap-6">
      {items.map((item) => (
        <li key={item.key} className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
          <Dot tone={item.tone} />
          <span>{item.label}</span>
          <span className="text-foreground">{item.value}</span>
        </li>
      ))}
    </ul>
  );
}
