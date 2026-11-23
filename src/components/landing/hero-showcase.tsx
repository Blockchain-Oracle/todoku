"use client";

/* eslint-disable @next/next/no-img-element -- local logos */
import { Check, GraduationCap, Loader2, RotateCcw, ShieldCheck, Smartphone, Tv, Wifi, Zap } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

/**
 * The hero's centrepiece: what you can pay, said with things people know at a glance (a phone, a bolt, a TV, the
 * MTN, IKEDC and DStv logos), and under it one of those bills being paid, step by step. The tiles take turns; for
 * each, the strip plays its purchase: paid in QIE, held on QIE, then delivered (or, once round, refunded). The
 * example bills are illustrations; the QIE amounts use today's real price and the times are the scorecard's medians.
 */

export interface ShowcaseFacts {
  nairaPerQie: number | null;
  deliverSeconds: number | null;
  refundSeconds: number | null;
}

type Kind = "airtime" | "data" | "electricity" | "tv" | "exam";

const TILES: { kind: Kind; label: string; icon: typeof Zap; logos: string[] }[] = [
  { kind: "airtime", label: "Airtime", icon: Smartphone, logos: ["mtn.png", "airtel.png", "glo.png"] },
  { kind: "data", label: "Data", icon: Wifi, logos: ["airtel.png", "mtn.png", "9mobile.png"] },
  { kind: "electricity", label: "Electricity", icon: Zap, logos: ["disco/ikedc.png", "disco/ekedc.png", "disco/aedc.png"] },
  { kind: "tv", label: "TV", icon: Tv, logos: ["dstv.png", "gotv.png", "startimes.png"] },
  { kind: "exam", label: "Exam PINs", icon: GraduationCap, logos: ["waec.png", "jamb.png"] },
];

/** The bill each tile plays (examples). */
const BILLS: Partial<Record<Kind, { logo: string; what: string; to: string; naira: number; refund?: boolean }>> = {
  airtime: { logo: "mtn.png", what: "MTN airtime", to: "0803 ••• 4567", naira: 1_000 },
  electricity: { logo: "disco/ikedc.png", what: "Ikeja Electric token", to: "Meter •••• 2231", naira: 5_000 },
  data: { logo: "airtel.png", what: "Airtel data", to: "0802 ••• 9014", naira: 1_500, refund: true },
  tv: { logo: "dstv.png", what: "DStv subscription", to: "Card •••• 7730", naira: 10_000 },
};

const ORDER: Kind[] = ["airtime", "electricity", "data", "tv"];
const STEP_MS = [1300, 1500, 2600];

function naira(n: number) {
  return `₦${n.toLocaleString("en-NG")}`;
}

function took(s: number | null) {
  if (s === null) return "";
  return s < 90 ? ` in ${Math.round(s)} s` : ` in ${Math.round(s / 60)} min`;
}

