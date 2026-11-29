"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowUpRight, RotateCw, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { useState } from "react";
import { formatUnits } from "viem";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/ui/form-error";
import { useConnection } from "@/hooks/use-connection";
import { useUrlChoice } from "@/hooks/use-url-choice";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { formatLocal, formatNaira, shortAddress } from "@/lib/format";
import { explorerUrl, qieSymbol, qusdcSymbol } from "@/lib/network";
import { cn } from "@/lib/utils";
import type { OpsOrderRow, OpsOverview } from "@/server/ops/console";

import { useConnectSheet } from "../connect-sheet";

/**
 * The operator console: money on chain and with the provider, the switches, orders that need a person, and
 * support. Only wallets listed in OPS_WALLETS, signed in, can load it; every action is recorded on the order.
 */

const OPS_REFRESH_MS = 15_000;
const LOW_GAS_QIE = 1;

async function post(url: string, body: unknown): Promise<void> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const json = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(json?.error?.message ?? "That didn’t work. Try again.");
  }
}

const TABS = ["money", "review", "support", "agents", "switches"] as const;

export function OpsScreen() {
  const [tab, setTab] = useUrlChoice("tab", TABS);
  const { status } = useConnection();
  const { open } = useConnectSheet();
  const session = useWalletSession();

  const overview = useQuery({
    queryKey: ["ops"],
    queryFn: async (): Promise<OpsOverview> => {
      const response = await fetch("/api/ops/overview", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    },
    enabled: session.isOperator,
    refetchInterval: OPS_REFRESH_MS,
  });

  if (status !== "connected") {
    return (
      <Gate title="Operator console" body="Connect an operator wallet to continue.">
        <Button onClick={open}>Connect wallet</Button>
      </Gate>
    );
  }
  if (session.loading) return <Skeleton className="h-64 w-full rounded-3xl" />;
  if (!session.signedIn) {
    return (
      <Gate title="Operator console" body="Sign in with your wallet. One signature, no fee.">
        <Button onClick={session.signIn} loading={session.pending}>
          Sign in
        </Button>
        {session.pending ? (
          <p role="status" className="text-sm text-muted-foreground">
            Confirm in your wallet…
          </p>
        ) : null}
        {session.error ? <FormError>{session.error}</FormError> : null}
      </Gate>
    );
  }
  if (!session.isOperator) {
    return <Gate title="Not an operator wallet" body="This page is only for the wallets that run Todoku." />;
  }

  const data = overview.data;
  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between pt-2">
        <div>
          <h1 className="font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em]">Operations</h1>
          <p className="text-sm text-muted-foreground">
            {data ? `Updated ${new Date(data.at).toLocaleTimeString("en-NG")}` : "Loading…"}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => overview.refetch()} disabled={overview.isFetching}>
          <RotateCw className={cn("size-3.5", overview.isFetching && "animate-spin")} /> Refresh
        </Button>
      </header>

      {!data ? (
        overview.isError ? (
          <FormError>Couldn’t load the console. Refresh to try again.</FormError>
        ) : (
          <Skeleton className="h-96 w-full rounded-3xl" />
        )
      ) : (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="w-full">
            <TabsTrigger value="money">Money</TabsTrigger>
            <TabsTrigger value="review">
              Review{data.needsReview.length ? ` (${data.needsReview.length})` : ""}
            </TabsTrigger>
            <TabsTrigger value="support">Support{data.tickets.length ? ` (${data.tickets.length})` : ""}</TabsTrigger>
            <TabsTrigger value="agents">Agents</TabsTrigger>
            <TabsTrigger value="switches">Switches</TabsTrigger>
          </TabsList>
          <TabsContent value="money" className="space-y-3 pt-3">
            <Money data={data} />
          </TabsContent>
          <TabsContent value="review" className="space-y-3 pt-3">
            <Review data={data} />
          </TabsContent>
          <TabsContent value="support" className="space-y-3 pt-3">
            <Support data={data} />
          </TabsContent>
          <TabsContent value="agents" className="pt-3">
            <Agents />
          </TabsContent>
          <TabsContent value="switches" className="pt-3">
            <Switches data={data} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

function Gate({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <section className="mt-6 flex flex-col items-center gap-3 rounded-3xl bg-wash px-6 py-10 text-center">
      <ShieldAlert className="size-6 text-success-ink" />
      <h1 className="font-display text-2xl font-semibold">{title}</h1>
      <p className="text-sm text-muted-foreground">{body}</p>
      {children}
    </section>
  );
}

function Stat({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "warn" | "ok" }) {
  return (
    <div className={cn("rounded-2xl border p-4", tone === "warn" ? "border-warning bg-warning/40" : "border-border")}>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="amount mt-1 font-display text-2xl font-semibold tracking-[-0.04em]">{value}</p>
      {note ? <p className="mt-0.5 text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

const micro = (v: string) => Number(formatUnits(BigInt(v), 6)).toLocaleString("en-US", { maximumFractionDigits: 2 });

function Money({ data }: { data: OpsOverview }) {
  const { escrow, treasury, operator } = data.balances;
  const solvent = escrow ? BigInt(escrow.balanceMicro) >= BigInt(escrow.liabilitiesMicro) : null;
  const gas = operator ? Number(formatUnits(BigInt(operator.qieWei), 18)) : null;
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {escrow ? (
          <Stat
            label="Escrow holds"
            value={`${micro(escrow.balanceMicro)} ${qusdcSymbol}`}
            note={`Owes ${micro(escrow.liabilitiesMicro)} · ${solvent ? "covered" : "SHORT"}`}
            tone={solvent ? "ok" : "warn"}
          />
        ) : null}
        {treasury ? <Stat label="Treasury" value={`${micro(treasury.qusdcMicro)} ${qusdcSymbol}`} note={shortAddress(treasury.address)} /> : null}
        {operator ? (
          <Stat
            label="Operator gas"
            value={`${gas?.toLocaleString("en-US", { maximumFractionDigits: 3 })} ${qieSymbol}`}
            note={shortAddress(operator.address)}
            tone={gas !== null && gas < LOW_GAS_QIE ? "warn" : undefined}
          />
        ) : null}
        {data.float.map((f) => {
          const available = f.balanceLocal - f.reservedLocal;
          return (
            <Stat
              key={f.provider}
              label={`${f.provider} float`}
              value={formatLocal(available, f.currency)}
              note={`${formatLocal(f.balanceLocal, f.currency)} balance · ${formatLocal(f.reservedLocal, f.currency)} promised`}
            />
          );
        })}
      </div>
      {data.float.length === 0 ? (
        <p className="rounded-2xl bg-warning p-3 text-sm text-warning-foreground">
          No provider balance yet: quotes are refused until the float job reads one (VTpass keys needed).
        </p>
      ) : null}
      <section className="rounded-2xl border border-border p-4">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Last 24 hours</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {Object.entries(data.last24h).length === 0 ? (
            <span className="text-sm text-muted-foreground">No paid orders yet.</span>
          ) : (
            Object.entries(data.last24h).map(([status, n]) => (
              <span key={status} className="rounded-full bg-muted px-3 py-1 text-sm font-semibold">
                {status.replaceAll("_", " ")} · {n}
              </span>
            ))
          )}
        </div>
      </section>
      {escrow ? (
        <a
          href={`${explorerUrl}/address/${escrow.address}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline"
        >
          Escrow on the explorer <ArrowUpRight className="size-3.5" />
        </a>
      ) : null}
    </>
  );
}

function Review({ data }: { data: OpsOverview }) {
  return (
    <>
      <h2 className="font-semibold">Waiting for a person</h2>
      {data.needsReview.length === 0 ? (
        <p className="rounded-2xl bg-wash p-4 text-sm text-muted-foreground">Nothing needs review. Every order is moving on its own.</p>
      ) : (
        data.needsReview.map((o) => <ReviewRow key={o.id} order={o} />)
      )}
      <h2 className="pt-2 font-semibold">Late outcomes (72 h)</h2>
      {data.late.length === 0 ? (
        <p className="rounded-2xl bg-wash p-4 text-sm text-muted-foreground">No late deliveries or reversals.</p>
      ) : (
        data.late.map((o) => (o.status === "reversed" ? <TreasuryRefundRow key={o.id} order={o} /> : <OrderLine key={o.id} order={o} />))
      )}
    </>
  );
}

function OrderLine({ order }: { order: OpsOrderRow }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-border p-3 text-sm">
      <div className="min-w-0">
        <p className="truncate font-semibold">
          {order.service} · {formatNaira(order.amountLocal)} · •••• {order.recipientLast4}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {order.status.replaceAll("_", " ")}
          {order.delivery ? ` · ${order.delivery.requestId} · tries ${order.delivery.attempts}` : ""}
          {order.delivery?.lastCode ? ` · code ${order.delivery.lastCode}` : ""}
        </p>
      </div>
      <Link href={`/app/orders/${order.id}`} className="shrink-0 font-semibold underline-offset-4 hover:underline">
        Open
      </Link>
    </div>
  );
}

/** A provider reversal after release: the treasury pays the payer back by hand; this records that transaction. */
function TreasuryRefundRow({ order }: { order: OpsOrderRow }) {
  const queryClient = useQueryClient();
  const [tx, setTx] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const record = async () => {
    setBusy(true);
    setError(null);
    try {
      await post(`/api/ops/orders/${order.id}`, { action: "treasury_refunded", evidence: tx.trim() });
      await queryClient.invalidateQueries({ queryKey: ["ops"] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3 rounded-2xl border border-destructive/30 p-3">
      <OrderLine order={order} />
      <p className="text-sm text-muted-foreground">
        The provider reversed this after release. Send the payer {formatNaira(order.amountLocal)} worth of QUSDC from the
        treasury, then paste that transaction here.
      </p>
      <Input value={tx} onChange={(e) => setTx(e.target.value)} aria-label="Treasury refund transaction" placeholder="0x…" className="rounded-full" />
      <Button size="sm" onClick={record} loading={busy} disabled={busy}>
        Mark refunded
      </Button>
      {error ? <FormError>{error}</FormError> : null}
    </div>
  );
}

function ReviewRow({ order }: { order: OpsOrderRow }) {
  const queryClient = useQueryClient();
  const [evidence, setEvidence] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Refund and Mark delivered move money on chain and can't be undone: each asks once more, naming the order.
  const [confirm, setConfirm] = useState<"refund" | "mark_delivered" | null>(null);

  const act = async (action: "requery" | "refund" | "mark_delivered") => {
    setConfirm(null);
    setBusy(action);
    setError(null);
    try {
      await post(`/api/ops/orders/${order.id}`, { action, evidence: evidence || undefined });
      await queryClient.invalidateQueries({ queryKey: ["ops"] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-border p-3">
      <OrderLine order={order} />
      <Input
        value={evidence}
        onChange={(e) => setEvidence(e.target.value)}
        aria-label="Evidence"
        placeholder="Provider transaction id, or what support said…"
        className="rounded-full"
      />
      {confirm ? (
        <div role="alertdialog" aria-label="Confirm" className="space-y-2 rounded-2xl bg-warning p-3 text-sm text-warning-foreground">
          <p>
            {confirm === "refund"
              ? `Refund ${formatNaira(order.amountLocal)} to the payer from the escrow? This can’t be undone.`
              : `Mark this ${formatNaira(order.amountLocal)} order delivered and release it to the treasury? This can’t be undone.`}
          </p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => act(confirm)}>
              {confirm === "refund" ? "Refund payer" : "Mark delivered"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => act("requery")} loading={busy === "requery"} disabled={busy !== null}>
          Ask provider again
        </Button>
        <Button size="sm" variant="outline" onClick={() => setConfirm("refund")} loading={busy === "refund"} disabled={busy !== null}>
          Refund payer
        </Button>
        <Button
          size="sm"
          onClick={() => (evidence.trim() ? setConfirm("mark_delivered") : setError("Add the evidence first: the provider’s transaction id or what support said."))}
          loading={busy === "mark_delivered"}
          disabled={busy !== null}
        >
          Mark delivered
        </Button>
      </div>
      {error ? <FormError>{error}</FormError> : null}
    </div>
  );
}

const REASON_LABEL: Record<string, string> = {
  not_received: "Didn’t arrive",
  wrong_amount: "Wrong amount or plan",
  wrong_number: "Wrong number",
  other: "Something else",
};

function Support({ data }: { data: OpsOverview }) {
  if (data.tickets.length === 0) {
    return <p className="rounded-2xl bg-wash p-4 text-sm text-muted-foreground">No open reports.</p>;
  }
  return data.tickets.map((t) => <TicketCard key={t.id} ticket={t} />);
}

function TicketCard({ ticket }: { ticket: OpsOverview["tickets"][number] }) {
  const queryClient = useQueryClient();
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (close: boolean) => {
    // The buttons stay on: an empty reply says so instead of a dead button.
    if (!reply.trim()) {
      setError("Write the reply first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await post(`/api/tickets/${ticket.id}/messages`, { message: reply, close, asOperator: true });
      setReply("");
      await queryClient.invalidateQueries({ queryKey: ["ops"] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="space-y-3 rounded-2xl border border-border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">
            {REASON_LABEL[ticket.reason] ?? ticket.reason} · {ticket.service} {formatNaira(ticket.amountLocal)}
          </p>
          <p className="text-xs text-muted-foreground">
            Order {ticket.orderStatus.replaceAll("_", " ")} · {ticket.status === "open" ? "waiting on us" : "answered"}
          </p>
        </div>
        <Link href={`/app/orders/${ticket.orderId}`} className="-my-2 flex min-h-11 shrink-0 items-center text-sm font-semibold underline-offset-4 hover:underline">
          Open order
        </Link>
      </div>
      <ul className="space-y-1.5 text-sm">
        {ticket.messages.map((m, i) => (
          <li key={i} className={cn("rounded-xl px-3 py-2", m.author === "ops" ? "bg-wash" : "bg-muted")}>
            <span className="font-semibold">{m.author === "ops" ? "Todoku" : "Payer"}: </span>
            <span className="whitespace-pre-wrap">{m.body}</span>
          </li>
        ))}
      </ul>
      {ticket.reason === "wrong_number" ? (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          Wrong-number top-ups can’t be pulled back; ask the network, and don’t promise a refund.
        </p>
      ) : null}
      <Textarea
        aria-label="Reply to the payer"
        name="reply"
        value={reply}
        onChange={(e) => setReply(e.target.value)}
        // ⌘/Ctrl + Enter replies, as in any message box.
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send(false);
        }}
        placeholder="Reply to the payer…"
        rows={2}
        className="rounded-2xl"
      />
      <div className="flex gap-2">
        <Button size="sm" onClick={() => send(false)} loading={busy}>
          Reply
        </Button>
        <Button size="sm" variant="outline" onClick={() => send(true)} disabled={busy}>
          Reply and close
        </Button>
      </div>
      {error ? <FormError>{error}</FormError> : null}
    </article>
  );
}

function Switches({ data }: { data: OpsOverview }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = async (key: string, label: string, enabled: boolean) => {
    setBusy(key);
    try {
      await post("/api/ops/switches", { key, enabled });
      await queryClient.invalidateQueries({ queryKey: ["ops"] });
      toast.success(`${label} ${enabled ? "paused" : "running"}`);
    } catch (e) {
      // A switch that didn't move must say so: the screen still shows its old state.
      toast.error(`${label} didn’t change: ${e instanceof Error ? e.message : "try again"}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <ul className="divide-y divide-border rounded-2xl border border-border">
      {data.switches.map((s) => (
        <li key={s.key} className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="font-semibold">{s.label}</p>
            <p className="truncate text-xs text-muted-foreground">
              {s.enabled ? `Paused${s.automatic ? " automatically" : ""}${s.reason ? `: ${s.reason}` : ""}` : "Running"}
            </p>
          </div>
          <Switch
            checked={!s.enabled}
            disabled={busy === s.key}
            onCheckedChange={(running) => toggle(s.key, s.label, !running)}
            aria-label={`${s.label}: ${s.enabled ? "paused" : "running"}`}
          />
        </li>
      ))}
    </ul>
  );
}

interface OpsAgent {
  wallet: string;
  handle: string;
  shopName: string;
  area: string;
  basis: string;
  qieName: string | null;
  status: "active" | "suspended";
  statusReason: string | null;
  createdAt: string;
  sales: number;
}

/** Agents: every shop with its delivered sales; suspend with a reason the agent sees, or reinstate. */
function Agents() {
  const queryClient = useQueryClient();
  const agents = useQuery({
    queryKey: ["ops", "agents"],
    queryFn: async (): Promise<{ agents: OpsAgent[] }> => {
      const response = await fetch("/api/ops/agents", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    },
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const set = async (wallet: string, status: "active" | "suspended") => {
    setBusy(wallet);
    setError(null);
    try {
      await post("/api/ops/agents", { wallet, status, reason: reasons[wallet]?.trim() || null });
      await queryClient.invalidateQueries({ queryKey: ["ops", "agents"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn’t work");
    } finally {
      setBusy(null);
    }
  };

  if (agents.isPending) return <Skeleton className="h-40 w-full rounded-2xl" />;
  if (!agents.data?.agents.length) {
    return <p className="rounded-2xl border border-border p-4 text-sm text-muted-foreground">No agents yet.</p>;
  }
  return (
    <div className="space-y-2">
      {error ? <FormError>{error}</FormError> : null}
      <ul className="divide-y divide-border rounded-2xl border border-border">
        {agents.data.agents.map((a) => (
          <li key={a.wallet} className="space-y-2 px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">
                  <Link href={`/a/${a.handle}`} className="underline-offset-4 hover:underline">
                    {a.shopName}
                  </Link>{" "}
                  <span className="font-normal text-muted-foreground">· {a.area}</span>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {a.qieName ?? shortAddress(a.wallet)} · {a.basis === "verified" ? "verified" : "paid name"} · {a.sales} sales
                </p>
                {a.status === "suspended" ? (
                  <p className="text-xs font-semibold text-destructive">Suspended: {a.statusReason}</p>
                ) : null}
              </div>
              {a.status === "active" ? (
                <Button
                  size="sm"
                  variant="outline"
                  loading={busy === a.wallet}
                  onClick={() => {
                    // A suspension always says why (the agent sees it), and asks once more.
                    const why = reasons[a.wallet]?.trim();
                    if (!why) {
                      setError(`Write the reason ${a.shopName} will see, then suspend.`);
                      return;
                    }
                    if (window.confirm(`Suspend ${a.shopName}? Their shop page and agent prices stop until you reinstate it.`)) {
                      void set(a.wallet, "suspended");
                    }
                  }}
                >
                  Suspend
                </Button>
              ) : (
                <Button size="sm" loading={busy === a.wallet} onClick={() => set(a.wallet, "active")}>
                  Reinstate
                </Button>
              )}
            </div>
            {a.status === "active" ? (
              <Input
                aria-label={`Reason ${a.shopName} will see if suspended`}
                placeholder="Reason the agent will see, if you suspend…"
                value={reasons[a.wallet] ?? ""}
                onChange={(e) => setReasons((r) => ({ ...r, [a.wallet]: e.target.value }))}
                className="h-8 text-base md:text-sm"
              />
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
