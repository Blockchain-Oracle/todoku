"use client";

/* eslint-disable @next/next/no-img-element -- local logos */
import { Check, CircleSlash, Laptop, Link2, ShieldAlert, X } from "lucide-react";
import { useState } from "react";
import { useSignMessage } from "wagmi";

import { useConnectSheet } from "@/components/app/connect-sheet";
import { AddressAvatar, IdentityName } from "@/components/app/identity";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { useConnection } from "@/hooks/use-connection";
import { txErrorCopy } from "@/hooks/use-tx-flow";
import { cn } from "@/lib/utils";

/**
 * Connect an AI app (S13b). Laid out after Supabase's OAuth Consent Card (21st.dev): the two marks joined by a line,
 * who is asking, where you go back to, which wallet, then Allow or Deny. Allowing is one wallet signature on a
 * message Todoku wrote for this request alone; it moves nothing.
 */

export type ConnectProblem = "unknown_app" | "bad_redirect" | "bad_request" | "paused" | "busy" | "expired";

interface ConnectRequest {
  id: string;
  label: string;
  clientHost: string | null;
  verified: boolean;
  localApp: boolean;
  returnsTo: string;
  expiresAt: string;
}

const PROBLEM_COPY: Record<ConnectProblem, { title: string; body: string }> = {
  unknown_app: { title: "We couldn’t check this app", body: "Todoku only connects apps it can identify. Start connecting again from your AI app." },
  bad_redirect: { title: "We couldn’t check this app", body: "It asked to send you somewhere it didn’t register. Start connecting again from your AI app." },
  bad_request: { title: "This sign-in link isn’t right", body: "Something in it was missing or wrong. Start connecting again from your AI app." },
  paused: { title: "Connecting is paused", body: "Todoku has paused new AI app connections for a moment. Try again shortly." },
  busy: { title: "Too many tries", body: "Wait a minute, then start connecting again from your AI app." },
  expired: { title: "This sign-in expired", body: "Sign-ins last 10 minutes. Start connecting again from your AI app." },
};

const CAN = ["See your orders and where each one stands", "Use your saved numbers (the full number stays with Todoku)", "Make pay links in your name"];

/** "Claude Code (claude.ai)" → "Claude Code". */
const appName = (label: string) => label.replace(/\s*\([^)]*\)\s*$/, "") || "This app";

function AppMark({ host, name }: { host: string | null; name: string }) {
  const base = "grid size-14 shrink-0 place-items-center rounded-2xl border border-border bg-white";
  if (host === "claude.ai" || host === "claude.com") {
    return (
      <span className={base}>
        <img src="/logos/claude.svg" alt="" width={30} height={30} />
      </span>
    );
  }
  if (host === "chatgpt.com") {
    return (
      <span className={base}>
        <img src="/logos/openai.svg" alt="" width={30} height={30} />
      </span>
    );
  }
  return <span className={cn(base, "bg-wash text-xl font-semibold")}>{name.slice(0, 1).toUpperCase()}</span>;
}

function TodokuMark() {
  return (
    <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-2xl">
      <img src="/brand/todoku-192.png" alt="" width={56} height={56} />
    </span>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-md flex-col justify-center px-4 py-10">
      <section className="rounded-3xl border border-border bg-card p-6 shadow-sm">{children}</section>
    </main>
  );
}

export function OAuthConnectScreen({ request, problem }: { request?: ConnectRequest; problem?: ConnectProblem }) {
  if (!request) {
    const copy = PROBLEM_COPY[problem ?? "expired"];
    return (
      <Frame>
        <div className="flex flex-col items-center gap-4 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-wash">
            <CircleSlash className="size-6 text-muted-foreground" />
          </span>
          <div className="space-y-1.5">
            <h1 className="font-display text-xl font-semibold">{copy.title}</h1>
            <p className="text-sm text-muted-foreground">{copy.body}</p>
          </div>
        </div>
      </Frame>
    );
  }
  return <Consent request={request} />;
}

