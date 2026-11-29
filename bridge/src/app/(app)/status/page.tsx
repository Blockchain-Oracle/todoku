import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { findChain } from "@/engine/chains";
import { formatAmount } from "@/lib/format";
import { cn } from "@/lib/utils";
import { coverLow, systemStatus } from "@/server/system/status";

export const metadata: Metadata = {
  title: "Status",
  description: "Is QIE's bridge open, are Relay and QIEDEX answering, and can Todoku cover fees: read live.",
};

type Tone = "ok" | "warn" | "down";

function Row({ tone, name, detail, logo }: { tone: Tone; name: string; detail: string; logo?: string }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", tone === "ok" ? "bg-success-ink" : tone === "warn" ? "bg-[#d99a1e]" : "bg-destructive")} />
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" width={20} height={20} className="size-5 shrink-0 rounded-md" />
      ) : null}
      <span className="min-w-0 flex-1 font-medium">{name}</span>
      <span className="text-right text-sm text-muted-foreground">{detail}</span>
      <span className="sr-only">{tone === "ok" ? "working" : tone === "warn" ? "degraded" : "down"}</span>
    </li>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">{title}</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-3xl bg-card ring-1 ring-border">{children}</ul>
    </section>
  );
}

const qie = (v: string | null) => (v === null ? "—" : `${formatAmount(Number(v))} QIE`);

async function Live() {
  await connection();
  const s = await systemStatus();
  const bsc = s.lanes.bsc;
  const eth = s.lanes.eth;
  const worker = s.workerAgeSeconds;
  return (
    <div className="flex flex-col gap-8">
      <Group title="QIE's bridge">
        <Row
          tone={bsc.paused ? "down" : bsc.paused === null ? "warn" : "ok"}
          logo={findChain(56)?.logo}
          name="BNB Chain lane"
          detail={bsc.paused ? "Paused" : `${qie(bsc.reserveQie)} ready to pay out`}
        />
        <Row
          tone={eth.inLeftQie === "0" ? "warn" : "ok"}
          logo={findChain(1)?.logo}
          name="Ethereum lane"
          detail={`${qie(eth.inLeftQie)} in · ${qie(eth.outLeftQie)} out left today`}
        />
      </Group>

      <Group title="Routes">
        <Row tone={s.services.relay ? "ok" : "down"} logo="/providers/relay.webp" name="Relay" detail={s.services.relay ? "Answering" : "Not answering"} />
        <Row tone={s.services.qiedex ? "ok" : "down"} logo="/providers/qiedex.png" name="QIEDEX" detail={s.services.qiedex ? "Answering, pools current" : "Not answering or behind"} />
      </Group>

      <Group title="QIE network">
        {s.rpcs.map((r) => (
          <Row key={r.url} tone={r.ok ? "ok" : "down"} name={new URL(r.url).host} detail={r.ok && r.ms !== null ? `${r.ms} ms` : "Not answering"} />
        ))}
      </Group>

      <Group title="Fee cover">
        {s.covers.map((c) => (
          <Row
            key={c.chainId}
            tone={c.coversLeft === null ? "warn" : c.coversLeft === 0 ? "down" : coverLow(c) ? "warn" : "ok"}
            logo={findChain(c.chainId)?.logo}
            name={findChain(c.chainId)?.name ?? String(c.chainId)}
            detail={c.balance === null ? "Can't read it right now" : `${formatAmount(Number(c.balance))} ${c.symbol} · ${c.coversLeft === null ? "—" : `about ${c.coversLeft.toLocaleString("en")} covers`}`}
          />
        ))}
      </Group>

      <Group title="Watcher">
        <Row
          tone={worker === null ? "down" : worker < 60 ? "ok" : "warn"}
          name="Transfer watcher"
          detail={worker === null ? "Not running" : worker < 60 ? `Checked ${Math.round(worker)} s ago` : `Last checked ${Math.round(worker / 60)} min ago`}
        />
      </Group>

      <p className="font-mono text-xs text-muted-foreground">Read live · {new Date(s.checkedAt).toISOString().slice(11, 19)} UTC</p>
    </div>
  );
}

export default function StatusPage() {
  return (
    <section className="wrap flex max-w-3xl flex-col gap-5 py-10 lg:py-16">
      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">/ Status</p>
      <h1 className="mb-3 font-display text-[2.6rem] font-bold leading-[0.95] tracking-[-0.045em] sm:text-6xl">
        Is it all <span className="text-second">running?</span>
      </h1>
      <Suspense fallback={<Skeleton className="h-[32rem] rounded-3xl" />}>
        <Live />
      </Suspense>
    </section>
  );
}
