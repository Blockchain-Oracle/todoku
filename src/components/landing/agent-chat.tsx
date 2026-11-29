"use client";

/* eslint-disable @next/next/no-img-element -- local logos */
import { ArrowUp, Check, Pencil, Wrench, X } from "lucide-react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { OperatorLogo } from "@/components/app/pay/operator-logo";
import { QRCode } from "@/components/ui/qr-code";
import { cn } from "@/lib/utils";

import type { AiClient } from "./ai-clients";

/**
 * One request played through an AI app. In a chat app (Claude, ChatGPT) the AI calls Todoku's `quote` tool and the
 * same card the MCP server draws pops into the conversation, then moves from waiting to paid to delivered. In a
 * terminal app (Claude Code, Codex) the same tools answer as text with the pay link. Message reveal and the typing dots
 * follow the 21st.dev "Chat Messages" component, restyled to the site's tokens; the card mirrors src/mcp/cards/bill/card.html.
 * Plays once in view and calls onDone when a run ends; reduced-motion visitors see the finished conversation.
 */

export type Step = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
type CardState = "waiting" | "paid" | "delivered";

const TIMELINE: [Step, number][] = [
  [1, 500],
  [2, 1300],
  [3, 2700],
  [4, 3500],
  [5, 7000],
  [6, 8800],
  [7, 9700],
];
export const RUN_MS = 13_500;

const ease = [0.22, 1, 0.36, 1] as const;

function Bubble({ from, children }: { from: "user" | "ai"; children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, x: from === "user" ? 16 : -16 }}
      animate={{ opacity: 1, y: 0, x: 0 }}
      transition={{ duration: 0.35, ease }}
      className={cn("flex w-full", from === "user" ? "justify-end" : "justify-start")}
    >
      <p
        className={cn(
          "max-w-[85%] rounded-2xl px-4 py-2.5 text-[15px] leading-snug",
          from === "user" ? "rounded-tr-md bg-primary text-primary-foreground" : "rounded-tl-md bg-muted text-foreground",
        )}
      >
        {children}
      </p>
    </motion.div>
  );
}

function Typing() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ duration: 0.2 }}
      className="inline-flex w-fit items-center gap-1 rounded-2xl rounded-tl-md bg-muted px-4 py-3"
      aria-hidden
    >
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-1.5 rounded-full bg-muted-foreground"
          animate={{ opacity: [0.35, 1, 0.35], y: [0, -3, 0] }}
          transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.15, ease: "easeInOut" }}
        />
      ))}
    </motion.div>
  );
}

