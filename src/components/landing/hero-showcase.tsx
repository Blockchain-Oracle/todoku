"use client";

/* eslint-disable @next/next/no-img-element -- local logos */
import { ArrowLeftRight, Check, GraduationCap, Pause, Play, RotateCcw, ShieldCheck, Smartphone, Tv, Wifi, Zap } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { BRIDGE_URL } from "@/lib/bridge";
import { cn } from "@/lib/utils";

/**
 * The hero's centrepiece: what you can pay, said with things people know at a glance (a phone, a bolt, a TV, the
 * MTN, IKEDC and DStv logos), and under it a bill going through. The strip plays real bills that just finished on
 * the escrow (delivered or refunded, with their real times); with none yet it prices each kind at today's QIE rate
 * instead and says what will happen, never inventing an order. It plays two rounds, then rests; a tile or the play
 * button runs it again.
 */

export type ShowcaseKind = "airtime" | "data" | "electricity" | "tv" | "exam";
/** The bills, and Todoku's other product: a coin from another chain bridged into QIE. */
export type ShowcaseTile = ShowcaseKind | "bridge";

export interface ShowcaseItem {
  kind: ShowcaseTile;
  logo: string | null;
  /** "₦1,000 MTN airtime". */
  title: string;
  /** A real outcome, or null for a quote at today's price. */
  outcome: "delivered" | "refunded" | null;
  /** "in 4 s" for an outcome. */
  took: string;
  /** "12.4 QIE" at today's price, for a quote. */
  qie: string | null;
}

const CHAIN_LOGOS = ["https://assets.relay.link/icons/8453/light.png", "https://assets.relay.link/icons/792703809/light.png", "https://assets.relay.link/icons/currencies/ton.png"];

/** A transfer the bridge does every day, as the strip shows it: USDC on Base in, native QIE out. */
export const BRIDGE_ITEM: ShowcaseItem = {
  kind: "bridge",
  logo: "https://coin-images.coingecko.com/coins/images/6319/large/usdc.png",
  title: "25 USDC on Base → QIE",
  outcome: null,
  took: "",
  qie: null,
};

const logoSrc = (logo: string) => (logo.startsWith("http") ? logo : `/logos/${logo}`);

const TILES: { kind: ShowcaseTile; label: string; icon: typeof Zap; logos: string[] }[] = [
  { kind: "airtime", label: "Airtime", icon: Smartphone, logos: ["mtn.png", "airtel.png", "glo.png"] },
  { kind: "data", label: "Data", icon: Wifi, logos: ["airtel.png", "mtn.png", "9mobile.png"] },
  { kind: "electricity", label: "Power", icon: Zap, logos: ["disco/ikedc.png", "disco/ekedc.png", "disco/aedc.png"] },
  { kind: "tv", label: "TV", icon: Tv, logos: ["dstv.png", "gotv.png", "startimes.png"] },
  { kind: "exam", label: "Exam PINs", icon: GraduationCap, logos: ["waec.png", "jamb.png"] },
  { kind: "bridge", label: "Bridge", icon: ArrowLeftRight, logos: CHAIN_LOGOS },
];

/** Each bill takes about 3.4 s: paid, held, then its outcome. */
const STEP_MS = [700, 800, 1900];
const ROUNDS = 2;