function Consent({ request }: { request: ConnectRequest }) {
  const name = appName(request.label);
  const { address } = useConnection();
  const connectSheet = useConnectSheet();
  const { signMessageAsync } = useSignMessage();
  const [phase, setPhase] = useState<"idle" | "signing" | "sending" | "done" | "denied">("idle");
  const [error, setError] = useState<string | null>(null);

  async function post(path: string, body: Record<string, unknown>) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ requestId: request.id, ...body }),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string; message?: string; redirect?: string };
    if (!response.ok) {
      const code = data.error ?? "";
      throw new Error(
        code === "wrong_browser"
          ? "Open this page from the app again, in the browser you’re using now."
          : code === "expired" || code === "already_used"
            ? "This sign-in expired. Start connecting again from the app."
            : code === "bad_signature"
              ? "That signature didn’t match this wallet. Try again."
              : "Something went wrong. Try again.",
      );
    }
    return data;
  }

  async function allow() {
    if (!address) return;
    setError(null);
    try {
      setPhase("signing");
      const { message } = await post("/api/oauth/authorize/message", { address });
      const signature = await signMessageAsync({ message: message! });
      setPhase("sending");
      const { redirect } = await post("/api/oauth/authorize/approve", { signature });
      setPhase("done");
      window.location.assign(redirect!);
    } catch (e) {
      setPhase("idle");
      setError(e instanceof Error && !/User|rejected|denied/i.test(e.message) ? e.message : txErrorCopy(e));
    }
  }

  async function deny() {
    setError(null);
    try {
      const { redirect } = await post("/api/oauth/authorize/deny", {});
      setPhase("denied");
      window.location.assign(redirect!);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    }
  }

  if (phase === "done" || phase === "denied") {
    const ok = phase === "done";
    return (
      <Frame>
        <div className="flex flex-col items-center gap-4 text-center">
          <span className={cn("grid size-14 place-items-center rounded-full", ok ? "bg-success" : "bg-wash")}>
            {ok ? <Check className="size-7 text-success-ink" /> : <X className="size-7 text-muted-foreground" />}
          </span>
          <div className="space-y-1.5">
            <h1 className="font-display text-xl font-semibold">{ok ? `${name} is connected` : "Not connected"}</h1>
            <p className="text-sm text-muted-foreground">
              {ok ? `Going back to ${name}. You can close this tab if it stays open.` : `${name} wasn’t connected. You can close this tab.`}
            </p>
          </div>
        </div>
      </Frame>
    );
  }

  const busy = phase === "signing" || phase === "sending";
  return (
    <Frame>
      <div className="flex flex-col items-center gap-5 text-center">
        <div className="flex items-center" aria-label={`${name} connecting to Todoku`}>
          <AppMark host={request.clientHost} name={name} />
          <span className="relative mx-2 flex w-14 items-center" aria-hidden="true">
            <span className="h-px w-full border-t border-dashed border-border" />
            <span className="absolute left-1/2 grid size-7 -translate-x-1/2 place-items-center rounded-full border border-border bg-card">
              <Link2 className="size-3.5 text-muted-foreground" />
            </span>
          </span>
          <TodokuMark />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-semibold tracking-tight">Connect {name} to Todoku</h1>
          <p className="text-sm text-muted-foreground">So it can pay bills with you and follow them.</p>
        </div>
      </div>

      <dl className="mt-6 divide-y divide-border rounded-2xl border border-border text-sm">
        <div className="flex items-center justify-between gap-6 px-4 py-3">
          <dt className="text-muted-foreground">App</dt>
          <dd className="min-w-0 text-right font-medium">
            {name}
            {request.clientHost ? <span className="ml-1.5 text-muted-foreground">· {request.clientHost}</span> : null}
            {!request.verified ? <span className="ml-1.5 rounded-full bg-warning px-2 py-0.5 text-xs text-warning-foreground">unverified</span> : null}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-6 px-4 py-3">
          <dt className="text-muted-foreground">Sends you back to</dt>
          <dd className="min-w-0 break-all text-right font-medium">{request.returnsTo}</dd>
        </div>
        <div className="flex items-center justify-between gap-6 px-4 py-3">
          <dt className="text-muted-foreground">Wallet</dt>
          <dd className="flex min-w-0 items-center justify-end gap-2 font-medium">
            {address ? (
              <>
                <AddressAvatar address={address} className="size-5" />
                <IdentityName address={address} />
              </>
            ) : (
              <span className="text-muted-foreground">Not connected</span>
            )}
          </dd>
        </div>
      </dl>

      <ul className="mt-5 space-y-2.5 text-sm">
        {CAN.map((line) => (
          <li key={line} className="flex items-start gap-2.5">
            <Check className="mt-0.5 size-4 shrink-0 text-success-ink" />
            <span>{line}</span>
          </li>
        ))}
        <li className="flex items-start gap-2.5">
          <X className="mt-0.5 size-4 shrink-0 text-destructive" />
          <span>
            <strong className="font-semibold">It can’t move money.</strong> Every payment still needs your signature in your wallet.
          </span>
        </li>
      </ul>

      {request.localApp ? (
        <p className="mt-5 flex items-start gap-2.5 rounded-2xl bg-warning px-4 py-3 text-sm text-warning-foreground">
          <Laptop className="mt-0.5 size-4 shrink-0" />
          <span>{name} runs on your computer. Continue only if you just started connecting Todoku there.</span>
        </p>
      ) : null}
      {!request.verified ? (
        <p className="mt-3 flex items-start gap-2.5 rounded-2xl bg-warning px-4 py-3 text-sm text-warning-foreground">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          <span>Todoku couldn’t check who made this app. Only continue if you trust it.</span>
        </p>
      ) : null}

      {error ? <FormError className="mt-4">{error}</FormError> : null}

      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row">
        <Button variant="outline" className="sm:flex-1" onClick={deny} disabled={busy}>
          Deny
        </Button>
        {address ? (
          <Button className="sm:flex-1" onClick={allow} loading={busy}>
            Allow with wallet
          </Button>
        ) : (
          <Button className="sm:flex-1" onClick={connectSheet.open}>
            Connect wallet
          </Button>
        )}
      </div>
      <p role="status" className="mt-3 text-center text-xs text-muted-foreground">
        {phase === "signing" ? "Confirm in your wallet…" : phase === "sending" ? "Connecting…" : "One signature. No fee, nothing moves."}
      </p>
    </Frame>
  );
}