/** The Todoku card as the MCP server draws it: biller, amount, note, three-step progress, status and the pay box. */
function BillCard({ state }: { state: CardState }) {
  const bars =
    state === "waiting"
      ? ["w-[8%] bg-live", "w-0", "w-0"]
      : state === "paid"
        ? ["w-full bg-success-ink", "w-full bg-success-ink", "w-1/3 bg-live"]
        : ["w-full bg-success-ink", "w-full bg-success-ink", "w-full bg-success-ink"];
  const ring =
    state === "delivered"
      ? "0 0 0 6px rgb(30 122 78 / 0.18), 0 24px 50px -28px rgb(0 0 0 / 0.45)"
      : "0 0 0 6px rgb(255 90 31 / 0.14), 0 24px 50px -28px rgb(0 0 0 / 0.45)";
  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1, boxShadow: ring }}
      transition={{ duration: 0.5, ease, boxShadow: { duration: 0.6 } }}
      className="w-full rounded-[22px] border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex items-center gap-3">
        <OperatorLogo name="MTN" logo="mtn.png" className="size-10" />
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[16px] font-semibold">
            MTN <span className="rounded-full bg-muted px-2 py-0.5 text-[12px] font-semibold">Airtime</span>
          </p>
          <p className="text-[13px] text-muted-foreground">Phone •••• 4567</p>
        </div>
        <img src="/brand/todoku-192.png" alt="" width={28} height={28} className="ml-auto size-7 rounded-[8px]" />
      </div>
      <p className="amount mt-3 font-display text-3xl font-semibold tracking-[-0.04em]">₦500</p>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {["Pay", "Paid", "Delivered"].map((label, i) => (
          <div key={label}>
            <div className="h-1 overflow-hidden rounded-full bg-border">
              <div className={cn("h-full rounded-full transition-[width] duration-700", bars[i])} />
            </div>
            <p className={cn("mt-1 text-[12px]", i === 0 ? "font-semibold" : "text-muted-foreground")}>{label}</p>
          </div>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {state === "waiting" ? (
          <motion.div key="waiting" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[13px] font-semibold text-live">
                <span className="size-1.5 animate-pulse rounded-full bg-live" /> Waiting for payment
              </span>
              <span className="ml-auto hidden gap-1.5 sm:flex">
                <span className="flex h-8 items-center gap-1 rounded-full border border-border px-3 text-[13px] font-semibold">
                  <Pencil className="size-3.5" /> Edit
                </span>
                <span className="flex h-8 items-center gap-1 rounded-full border border-border px-3 text-[13px] font-semibold">
                  <X className="size-3.5" /> Cancel
                </span>
              </span>
            </div>
            <div className="flex items-center gap-3 rounded-2xl bg-muted p-3">
              <span className="shrink-0 rounded-xl bg-white p-1.5">
                <QRCode value="https://todokupay.xyz/docs/guide/ai-apps" size={60} aria-label="QR code for the Todoku pay link" />
              </span>
              <div className="min-w-0 space-y-2">
                <p className="hidden text-[13px] leading-snug text-body sm:block">Scan with your phone, or open it here. You pay with QIE in your own wallet.</p>
                <span className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground">
                  Open to pay
                </span>
              </div>
            </div>
          </motion.div>
        ) : state === "paid" ? (
          <motion.div key="paid" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-3 flex items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[13px] font-semibold">
              <span className="size-1.5 animate-pulse rounded-full bg-live" /> Paid, held on QIE
            </span>
            <span className="text-[13px] text-muted-foreground">Buying from MTN…</span>
          </motion.div>
        ) : (
          <motion.div key="delivered" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-3 flex flex-wrap items-center gap-2">
            <span className="grid size-6 place-items-center rounded-full bg-success-ink text-white">
              <Check className="size-3.5" />
            </span>
            <span className="rounded-full bg-mint px-2.5 py-1 text-[13px] font-semibold text-success-ink">Delivered</span>
            <span className="text-[13px] text-muted-foreground">Released on QIE</span>
            <span className="ml-auto inline-flex h-9 items-center rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground">
              View receipt
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function ChatView({ client, shown }: { client: AiClient; shown: Step }) {
  const card: CardState | null = shown >= 6 ? "delivered" : shown >= 5 ? "paid" : shown >= 4 ? "waiting" : null;
  return (
    <>
      <div className="flex flex-1 flex-col justify-end gap-3 overflow-hidden p-4 sm:p-5" aria-live="polite">
        {shown >= 1 ? <Bubble from="user">Top up my mum’s MTN 0803 123 4567 with ₦500</Bubble> : null}
        <AnimatePresence>{shown === 2 ? <Typing key="typing" /> : null}</AnimatePresence>
        {shown >= 3 ? (
          <div className="flex items-start gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full border border-border bg-white">
              <img src={client.logo} alt={client.name} width={16} height={16} className="size-4" />
            </span>
            <div className="min-w-0 flex-1 space-y-2.5">
              <motion.p
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3, ease }}
                className="flex w-fit items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[12px] text-muted-foreground"
              >
                <Wrench className="size-3" /> Used Todoku · quote
              </motion.p>
              {card ? <BillCard state={card} /> : <Bubble from="ai">Here’s the bill. Pay it in your wallet.</Bubble>}
              {shown >= 7 ? <Bubble from="ai">Done: ₦500 of MTN airtime is on Mum’s line.</Bubble> : null}
            </div>
          </div>
        ) : null}
      </div>
      <div className="border-t border-border p-3">
        <p className="flex h-10 items-center justify-between rounded-full bg-muted pl-4 pr-1 text-[14px] text-muted-foreground">
          Ask {client.name} for any Nigerian bill
          <span className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground" aria-hidden>
            <ArrowUp className="size-4" />
          </span>
        </p>
      </div>
    </>
  );
}

function Line({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className={className}>
      {children}
    </motion.p>
  );
}

/** A terminal app answers with text: the tool call, the pay link, and the order's progress as it moves. */
function TerminalView({ client, shown }: { client: AiClient; shown: Step }) {
  return (
    <div
      className="flex flex-1 flex-col justify-start gap-2 overflow-hidden bg-[#141210] p-5 font-mono text-[13px] leading-relaxed text-[#e9e2d8] sm:text-[14px]"
      aria-live="polite"
    >
      {shown >= 1 ? (
        <Line className="text-white">
          <span className="text-live">›</span> top up my mum’s MTN 0803 123 4567 with ₦500
        </Line>
      ) : null}
      {shown === 2 ? <Line className="text-[#9c9289]">✻ {client.name} is thinking…</Line> : null}
      {shown >= 3 ? (
        <Line>
          <span className="text-[#7fd1a3]">●</span> todoku · quote <span className="text-[#9c9289]">(MTN airtime, ₦500)</span>
        </Line>
      ) : null}
      {shown >= 3 ? (
        <Line className="pl-4 text-[#cfc6bb]">
          Pay link: <span className="text-white underline decoration-live underline-offset-4">todokupay.xyz/p/7Kq2…</span>
        </Line>
      ) : null}
      {shown >= 4 ? <Line className="pl-4 text-live">◌ waiting for payment</Line> : null}
      {shown >= 5 ? <Line className="pl-4 text-[#cfc6bb]">✓ paid, held on QIE</Line> : null}
      {shown >= 6 ? <Line className="pl-4 text-[#7fd1a3]">✓ delivered, released on QIE</Line> : null}
      {shown >= 7 ? <Line className="mt-2 text-white">Done: ₦500 of MTN airtime is on Mum’s line.</Line> : null}
      <p className="mt-2 flex items-center gap-2 text-[#9c9289]" aria-hidden>
        <span className="text-live">›</span>
        <span className="inline-block h-4 w-2 animate-pulse bg-[#9c9289]" />
      </p>
    </div>
  );
}

export function AgentChat({ client, onDone }: { client: AiClient; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.35 });
  const reduce = useReducedMotion();
  const [step, setStep] = useState<Step>(0);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (reduce || !inView) return;
    // Every change happens in a timer, so a run always starts from an empty chat.
    const timers = [[0, 0] as [Step, number], ...TIMELINE].map(([s, at]) => setTimeout(() => setStep(s), at));
    const end = setTimeout(() => done.current(), RUN_MS);
    return () => {
      timers.forEach(clearTimeout);
      clearTimeout(end);
    };
  }, [inView, reduce]);

  // Reduced motion sees the finished conversation; out of view, the chat waits empty for the next run.
  const shown: Step = reduce ? 7 : inView ? step : 0;

  return (
    <div
      ref={ref}
      data-ui
      className="flex h-[36rem] flex-col overflow-hidden rounded-[28px] border border-white/10 bg-card text-foreground shadow-[0_40px_80px_-40px_rgb(0_0_0/0.7)] sm:h-[34rem] lg:h-[37rem]"
    >
      <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
        <span className="grid size-8 place-items-center rounded-xl border border-border bg-white">
          <img src={client.logo} alt="" width={18} height={18} className="size-[18px]" />
        </span>
        <p className="text-[15px] font-semibold">{client.name}</p>
        <span className="ml-auto flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[12px] font-semibold">
          <img src="/brand/todoku-192.png" alt="" width={14} height={14} className="size-3.5 rounded-[4px]" /> Todoku
          <span className="size-1.5 rounded-full bg-success-ink" />
        </span>
      </div>
      {client.kind === "chat" ? <ChatView client={client} shown={shown} /> : <TerminalView client={client} shown={shown} />}
    </div>
  );
}
