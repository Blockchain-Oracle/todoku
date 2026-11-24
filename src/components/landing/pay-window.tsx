"use client";

import { ArrowRight, ChevronRight, GraduationCap, RotateCcw, ShieldCheck, Smartphone, Tv, Wifi, Zap } from "lucide-react";
import Link from "next/link";
import { type KeyboardEvent, useRef, useState } from "react";

import { OperatorLogo } from "@/components/app/pay/operator-logo";
import { Wordmark } from "@/components/site/wordmark";
import { SERVICES, type ServiceEntry, type ServiceKind } from "@/config/services";
import { formatNaira } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The product, big (tasteskill app-frame): one Todoku window across the page with the five kinds of bill, every
 * biller Todoku pays (the real catalogue, logos and all), and the open one priced in QIE at today's rate. It works:
 * pick a kind, a biller and an amount, and the window shows what you would pay and what happens to the money.
 */

const KINDS: { kind: ServiceKind; label: string; icon: typeof Zap }[] = [
  { kind: "airtime", label: "Airtime", icon: Smartphone },
  { kind: "data", label: "Data", icon: Wifi },
  { kind: "electricity", label: "Power", icon: Zap },
  { kind: "tv", label: "TV", icon: Tv },
  { kind: "exam", label: "Exams", icon: GraduationCap },
];

const AMOUNTS: Record<ServiceKind, number[]> = {
  airtime: [500, 1_000, 2_000, 5_000],
  data: [500, 1_000, 2_000, 5_000],
  electricity: [2_000, 5_000, 10_000, 20_000],
  tv: [2_000, 5_000, 10_000, 20_000],
  exam: [2_000, 5_000, 10_000],
};

const NG = SERVICES.filter((s) => s.country === "NG");
const byKind = (kind: ServiceKind) => NG.filter((s) => s.kind === kind);

/** What the list says under a biller's name. */
function detail(s: ServiceEntry): string {
  if (s.kind === "electricity") return s.areas ?? "Prepaid and postpaid";
  if (s.kind === "airtime") return s.minLocal ? `Any amount from ${formatNaira(s.minLocal)}` : "Any amount";
  if (s.kind === "data") return "Daily, weekly and monthly plans";
  if (s.kind === "tv") return s.verifiable ? "Renew or change plan · name checked" : "Renew or change plan";
  return s.shortName === "JAMB" ? "UTME and Direct Entry e-PINs" : "Result checker PINs";
}

function what(s: ServiceEntry): string {
  return { airtime: "airtime", data: "data", electricity: "token", tv: "subscription", exam: "PIN" }[s.kind];
}

function qie(naira: number, nairaPerQie: number | null): string | null {
  if (!nairaPerQie) return null;
  const n = naira / nairaPerQie;
  return n.toLocaleString("en-NG", { maximumFractionDigits: n < 10 ? 2 : n < 1000 ? 1 : 0 });
}

