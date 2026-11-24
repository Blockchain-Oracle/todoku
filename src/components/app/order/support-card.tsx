"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LifeBuoy, Loader2, Send } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/ui/form-error";
import { useConnection } from "@/hooks/use-connection";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { cn } from "@/lib/utils";
import type { OrderView } from "@/server/orders/view";
import type { TicketReason, TicketThread } from "@/server/support/tickets";

import { ResponsiveSheet } from "../responsive-sheet";

/**
 * "Report a problem" (C8) on the order page, for the wallet that paid. Signing in proves it's the payer (one
 * signature, no fee); the thread with our replies then shows here.
 */

const REASONS: { value: TicketReason; label: string; hint?: string }[] = [
  { value: "not_received", label: "It didn’t arrive" },
  { value: "wrong_amount", label: "Wrong amount or plan" },
  {
    value: "wrong_number",
    label: "I used the wrong number",
    hint: "A top-up sent to a wrong number can’t be pulled back. We’ll ask the network, but can’t promise a refund.",
  },
  { value: "other", label: "Something else" },
];

const MESSAGE_MAX = 1_000;
const when = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

async function postJson(url: string, body: unknown): Promise<void> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const json = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(json?.error?.message ?? "Couldn’t send. Try again.");
  }
}

export function SupportCard({ view }: { view: OrderView }) {
  const { address } = useConnection();
  const session = useWalletSession();
  const isPayer = address?.toLowerCase() === view.payer.toLowerCase();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const threads = useQuery({
    queryKey: ["tickets", view.id],
    queryFn: async (): Promise<TicketThread[]> => {
      const response = await fetch(`/api/orders/${view.id}/tickets`, { cache: "no-store" });
      if (!response.ok) throw new Error("tickets_unavailable");
      return ((await response.json()) as { tickets: TicketThread[] }).tickets;
    },
    enabled: isPayer && session.signedIn,
    refetchInterval: 30_000,
  });

  if (!isPayer) return null;
  const thread = threads.data?.[0];

  return (
    <section id="support" aria-label="Support" className="rounded-[28px] border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-wash">
          <LifeBuoy className="size-5 text-success-ink" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{thread ? "Your report" : "Something wrong?"}</p>
          <p className="text-sm text-muted-foreground">
            {thread
              ? thread.status === "answered"
                ? "We replied below."
                : thread.status === "closed"
                  ? "This report is closed."
                  : "We’ll reply here, usually within a few hours."
              : "Tell us and we’ll look at this order with you."}
          </p>
        </div>
      </div>

      {!session.signedIn ? (
        <div className="mt-4">
          <Button variant="outline" className="w-full" onClick={session.signIn} disabled={session.pending}>
            {session.pending ? <Loader2 className="size-4 animate-spin" /> : null}
            {session.pending ? "Confirm in wallet…" : "Sign in to report a problem"}
          </Button>
          <p className="mt-2 text-center text-xs text-muted-foreground">One signature. No fee, nothing moves.</p>
          {session.error ? <FormError className="mt-2 text-center">{session.error}</FormError> : null}
        </div>
      ) : thread ? (
        <Thread
          thread={thread}
          onSent={() => queryClient.invalidateQueries({ queryKey: ["tickets", view.id] })}
        />
      ) : (
        <Button variant="outline" className="mt-4 w-full" onClick={() => setOpen(true)}>
          Report a problem
        </Button>
      )}

      <ResponsiveSheet open={open} onOpenChange={setOpen} title="Report a problem">
        <ReportForm
          orderId={view.id}
          onDone={() => {
            setOpen(false);
            void queryClient.invalidateQueries({ queryKey: ["tickets", view.id] });
          }}
        />
      </ResponsiveSheet>
    </section>
  );
}

function ReportForm({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const [reason, setReason] = useState<TicketReason>("not_received");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hint = REASONS.find((r) => r.value === reason)?.hint;

  return (
    <form
      className="space-y-4 pb-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setSending(true);
        setError(null);
        try {
          await postJson(`/api/orders/${orderId}/tickets`, { reason, message });
          onDone();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setSending(false);
        }
      }}
    >
      <RadioGroup value={reason} onValueChange={(v) => setReason(v as TicketReason)} className="gap-2">
        {REASONS.map((r) => (
          <label
            key={r.value}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-[15px] font-medium transition-colors",
              reason === r.value ? "border-foreground" : "border-border hover:bg-muted",
            )}
          >
            <RadioGroupItem value={r.value} />
            {r.label}
          </label>
        ))}
      </RadioGroup>
      {hint ? <p className="rounded-2xl bg-warning p-3 text-sm text-warning-foreground">{hint}</p> : null}
      <label htmlFor="report-message" className="sr-only">
        What happened
      </label>
      <Textarea
        id="report-message"
        name="message"
        value={message}
        onChange={(e) => setMessage(e.target.value.slice(0, MESSAGE_MAX))}
        // ⌘/Ctrl + Enter sends, as in any message box.
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
        }}
        placeholder="What happened? Anything the network told you helps…"
        rows={4}
        required
        aria-describedby="report-count"
        className="rounded-2xl"
      />
      <p id="report-count" className="amount -mt-2 text-right text-xs text-muted-foreground">
        {message.length}/{MESSAGE_MAX}
      </p>
      {error ? <FormError>{error}</FormError> : null}
      <Button type="submit" size="lg" className="w-full" loading={sending}>
        Send report
      </Button>
    </form>
  );
}

function Thread({ thread, onSent }: { thread: TicketThread; onSent: () => void }) {
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="mt-4 space-y-3">
      <ul className="space-y-2">
        {thread.messages.map((m, i) => (
          <li key={i} className={cn("flex", m.author === "user" ? "justify-end" : "justify-start")}>
            <div
              className={cn(
                "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm",
                m.author === "user" ? "bg-primary text-primary-foreground" : "bg-wash",
              )}
            >
              <p className="whitespace-pre-wrap">{m.body}</p>
              <p className={cn("mt-1 text-[11px]", m.author === "user" ? "opacity-70" : "text-muted-foreground")}>
                {m.author === "ops" ? "Todoku · " : ""}
                {when.format(new Date(m.at))}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {thread.status !== "closed" ? (
        <form
          className="flex items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setSending(true);
            setError(null);
            try {
              await postJson(`/api/tickets/${thread.id}/messages`, { message: reply });
              setReply("");
              onSent();
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setSending(false);
            }
          }}
        >
          <Textarea
            aria-label="Your message"
            name="message"
            value={reply}
            onChange={(e) => setReply(e.target.value.slice(0, MESSAGE_MAX))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
            }}
            placeholder="Add a message…"
            rows={1}
            className="min-h-11 rounded-2xl"
          />
          <Button type="submit" size="icon" aria-label="Send" className="size-11" disabled={sending || !reply.trim()}>
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </form>
      ) : null}
      {error ? <FormError>{error}</FormError> : null}
    </div>
  );
}