export function HeroShowcase({ facts }: { facts: ShowcaseFacts }) {
  const reduce = useReducedMotion();
  const [turn, setTurn] = useState(0);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const id = setTimeout(() => {
      if (step < 2) setStep(step + 1);
      else {
        setTurn((t) => (t + 1) % ORDER.length);
        setStep(0);
      }
    }, STEP_MS[step]);
    return () => clearTimeout(id);
  }, [step, reduce]);

  const kind = ORDER[turn];
  const bill = BILLS[kind]!;
  const shown = reduce ? 2 : step;
  const qie = facts.nairaPerQie ? bill.naira / facts.nairaPerQie : null;

  return (
    <div className="flex w-full flex-col gap-3 text-left">
      {/* What you can pay */}
      <ul className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
        {TILES.map((tile) => {
          const active = tile.kind === kind;
          const Icon = tile.icon;
          return (
            <li key={tile.kind}>
              <Link
                href={`/app/pay/${tile.kind}`}
                onMouseEnter={() => {
                  const i = ORDER.indexOf(tile.kind);
                  if (i >= 0) {
                    setTurn(i);
                    setStep(0);
                  }
                }}
                className={cn(
                  "group relative flex h-full flex-col items-center gap-2 rounded-2xl px-1 py-3 text-center transition-colors sm:items-start sm:px-3.5 sm:text-left",
                  !active && "hover:bg-white/[0.06]",
                )}
              >
                {active ? (
                  <motion.span
                    layoutId="bill-tile"
                    className="absolute inset-0 rounded-2xl bg-[#f6efe6] shadow-[0_18px_40px_-18px_rgb(255_106_51/0.55)]"
                    transition={{ type: "spring", bounce: 0.18, duration: 0.5 }}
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
                <span className={cn("relative text-[11px] font-semibold leading-tight sm:text-sm", active ? "text-[#161617]" : "text-[#f6efe6]")}>
                  {tile.label}
                </span>
                <span className="relative hidden -space-x-1.5 sm:flex">
                  {tile.logos.map((logo) => (
                    <img
                      key={logo}
                      src={`/logos/${logo}`}
                      alt=""
                      className={cn("size-5 rounded-full bg-white object-contain ring-2", active ? "ring-[#f6efe6]" : "ring-[#221e1b]")}
                    />
                  ))}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      {/* That bill, being paid */}
      <div className="relative overflow-hidden rounded-2xl bg-[#1d1a17]/90 px-3.5 py-3 ring-1 ring-inset ring-[#ffb38a]/15 backdrop-blur-md sm:px-4">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={kind}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25 }}
            className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4"
          >
            <div className="flex min-w-0 items-center gap-3 sm:w-[15.5rem]">
              <img src={`/logos/${bill.logo}`} alt="" className="size-10 shrink-0 rounded-full bg-white object-contain" />
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-[#f6efe6]">
                  {naira(bill.naira)} {bill.what}
                </p>
                <p className="truncate font-mono text-[11px] text-[#f6efe6]/55">{bill.to}</p>
              </div>
            </div>

            <ol className="flex flex-1 flex-wrap items-center gap-x-1.5 gap-y-2 font-mono text-[10.5px] uppercase tracking-[0.06em] sm:flex-nowrap sm:text-[11px]">
              <Stage on={shown >= 0} done={shown > 0} label={qie !== null ? `Paid ${qie.toFixed(qie < 10 ? 2 : 1)} QIE` : "Paid in QIE"} />
              <Rail on={shown > 0} />
              <Stage on={shown >= 1} done={shown > 1} label="Held on QIE" icon={<ShieldCheck className="size-3" />} />
              <Rail on={shown > 1} tone={bill.refund ? "refund" : "ok"} />
              <Outcome on={shown >= 2} refund={bill.refund} label={bill.refund ? `Refunded${took(facts.refundSeconds)}` : `Delivered${took(facts.deliverSeconds)}`} />
            </ol>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function Stage({ on, done, label, icon }: { on: boolean; done: boolean; label: string; icon?: React.ReactNode }) {
  return (
    <li className={cn("flex shrink-0 items-center gap-1.5 transition-colors duration-300", on ? "text-[#f6efe6]" : "text-[#f6efe6]/35")}>
      <span className={cn("grid size-4 place-items-center rounded-full transition-colors", done ? "bg-[#f6efe6] text-[#161617]" : on ? "bg-[#ff5a1f] text-white" : "bg-white/10")}>
        {done ? <Check className="size-2.5" /> : on ? (icon ?? <Loader2 className="size-2.5 animate-spin" />) : null}
      </span>
      {label}
    </li>
  );
}

function Rail({ on, tone = "ok" }: { on: boolean; tone?: "ok" | "refund" }) {
  return (
    <li aria-hidden className="relative hidden h-px min-w-3 flex-1 bg-white/12 sm:block">
      <motion.span
        className={cn("absolute inset-y-0 left-0", tone === "refund" ? "bg-[#8fb0e6]" : "bg-[#ff8a57]")}
        initial={false}
        animate={{ width: on ? "100%" : "0%" }}
        transition={{ duration: 0.6, ease: "easeOut" }}
      />
    </li>
  );
}

function Outcome({ on, refund, label }: { on: boolean; refund?: boolean; label: string }) {
  return (
    <li className="shrink-0">
      <motion.span
        initial={false}
        animate={on ? { opacity: 1, scale: 1 } : { opacity: 0.35, scale: 0.96 }}
        transition={{ type: "spring", bounce: 0.4, duration: 0.5 }}
        className={cn(
          "inline-flex items-center gap-1 rounded-full px-2 py-1 font-sans text-[11px] font-semibold normal-case tracking-normal sm:text-xs",
          on ? (refund ? "bg-[#dce5f2] text-[#2f5da8]" : "bg-[#dbe9d4] text-[#1e7a4e]") : "bg-white/10 text-[#f6efe6]/50",
        )}
      >
        {refund ? <RotateCcw className="size-3" /> : <Check className="size-3" />}
        {on ? label : refund ? "Refunded" : "Delivered"}
      </motion.span>
    </li>
  );
}