export function PayWindow({ nairaPerQie }: { nairaPerQie: number | null }) {
  const [kind, setKind] = useState<ServiceKind>("airtime");
  const [serviceId, setServiceId] = useState(byKind("airtime")[0].id);
  const [amount, setAmount] = useState(1_000);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const list = byKind(kind);
  const service = list.find((s) => s.id === serviceId) ?? list[0];
  const price = qie(amount, nairaPerQie);

  const pickKind = (next: ServiceKind) => {
    setKind(next);
    setServiceId(byKind(next)[0].id);
    setAmount(AMOUNTS[next][1] ?? AMOUNTS[next][0]);
  };

  // Tabs follow the ARIA pattern: arrows move between them, the panel follows.
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + KINDS.length) % KINDS.length;
    pickKind(KINDS[next].kind);
    tabs.current[next]?.focus();
  };

  return (
    <div data-ui className="lp-fill mt-10 flex min-h-[34rem] flex-col overflow-hidden rounded-[28px] border border-border bg-card shadow-[0_30px_80px_-40px_rgb(22_22_23/0.35)] lg:mt-12 lg:min-h-0">
      {/* The app's own header */}
      <div className="flex items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
        <Wordmark className="text-[1.15rem]" />
        <span className="text-sm font-semibold text-muted-foreground">Pay a bill</span>
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
          <span aria-hidden className="size-1.5 rounded-full bg-live" />
          <span translate="no">QIE</span> mainnet
        </span>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[11rem_minmax(0,1fr)] md:grid-rows-1">
        {/* Kinds */}
        <div
          role="tablist"
          aria-label="Kind of bill"
          aria-orientation="vertical"
          className="grid grid-cols-5 gap-1 border-b border-border p-2 md:flex md:flex-col md:border-b-0 md:border-r md:p-3"
        >
          {KINDS.map((k, i) => {
            const active = k.kind === kind;
            const Icon = k.icon;
            return (
              <button
                key={k.kind}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`pw-tab-${k.kind}`}
                aria-selected={active}
                aria-controls="pw-panel"
                tabIndex={active ? 0 : -1}
                onClick={() => pickKind(k.kind)}
                onKeyDown={(e) => onTabKey(e, i)}
                className={cn(
                  "flex min-h-11 flex-col items-center gap-1 rounded-2xl px-1 py-2 text-xs font-semibold transition-colors md:flex-row md:gap-2.5 md:px-3 md:text-sm",
                  active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="size-4 shrink-0" />
                {k.label}
              </button>
            );
          })}
        </div>

        <div
          id="pw-panel"
          role="tabpanel"
          aria-labelledby={`pw-tab-${kind}`}
          className="grid min-h-0 grid-cols-1 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
        >
          {/* Billers: every one Todoku pays, from the live catalogue */}
          <div className="relative min-h-0 border-b border-border md:border-b-0 md:border-r">
            <ul aria-label="Billers" className="max-h-60 overflow-y-auto overscroll-contain p-2 md:absolute md:inset-0 md:max-h-none md:p-3">
              {list.map((s) => {
                const active = s.id === service.id;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => setServiceId(s.id)}
                      className={cn(
                        "flex min-h-14 w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition-colors",
                        active ? "bg-muted" : "hover:bg-muted/60",
                      )}
                    >
                      <OperatorLogo name={s.name} logo={s.logo} className="size-9" />
                      <span className="min-w-0 flex-1">
                        <span translate="no" className="block truncate text-[15px] font-semibold">
                          {s.name}
                        </span>
                        <span className="block truncate text-[13px] text-muted-foreground">{detail(s)}</span>
                      </span>
                      <ChevronRight className={cn("size-4 shrink-0", active ? "text-foreground" : "text-muted-foreground/60")} />
                    </button>
                  </li>
                );
              })}
            </ul>
            {/* The list runs past the frame; it fades rather than stopping on a hard line. */}
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-16 bg-gradient-to-t from-card to-transparent md:block" />
          </div>

          {/* The open bill: priced in QIE at today's rate, and what happens to the money */}
          <div className="flex min-h-0 flex-col gap-5 p-4 sm:p-6">
            <div className="flex items-center gap-3">
              <OperatorLogo name={service.name} logo={service.logo} className="size-12" />
              <div className="min-w-0">
                <p className="truncate font-display text-xl font-semibold tracking-[-0.03em]">
                  <span translate="no">{service.name}</span> {what(service)}
                </p>
                <p className="text-[13px] text-muted-foreground">{detail(service)}</p>
              </div>
            </div>

            <div>
              <p className="lp-label mb-2">Bill amount</p>
              <div className="flex flex-wrap gap-2">
                {AMOUNTS[kind].map((a) => (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={a === amount}
                    onClick={() => setAmount(a)}
                    className={cn(
                      "amount h-12 rounded-full border px-4 text-[15px] font-semibold transition-colors",
                      a === amount ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted",
                    )}
                  >
                    {formatNaira(a)}
                  </button>
                ))}
              </div>
            </div>

            <dl className="divide-y divide-border rounded-2xl border border-border text-[15px]" aria-live="polite">
              <div className="flex items-baseline justify-between gap-4 px-4 py-3">
                <dt className="text-muted-foreground">You pay</dt>
                <dd className="amount text-right font-display text-2xl font-semibold tracking-[-0.03em]">
                  {price ? (
                    <>
                      {price} <span translate="no">QIE</span>
                    </>
                  ) : (
                    <span className="text-base font-semibold">QIE at today’s price</span>
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-4 px-4 py-3">
                <dt className="text-muted-foreground">Todoku fee</dt>
                <dd className="amount font-semibold">₦0</dd>
              </div>
              <div className="flex items-start justify-between gap-4 px-4 py-3">
                <dt className="flex items-center gap-1.5 text-muted-foreground">
                  <ShieldCheck className="size-4 text-success-ink" /> Until it arrives
                </dt>
                <dd className="text-right font-semibold">Held in the escrow on QIE</dd>
              </div>
              <div className="flex items-start justify-between gap-4 px-4 py-3">
                <dt className="flex items-center gap-1.5 text-muted-foreground">
                  <RotateCcw className="size-4 text-refund" /> If it fails
                </dt>
                <dd className="text-right font-semibold">Back to your wallet, no ticket</dd>
              </div>
            </dl>

            <Link
              href={`/app/pay/${kind}`}
              className="lp-btn lp-btn-primary mt-auto w-full sm:w-auto sm:self-start"
            >
              {price ? `Pay ${price} QIE` : `Pay ${formatNaira(amount)} in QIE`} <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
