"use client";

/* eslint-disable @next/next/no-img-element -- local logos */
import { ShieldCheck } from "lucide-react";
import { type ReactNode, useRef } from "react";

import { AnimatedBeam } from "@/components/ui/animated-beam";
import { cn } from "@/lib/utils";

/**
 * The money's path, drawn (Magic UI's Animated Beam, 21st.dev dillionverma/animated-beam): QIE leaves the wallet,
 * QIEDEX swaps it into exact QUSDC inside the escrow on QIE, the escrow pays for the bill, and the delivery beam
 * reaches the phone or meter. A blue beam runs back to the wallet: the refund path the escrow takes on its own.
 */

function Node({
  label,
  sub,
  className,
  children,
  nodeRef,
}: {
  label: string;
  sub: string;
  className?: string;
  children: ReactNode;
  nodeRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className="z-10 flex w-[5rem] flex-col items-center gap-2 text-center sm:w-36">
      <div
        ref={nodeRef}
        className={cn(
          "grid size-16 place-items-center rounded-full border border-border bg-card shadow-[0_10px_30px_-12px_rgb(22_22_23/0.35)] sm:size-24",
          className,
        )}
      >
        {children}
      </div>
      <div className="space-y-0.5">
        <p className="text-[13px] font-semibold leading-tight sm:text-base">{label}</p>
        <p className="hidden font-mono text-[10.5px] leading-tight text-muted-foreground sm:block">{sub}</p>
      </div>
    </div>
  );
}

function PathLabel({ children, className, tone }: { children: ReactNode; className?: string; tone?: "ok" | "refund" }) {
  return (
    <span
      className={cn(
        "absolute z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-full border sm:inline-flex px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.06em] sm:text-[11px]",
        tone === "ok"
          ? "border-success-ink/20 bg-success text-success-ink"
          : tone === "refund"
            ? "border-refund/20 bg-refund-surface text-refund"
            : "border-live/25 bg-card text-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function EscrowFlow() {
  const container = useRef<HTMLDivElement>(null);
  const wallet = useRef<HTMLDivElement>(null);
  const qiedex = useRef<HTMLDivElement>(null);
  const escrow = useRef<HTMLDivElement>(null);
  const biller = useRef<HTMLDivElement>(null);

  return (
    <div
      ref={container}
      className="relative mx-auto flex w-full max-w-4xl items-start justify-between px-1 pb-32 pt-10 sm:px-6 sm:pb-40"
      role="img"
      aria-label="QIE goes from your wallet into the Todoku escrow on QIE, swapped to QUSDC on QIEDEX. The escrow pays for the bill and the airtime, token or subscription reaches the phone, meter or card. If the bill fails, the money goes back to your wallet."
    >
      <Node nodeRef={wallet} label="Your wallet" sub="QIE Wallet or any EVM">
        <img src="/logos/qie-wallet.png" alt="" className="size-10 object-contain sm:size-14" />
      </Node>
      <Node nodeRef={escrow} label="Escrow on QIE" sub="holds every naira" className="border-transparent bg-primary text-primary-foreground">
        <ShieldCheck className="size-7 sm:size-9" />
      </Node>
      <Node nodeRef={biller} label="Phone, meter, card" sub="MTN · IKEDC · DStv …">
        <span className="flex -space-x-2">
          <img src="/logos/mtn.png" alt="" className="size-6 rounded-full ring-2 ring-card sm:size-8" />
          <img src="/logos/disco/ikedc.png" alt="" className="size-6 rounded-full ring-2 ring-card sm:size-8" />
          <img src="/logos/dstv.png" alt="" className="size-6 rounded-full ring-2 ring-card sm:size-8" />
        </span>
      </Node>
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2">
        <Node nodeRef={qiedex} label="QIEDEX" sub="QIE → exact QUSDC">
          <img src="/logos/qiedex.png" alt="" className="size-8 rounded-full sm:size-12" />
        </Node>
      </div>

      {/* Positive curvature bends a beam up (control point above the line): pay and deliver arc over the top,
          the refund runs back underneath. */}
      <PathLabel className="left-[30%] top-0">Pay in QIE</PathLabel>
      <PathLabel className="left-[70%] top-0" tone="ok">Deliver</PathLabel>
      <PathLabel className="left-[30%] top-[7.5rem]" tone="refund">Refund, on its own</PathLabel>

      <AnimatedBeam containerRef={container} fromRef={wallet} toRef={escrow} curvature={44} duration={3.2} pathColor="currentColor" pathWidth={3} pathOpacity={0.16} gradientStartColor="#ff5a1f" gradientStopColor="#ffb08a" />
      <AnimatedBeam containerRef={container} fromRef={escrow} toRef={biller} curvature={44} duration={3.2} delay={1.2} pathColor="currentColor" pathWidth={3} pathOpacity={0.16} gradientStartColor="#1e7a4e" gradientStopColor="#5bc18a" />
      <AnimatedBeam containerRef={container} fromRef={escrow} toRef={qiedex} duration={2.4} delay={0.6} pathColor="currentColor" pathWidth={2} pathOpacity={0.14} gradientStartColor="#8a8784" gradientStopColor="#ff5a1f" />
      <AnimatedBeam containerRef={container} fromRef={wallet} toRef={escrow} curvature={-48} reverse duration={4} delay={2.2} pathColor="currentColor" pathWidth={3} pathOpacity={0.16} gradientStartColor="#2f5da8" gradientStopColor="#8fb0e6" />
    </div>
  );
}
