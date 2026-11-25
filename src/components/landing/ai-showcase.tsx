"use client";

/* eslint-disable @next/next/no-img-element -- local logos */
import { ArrowRight, Check, Copy, Wallet } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useState } from "react";

import { cn } from "@/lib/utils";

import { AgentChat } from "./agent-chat";
import { AI_CLIENTS, type AiClient } from "./ai-clients";

/**
 * The AI apps stage: pick an app, watch it run a real request through Todoku, and see exactly how to add Todoku to it.
 * The chat moves to the next app after each run until someone picks one. The setup is the app's own step: the connector
 * form a chat app shows, or the one command a terminal app takes, with copy. (The copy control follows the 21st.dev
 * "Snippet" component: a prompt, the text, and a copy icon that turns into a check.)
 */

function CopyText({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }}
      aria-label={label}
      className="grid size-8 shrink-0 place-items-center rounded-lg transition-colors hover:bg-white/10"
    >
      {copied ? <Check className="size-4 text-[#7fd1a3]" /> : <Copy className="size-4" />}
    </button>
  );
}

function Picker({ selected, onPick }: { selected: number; onPick: (i: number) => void }) {
  return (
    <div role="tablist" aria-label="AI app" className="grid grid-cols-4 gap-2 sm:gap-3">
      {AI_CLIENTS.map((c, i) => (
        <button
          key={c.id}
          type="button"
          role="tab"
          aria-selected={i === selected}
          onClick={() => onPick(i)}
          className={cn(
            "group flex flex-col items-center gap-2 rounded-2xl border px-1 py-3 transition-colors sm:py-4",
            i === selected ? "border-live bg-white/[0.08]" : "border-white/10 hover:border-white/25",
          )}
        >
          <span
            className={cn(
              "grid size-11 place-items-center rounded-[14px] bg-white transition-transform sm:size-12",
              i === selected ? "scale-105" : "opacity-80 group-hover:opacity-100",
            )}
          >
            <img src={c.logo} alt="" width={24} height={24} className="size-6" />
          </span>
          <span className={cn("text-center text-[12px] font-semibold leading-tight sm:text-[13px]", i === selected ? "text-white" : "text-[#b9aea4]")}>
            {c.name}
          </span>
        </button>
      ))}
    </div>
  );
}

function Setup({ client, url }: { client: AiClient; url: string }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={client.id}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.25 }}
        className="rounded-[24px] border border-white/10 bg-white/[0.04] p-4 sm:p-5"
      >
        <p className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.08em] text-[#b9aea4]">
          Add Todoku to {client.name}
        </p>
        {client.kind === "chat" ? (
          <div className="mt-3 rounded-2xl bg-card p-4 text-foreground">
            <p className="text-[15px] font-semibold">{client.dialog}</p>
            <div className="mt-3 space-y-2.5 text-[13px]">
              <div>
                <p className="text-muted-foreground">Name</p>
                <p className="mt-1 rounded-lg border border-border px-3 py-2 font-semibold">Todoku</p>
              </div>
              <div>
                <p className="text-muted-foreground">Server URL</p>
                <p className="mt-1 flex items-center gap-2 rounded-lg border border-border py-1 pl-3 pr-1">
                  <span translate="no" className="min-w-0 flex-1 truncate font-mono">
                    {url}
                  </span>
                  <span className="text-foreground [&_button:hover]:bg-muted">
                    <CopyText text={url} label="Copy Todoku's MCP address" />
                  </span>
                </p>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="text-[12px] text-muted-foreground">{client.where}</p>
              <span className="flex h-9 items-center rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground">Add</span>
            </div>
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            <p className="flex items-start gap-2 rounded-2xl bg-[#141210] py-2.5 pl-4 pr-2 font-mono text-[12.5px] leading-relaxed text-[#e9e2d8] sm:text-[13px]">
              <span className="text-live">$</span>
              <span translate="no" className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {client.command.replace("{url}", url)}
              </span>
              <CopyText text={client.command.replace("{url}", url)} label={`Copy the ${client.name} command`} />
            </p>
            <p className="pl-1 text-[13px] text-[#b9aea4]">{client.after}</p>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

export function AiShowcase({ url }: { url: string }) {
  const [selected, setSelected] = useState(0);
  const [pinned, setPinned] = useState(false);
  const [run, setRun] = useState(0);
  const client = AI_CLIENTS[selected];

  const next = useCallback(() => {
    if (!pinned) setSelected((s) => (s + 1) % AI_CLIENTS.length);
    setRun((r) => r + 1);
  }, [pinned]);

  return (
    <div className="mt-8 grid flex-1 content-start gap-6 lg:content-center [grid-template-areas:'picker'_'chat'_'setup'] lg:mt-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-x-12 lg:gap-y-6 lg:[grid-template-areas:'chat_picker'_'chat_setup'_'chat_more']">
      <div className="relative [grid-area:chat] lg:self-center">
        <div aria-hidden className="absolute -inset-6 -z-10 rounded-[48px] bg-[radial-gradient(60%_60%_at_50%_55%,rgb(255_106_51/0.35),transparent_75%)] blur-2xl" />
        <AgentChat key={`${client.id}-${run}`} client={client} onDone={next} />
      </div>
      <div className="[grid-area:picker] lg:self-end">
        <Picker
          selected={selected}
          onPick={(i) => {
            setSelected(i);
            setPinned(true);
            setRun((r) => r + 1);
          }}
        />
      </div>
      <div className="[grid-area:setup]">
        <Setup client={client} url={url} />
      </div>
      <div className="hidden space-y-4 lg:block lg:[grid-area:more] lg:self-start">
        <More />
      </div>
      <div className="space-y-4 lg:hidden">
        <More />
      </div>
    </div>
  );
}

function More() {
  return (
    <>
      <p className="flex items-start gap-2.5 text-[15px] leading-relaxed text-[#cfc6bb]">
        <Wallet className="mt-1 size-4 shrink-0" />
        Sign in with your wallet once, and your AI can pay saved numbers and read your orders.
      </p>
      <Link href="/docs/guide/ai-apps" className="flex items-center gap-2 font-semibold text-white">
        <span className="lp-link">Set it up, app by app</span>
        <ArrowRight className="size-4" />
      </Link>
    </>
  );
}