export function HeroShowcase({ items }: { items: ShowcaseItem[] }) {
  const reduce = useReducedMotion();
  const [turn, setTurn] = useState(0);
  const [step, setStep] = useState(0);
  const [played, setPlayed] = useState(0);
  const [paused, setPaused] = useState(false);
  const running = !reduce && !paused && items.length > 0 && played < ROUNDS * items.length;

  useEffect(() => {
    if (!running) return;
    const id = setTimeout(() => {
      if (step < 2) setStep(step + 1);
      else {
        setPlayed((n) => n + 1);
        if (played + 1 < ROUNDS * items.length) {
          setTurn((t) => (t + 1) % items.length);
          setStep(0);
        }
      }
    }, STEP_MS[step]);
    return () => clearTimeout(id);
  }, [step, running, played, items.length]);

  const item = items[turn] ?? null;
  const shown = running ? step : 2;
  const done = played >= ROUNDS * items.length;

  const show = (kind: ShowcaseTile) => {
    const i = items.findIndex((x) => x.kind === kind);
    if (i < 0) return;
    setTurn(i);
    setStep(0);
    setPlayed(0);
    setPaused(false);
  };

  return (
    <div data-ui className="flex w-full flex-col gap-3 text-left">
      {/* What you can pay */}
      <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-6 sm:gap-2.5">
        {TILES.map((tile) => {
          const active = item?.kind === tile.kind;
          const Icon = tile.icon;
          return (
            <li key={tile.kind}>
              <Link
                href={tile.kind === "bridge" ? `${BRIDGE_URL}/app` : `/app/pay/${tile.kind}`}
                onMouseEnter={() => show(tile.kind)}
                onFocus={() => show(tile.kind)}
                className={cn(
                  "group relative flex h-full min-h-11 flex-col items-center gap-2 rounded-2xl px-1 py-3 text-center transition-[background-color,translate] duration-200 hover:-translate-y-0.5 sm:items-start sm:px-3.5 sm:text-left lg:flex-row lg:items-center lg:gap-3 lg:px-4",
                  !active && "hover:bg-white/[0.06]",
                )}
              >
                {active ? (
                  <motion.span
                    layoutId="bill-tile"
                    className="absolute inset-0 rounded-2xl bg-[#f6efe6] shadow-[0_18px_40px_-18px_rgb(255_106_51/0.55)]"
                    transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  />
                ) : (
                  <span className="absolute inset-0 rounded-2xl ring-1 ring-inset ring-[#ffb38a]/15" />
                )}
                <span
                  className={cn(
                    "relative grid size-9 place-items-center rounded-full sm:size-10",
                    active ? "bg-[#ff5a1f] text-white" : "bg-white/[0.08] text-[#ffb38a]",
                  )}
                >
                  <Icon className="size-[18px] sm:size-5" />
                </span>
                {/* The hero's link reset sets colour on <a>, so the label carries its own. */}
                <span className={cn("relative text-xs font-semibold leading-tight sm:text-sm lg:text-[15px]", active ? "text-[#161617]" : "text-[#f6efe6]")}>
                  {tile.label}
                </span>
                <span className="relative hidden -space-x-1.5 sm:flex lg:ml-auto">
                  {tile.logos.map((logo) => (
                    <img
                      key={logo}
                      src={logoSrc(logo)}
                      alt=""
                      width={20}
                      height={20}
                      decoding="async"
                      className={cn("size-5 rounded-full bg-white object-contain ring-2", active ? "ring-[#f6efe6]" : "ring-[#221e1b]")}
                    />
                  ))}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      {/* That bill, going through */}
      {item ? (
        <div className="relative flex items-center gap-2 overflow-hidden rounded-2xl bg-[#1d1a17]/90 py-3 pl-3.5 pr-2 ring-1 ring-inset ring-[#ffb38a]/15 sm:pl-4">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${turn}-${item.title}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25 }}
              className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:gap-4"
            >
              <div className="flex min-w-0 items-center gap-3 sm:w-[15rem]">
                {item.logo ? (
                  <img src={logoSrc(item.logo)} alt="" width={40} height={40} className="size-10 shrink-0 rounded-full bg-white object-contain" />
                ) : null}
                <div className="min-w-0">
                  <p className="amount truncate text-[15px] font-semibold text-[#f6efe6]">{item.title}</p>
                  <p className="truncate text-[13px] text-[#d9cfc5]">
                    {item.kind === "bridge" ? "Todoku Bridge · ten chains, both ways" : item.outcome ? "Just finished on QIE" : "Priced at today’s rate"}
                  </p>
                </div>
              </div>

              {item.kind === "bridge" ? (
                <ol aria-label="Where the coins are" className="flex flex-1 flex-wrap items-center gap-x-1.5 gap-y-2 text-[13px] font-semibold sm:flex-nowrap">
                  <Stage on={shown >= 0} done={shown > 0} label="Sent on Base" />
                  <Rail on={shown > 0} />
                  <Stage on={shown >= 1} done={shown > 1} label="Released by QIE Bridge" icon={<ArrowLeftRight className="size-3" />} />
                  <Rail on={shown > 1} />
                  <li className="shrink-0">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-1 text-[13px] font-semibold transition-[opacity,background-color,color] duration-300",
                        shown >= 2 ? "bg-[#dbe9d4] text-[#1e6b45]" : "bg-white/10 text-[#d9cfc5] opacity-70",
                      )}
                    >
                      <Check className="size-3" /> QIE in your wallet
                    </span>
                  </li>
                </ol>
              ) : (
                <ol aria-label="Where the money is" className="flex flex-1 flex-wrap items-center gap-x-1.5 gap-y-2 text-[13px] font-semibold sm:flex-nowrap">
                  <Stage on={shown >= 0} done={shown > 0} label={item.qie ? `Pay ${item.qie}` : "Paid in QIE"} />
                  <Rail on={shown > 0} />
                  <Stage on={shown >= 1} done={shown > 1} label="Held on QIE" icon={<ShieldCheck className="size-3" />} />
                  <Rail on={shown > 1} tone={item.outcome === "refunded" ? "refund" : "ok"} />
                  <Outcome on={shown >= 2} item={item} />
                </ol>
              )}
            </motion.div>
          </AnimatePresence>
          {!reduce && items.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                if (done) {
                  setPlayed(0);
                  setStep(0);
                  setPaused(false);
                } else setPaused((p) => !p);
              }}
              aria-label={running ? "Pause" : "Play again"}
              className="grid size-11 shrink-0 place-items-center self-start rounded-full text-[#d9cfc5] transition-colors hover:bg-white/10 hover:text-white sm:self-center"
            >
              {running ? <Pause className="size-4" /> : <Play className="size-4" />}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Stage({ on, done, label, icon }: { on: boolean; done: boolean; label: string; icon?: React.ReactNode }) {
  return (
    <li className={cn("flex shrink-0 items-center gap-1.5 transition-colors duration-300", on ? "text-[#f6efe6]" : "text-[#a39b93]")}>
      <span className={cn("grid size-4 place-items-center rounded-full transition-colors", done ? "bg-[#f6efe6] text-[#161617]" : on ? "bg-[#ff5a1f] text-white" : "bg-white/10")}>
        {done ? <Check className="size-2.5" /> : on ? icon ?? null : null}
      </span>
      <span className="amount">{label}</span>
    </li>
  );
}

function Rail({ on, tone = "ok" }: { on: boolean; tone?: "ok" | "refund" }) {
  return (
    <li aria-hidden className="relative hidden h-px min-w-3 flex-1 overflow-hidden bg-white/12 sm:block">
      <span
        className={cn(
          "absolute inset-0 origin-left transition-transform duration-500 ease-out",
          tone === "refund" ? "bg-[#8fb0e6]" : "bg-[#ff8a57]",
          on ? "scale-x-100" : "scale-x-0",
        )}
      />
    </li>
  );
}

function Outcome({ on, item }: { on: boolean; item: ShowcaseItem }) {
  const refunded = item.outcome === "refunded";
  const label = item.outcome
    ? `${refunded ? "Refunded" : "Delivered"}${item.took ? ` ${item.took}` : ""}`
    : "Delivered, or back to you";
  return (
    <li className="shrink-0">
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full px-2 py-1 text-[13px] font-semibold transition-[opacity,background-color,color] duration-300",
          on ? (refunded ? "bg-[#dce5f2] text-[#2f5da8]" : "bg-[#dbe9d4] text-[#1e6b45]") : "bg-white/10 text-[#d9cfc5] opacity-70",
        )}
      >
        {refunded ? <RotateCcw className="size-3" /> : <Check className="size-3" />}
        {on ? label : refunded ? "Refunded" : "Delivered"}
      </span>
    </li>
  );
}
