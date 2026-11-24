"use client";

/* eslint-disable @next/next/no-img-element -- local logo */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { QRCode } from "@/components/ui/qr-code";
import { useConnection } from "@/hooks/use-connection";
import { useIsDesktop } from "@/hooks/use-media-query";
import { useNow } from "@/hooks/use-now";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { telegramQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

/**
 * Telegram notices (C15). The row is olewandowski1's integration card (21st.dev); connecting follows dhxwhy's
 * QR scan login (21st.dev): on a computer, scan the code and tap Start; on a phone, Telegram opens straight away.
 * Either way the card watches until the bot confirms, then shows who it's connected to.
 */

const STEPS = ["Scan with your phone", "Tap Start in Telegram", "Notices arrive there"];

interface ConnectLink {
  url: string;
  expiresAt: string;
}

export function TelegramCard() {
  const { address } = useConnection();
  const session = useWalletSession();
  const desktop = useIsDesktop();
  const queryClient = useQueryClient();
  const [connect, setConnect] = useState<ConnectLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const status = useQuery({ ...telegramQuery(address, false), enabled: Boolean(address) });
  // The server answers for the signed-in wallet: only trust it when that's the wallet connected here.
  const linked = session.signedIn ? (status.data?.linked ?? null) : null;
  const waiting = Boolean(connect) && !linked;
  // While a connect link is open, ask every two seconds whether the bot has confirmed it.
  useQuery({ ...telegramQuery(address, waiting), enabled: waiting });
  const now = useNow(1_000);

  const start = async () => {
    setError(null);
    setBusy(true);
    try {
      if (!session.signedIn) {
        if (!(await session.signIn())) return;
        await queryClient.invalidateQueries({ queryKey: ["telegram"] });
      }
      const response = await fetch("/api/telegram", { method: "POST" });
      const json = (await response.json().catch(() => null)) as ConnectLink | null;
      if (!response.ok || !json?.url) throw new Error();
      setConnect(json);
      // On a phone Telegram is right here: open it.
      if (!desktop) window.location.href = json.url;
    } catch {
      setError("Couldn’t make a connect link. Try again.");
    } finally {
      setBusy(false);
    }
  };

  // Arriving from the bot's "Connect wallet" button (`?telegram=1`): start straight away, once.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current || !status.data?.configured || linked || !address) return;
    if (new URLSearchParams(window.location.search).get("telegram") !== "1") return;
    const timer = setTimeout(() => {
      autoStarted.current = true;
      void start();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the status first arrives
  }, [status.data?.configured, linked, address]);

  const disconnect = async () => {
    setBusy(true);
    await fetch("/api/telegram", { method: "DELETE" }).catch(() => undefined);
    setConnect(null);
    await queryClient.invalidateQueries({ queryKey: ["telegram"] });
    setBusy(false);
  };

  if (!status.data?.configured || !address) return null;
  const bot = status.data.bot;
  const secondsLeft = connect ? Math.max(0, Math.floor((new Date(connect.expiresAt).getTime() - now) / 1000)) : 0;
  const expired = Boolean(connect) && now > 0 && secondsLeft === 0;

  return (
    <section aria-label="Telegram" className="rounded-[28px] border border-border bg-card p-4" id="telegram">
      <div className="flex items-center gap-3">
        <img src="/logos/telegram.svg" width={40} height={40} alt="" className="size-10 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Telegram</p>
          <p className="truncate text-sm text-muted-foreground">
            {linked ? `Connected${linked.username ? ` · @${linked.username}` : linked.firstName ? ` · ${linked.firstName}` : ""}` : "Delivery notices, refunds and reminders"}
          </p>
        </div>
        {linked ? (
          <Button variant="outline" size="sm" onClick={() => void disconnect()} loading={busy}>
            Disconnect
          </Button>
        ) : !waiting ? (
          <Button size="sm" onClick={() => void start()} loading={busy}>
            Connect
          </Button>
        ) : null}
      </div>

      {linked && bot ? (
        <a
          href={`https://t.me/${bot}`}
          target="_blank"
          rel="noreferrer"
          className="mt-3 flex items-center justify-center gap-1.5 rounded-full bg-muted py-2.5 text-sm font-semibold transition-colors hover:bg-muted/70"
        >
          <Check className="size-4 text-success-ink" /> Open the chat <ArrowUpRight className="size-3.5" />
        </a>
      ) : null}

      {waiting && connect ? (
        <div className={cn("mt-4 grid gap-5 border-t border-dashed border-border pt-4", desktop && "grid-cols-[auto_1fr] items-center")}>
          {desktop ? (
            <div className="flex flex-col items-center gap-2">
              <div className={cn("rounded-[20px] bg-white p-3", expired && "opacity-30")}>
                <QRCode value={connect.url} size={152} variant="dots" errorCorrection="M" color="#161617" background="#ffffff" reveal="load" aria-label="QR code to connect Telegram" />
              </div>
              <span className="amount font-mono text-[11px] text-muted-foreground">
                {expired ? "Expired" : `Expires in ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`}
              </span>
            </div>
          ) : null}
          <div className="space-y-4">
            <ol aria-label="How to connect" className="space-y-2.5">
              {(desktop ? STEPS : STEPS.slice(1)).map((step, i) => (
                <li key={step} className="flex items-center gap-3 text-sm">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full border border-border font-mono text-[10px] text-muted-foreground">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
            <p role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-muted-foreground">
              {expired ? null : <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-live motion-reduce:animate-none" />}
              {expired ? "That link expired." : "Waiting for Telegram…"}
            </p>
            <div className="flex flex-wrap gap-2">
              {expired ? (
                <Button size="sm" onClick={() => void start()} loading={busy}>
                  New link
                </Button>
              ) : (
                <Button asChild size="sm" variant={desktop ? "outline" : "default"}>
                  <a href={connect.url} target={desktop ? "_blank" : undefined} rel="noreferrer">
                    Open Telegram{desktop ? " here" : ""} <ArrowUpRight className="size-3.5" />
                  </a>
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setConnect(null)}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {error ? <FormError className="mt-3">{error}</FormError> : null}
    </section>
  );
}

/** On the payer's order page: one line to get the next notice on Telegram, until they've connected. */
export function TelegramNudge({ payer }: { payer: string }) {
  const { address } = useConnection();
  const isPayer = address?.toLowerCase() === payer.toLowerCase();
  const status = useQuery({ ...telegramQuery(address, false), enabled: isPayer });
  if (!isPayer || !status.data?.configured || status.data.linked) return null;
  return (
    <a
      href="/app/account?telegram=1"
      className="group flex items-center gap-3 rounded-[22px] border border-border bg-card p-3 text-sm transition-colors hover:bg-muted"
    >
      <img src="/logos/telegram.svg" width={28} height={28} alt="" className="size-7 shrink-0" />
      <span className="min-w-0 flex-1 font-semibold">Get notices like this on Telegram</span>
      <ArrowUpRight className="size-4 shrink-0 opacity-50 transition-opacity group-hover:opacity-100" />
    </a>
  );
}
