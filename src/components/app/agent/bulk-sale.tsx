"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ClipboardPaste, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AGENT, LIMITS } from "@/config/constants";
import { type NgNetwork, ngNetworkForPhone } from "@/config/services";
import { useConnection } from "@/hooks/use-connection";
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { formatNaira } from "@/lib/format";
import { formatNgPhone, normalizeNgPhone } from "@/lib/phone";
import { validityLabel } from "@/lib/plans";
import { agentQuery, plansQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { radioKeys } from "@/lib/radio-keys";

import { ResponsiveSheet } from "../responsive-sheet";
import { OperatorLogo } from "../pay/operator-logo";
import { NETWORKS, serviceFor } from "../pay/phone-step";
import { type ReviewRequest, ReviewSheet } from "../pay/review-sheet";
import { useReview } from "../pay/use-review";
import { SignInCard } from "../sign-in-card";
import { ConnectPrompt } from "./agent-parts";

/**
 * Bulk sale (C10): up to `LIMITS.maxBulkLines` phone numbers, each with airtime or a data plan and the agent's
 * note, paid in one go at the agent price. Each number becomes its own order with its own status and receipt.
 * Numbers can be typed one by one or pasted as a list ("0803…, 500, Mama Ngozi").
 */

type Kind = "airtime" | "data";

interface Line {
  key: number;
  phone: string;
  network: NgNetwork | null;
  kind: Kind;
  amount: string;
  planCode: string;
  label: string;
}

const NETWORK_LABEL: Record<NgNetwork, string> = { mtn: "MTN", airtel: "Airtel", glo: "Glo", "9mobile": "T2" };

let nextKey = 1;
const emptyLine = (kind: Kind = "airtime", amount = ""): Line => ({
  key: nextKey++,
  phone: "",
  network: null,
  kind,
  amount,
  planCode: "",
  label: "",
});

/**
 * One pasted row → number, amount, name. Tabs or semicolons split cleanly; with commas, "1,000" style thousands
 * stay one amount ("0803…, 100,000, Mama" is ₦100,000 for Mama, not ₦100 for "000").
 */
function splitRow(row: string): string[] {
  if (/[\t;]/.test(row)) return row.split(/[\t;]/).map((cell) => cell.trim());
  const cells = row.split(",").map((cell) => cell.trim());
  const out = [cells[0] ?? "", cells[1] ?? ""];
  let i = 2;
  while (/^\d[\d,]*$/.test(out[1]) && /^\d{3}$/.test(cells[i] ?? "")) {
    out[1] = `${out[1]},${cells[i]}`;
    i++;
  }
  return [...out, cells.slice(i).join(", ")];
}

/** "08031234567, 500, Mama Ngozi" (comma, tab or semicolon; amount and name optional) → lines. */
export function parseList(text: string, fallbackAmount: string): Line[] {
  return text
    .split(/\r?\n/)
    .map(splitRow)
    .filter((cells) => cells[0] && /\d{7,}/.test(cells[0].replace(/\D/g, "")))
    .slice(0, LIMITS.maxBulkLines)
    .map((cells) => {
      const phone = normalizeNgPhone(cells[0]);
      const amount = (cells[1] ?? "").replace(/[^\d]/g, "").slice(0, 6) || fallbackAmount;
      return {
        ...emptyLine("airtime", amount),
        phone,
        network: ngNetworkForPhone(phone),
        label: (cells[2] ?? "").slice(0, AGENT.customerLabelMax),
      };
    });
}

function lineService(line: Line) {
  return serviceFor(line.kind, line.network ?? ngNetworkForPhone(line.phone));
}

function lineReady(line: Line): boolean {
  return lineProblem(line) === null;
}

/** What a line still needs, in words for the agent, or null when it can be sold. */
function lineProblem(line: Line): string | null {
  if (!line.phone) return "Enter the number.";
  if (line.phone.length < 11) return "The number is too short: 11 digits, like 0803 123 4567.";
  const service = lineService(line);
  if (!service) return "Pick the network this number is on.";
  if (line.kind === "airtime") {
    const min = service.minLocal ?? 50;
    return Number(line.amount) >= min ? null : `Enter an amount from ${formatNaira(min)}.`;
  }
  return line.planCode ? null : "Choose a data plan.";
}

export function BulkSaleScreen() {
  const { address, status } = useConnection();
  const session = useWalletSession();
  const agent = useQuery(agentQuery(address, session.signedIn));
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [pasting, setPasting] = useState(false);
  const [highlight, setHighlight] = useState<number | null>(null);
  const review = useReview();
  const rowRefs = useRef(new Map<number, HTMLLIElement>());
  // Data line prices come from the plan the agent picked; the sheet shows the server's figure anyway.
  const [planPrices, setPlanPrices] = useState<Record<string, number>>({});

  const rememberPlanPrice = useCallback(
    (id: string, amount: number) => setPlanPrices((p) => (p[id] === amount ? p : { ...p, [id]: amount })),
    [],
  );
  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const ready = lines.filter(lineReady);
  const total = lines.reduce(
    (sum, l) => sum + (l.kind === "airtime" ? Number(l.amount) || 0 : (planPrices[`${lineService(l)?.id}:${l.planCode}`] ?? 0)),
    0,
  );

  // Twenty typed numbers are work: leaving before the sale asks first.
  useUnsavedGuard(
    lines.some((l) => l.phone || l.amount || l.planCode || l.label.trim()),
    "Leave this sale? The numbers you typed will be lost.",
  );

  const openReview = () => {
    // Review stays on: pressing it with a line unfinished takes you to that line and says what it needs.
    const firstBad = lines.find((l) => !lineReady(l));
    if (firstBad) {
      setHighlight(firstBad.key);
      const row = rowRefs.current.get(firstBad.key);
      row?.scrollIntoView({ behavior: "smooth", block: "center" });
      row?.querySelector<HTMLElement>("input, select")?.focus({ preventScroll: true });
      return;
    }
    const first = lineService(lines[0]);
    if (!first) return;
    const request: ReviewRequest = {
      service: first,
      amountLocal: total,
      who: { title: `${lines.length} ${lines.length === 1 ? "number" : "numbers"}`, subtitle: "Bulk sale · one payment" },
      bulk: {
        lines: lines.map((l) => ({
          serviceId: lineService(l)!.id,
          recipient: l.phone,
          amountLocal: l.kind === "airtime" ? Number(l.amount) : undefined,
          planCode: l.kind === "data" ? l.planCode : undefined,
          customerLabel: l.label.trim() || undefined,
        })),
        onFixLine: (index) => {
          review.close();
          const key = lines[index]?.key;
          if (key === undefined) return;
          setHighlight(key);
          rowRefs.current.get(key)?.scrollIntoView({ behavior: "smooth", block: "center" });
        },
      },
    };
    review.open(request);
  };

  const header = (
    <header className="flex items-center gap-2 pt-1">
      <Link
        href="/app/agent"
        aria-label="Back"
        className="grid size-11 shrink-0 place-items-center rounded-full border border-border bg-card transition-colors hover:bg-muted print:hidden"
      >
        <ArrowLeft className="size-5" />
      </Link>
      <h1 className="font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em]">Bulk sale</h1>
    </header>
  );
  if (status !== "connected" || (!session.loading && !session.signedIn)) {
    return (
      <div className="space-y-4">
        {header}
        {status !== "connected" ? (
          <ConnectPrompt title="Connect your shop’s wallet" body="Bulk sales are for agents: one payment for up to 20 numbers." />
        ) : (
          <SignInCard title="Sign in to sell" body="Bulk sales are for agents. Sign in with your shop’s wallet." />
        )}
      </div>
    );
  }
  const notAgent = agent.data && (!agent.data.profile || !agent.data.profile.selling);

  return (
    <div className="space-y-4 pb-28">
      {header}
      <p className="text-sm text-muted-foreground">
        Up to {LIMITS.maxBulkLines} numbers, one payment at the agent price. Each number gets its own status and receipt.
      </p>

      {notAgent ? (
        <section className="rounded-2xl bg-warning p-3 text-sm text-warning-foreground">
          <p className="font-semibold">Bulk sales are for active agents</p>
          <p>Open your shop in Sell for others first.</p>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setPasting(true)}>
          <ClipboardPaste className="size-4" /> Paste a list
        </Button>
        <span className="ml-auto self-center text-sm text-muted-foreground">
          {lines.length} / {LIMITS.maxBulkLines}
        </span>
      </div>

      <ol className="space-y-3">
        {lines.map((line, i) => (
          <li
            key={line.key}
            ref={(el) => {
              if (el) rowRefs.current.set(line.key, el);
              else rowRefs.current.delete(line.key);
            }}
            className={cn(
              "space-y-3 rounded-3xl border p-3 transition-colors",
              highlight === line.key ? "border-destructive" : "border-border",
            )}
          >
            <LineEditor
              index={i}
              line={line}
              problem={highlight === line.key ? lineProblem(line) : null}
              onChange={(patch) => {
                if (highlight === line.key) setHighlight(null);
                update(line.key, patch);
              }}
              onRemove={lines.length > 1 ? () => setLines((ls) => ls.filter((l) => l.key !== line.key)) : undefined}
              onPlanPrice={rememberPlanPrice}
            />
          </li>
        ))}
      </ol>

      {lines.length < LIMITS.maxBulkLines ? (
        <Button
          variant="outline"
          className="w-full rounded-2xl border-dashed"
          onClick={() => setLines((ls) => [...ls, emptyLine(ls[ls.length - 1]?.kind ?? "airtime", ls[ls.length - 1]?.kind === "airtime" ? ls[ls.length - 1].amount : "")])}
        >
          <Plus className="size-4" /> Add a number
        </Button>
      ) : null}

      {/* The total and Review stay under the thumb. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="amount truncate font-display text-xl font-semibold tracking-[-0.04em]">{formatNaira(total)}</p>
            <p className="text-xs text-muted-foreground">
              {ready.length} of {lines.length} ready · before the agent price
            </p>
          </div>
          <Button size="lg" disabled={Boolean(notAgent)} onClick={openReview}>
            Review sale
          </Button>
        </div>
      </div>

      <PasteSheet
        open={pasting}
        onOpenChange={setPasting}
        onAdd={(parsed) => {
          setLines((ls) => {
            const kept = ls.filter((l) => l.phone);
            return [...kept, ...parsed].slice(0, LIMITS.maxBulkLines);
          });
          setPasting(false);
        }}
      />
      <ReviewSheet request={review.request} onOpenChange={(open) => (open ? undefined : review.close())} />
    </div>
  );
}

function LineEditor({
  index,
  line,
  problem,
  onChange,
  onRemove,
  onPlanPrice,
}: {
  index: number;
  line: Line;
  /** Shown once Review was pressed with this line unfinished. */
  problem: string | null;
  onChange: (patch: Partial<Line>) => void;
  onRemove?: () => void;
  onPlanPrice: (id: string, amount: number) => void;
}) {
  const detected = ngNetworkForPhone(line.phone);
  const network = line.network ?? detected;
  const service = serviceFor(line.kind, network);
  const plans = useQuery({ ...plansQuery(line.kind === "data" ? (service?.id ?? null) : null) });
  const plan = plans.data?.plans.find((p) => p.code === line.planCode);
  const priceKey = service && plan ? `${service.id}:${plan.code}` : null;
  const planAmount = plan?.amount ?? null;
  useEffect(() => {
    if (priceKey && planAmount !== null) onPlanPrice(priceKey, planAmount);
  }, [priceKey, planAmount, onPlanPrice]);

  return (
    <>
      <div className="flex items-center gap-2">
        <span className="w-5 text-sm font-semibold tabular-nums text-muted-foreground">{index + 1}</span>
        <OperatorLogo name={service?.shortName ?? "?"} logo={service?.logo ?? null} className="size-8" />
        <Input
          type="tel"
          inputMode="tel"
          autoComplete="off"
          name={`phone-${index + 1}`}
          aria-label={`Phone number ${index + 1}`}
          aria-invalid={Boolean(problem) || undefined}
          aria-describedby={problem ? `line-${line.key}-problem` : undefined}
          placeholder="e.g. 0803 123 4567…"
          value={formatNgPhone(line.phone)}
          onChange={(e) => {
            const phone = normalizeNgPhone(e.target.value);
            onChange({ phone, network: phone.slice(0, 4) === line.phone.slice(0, 4) ? line.network : null });
          }}
          className="amount min-w-0 flex-1"
        />
        {onRemove ? (
          <button
            type="button"
            aria-label={`Remove line ${index + 1}`}
            onClick={onRemove}
            className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <Trash2 className="size-4" />
          </button>
        ) : null}
      </div>

      {/* Network and kind, then the amount or plan: on a phone the amount wraps onto its own row. */}
      <div className="flex flex-wrap items-center gap-2 pl-7">
        <select
          aria-label="Network"
          value={network ?? ""}
          onChange={(e) => onChange({ network: (e.target.value || null) as NgNetwork | null, planCode: "" })}
          className={cn(
            "h-11 rounded-full border bg-background px-3 text-base font-semibold text-foreground md:h-9 md:text-sm",
            network ? "border-input" : "border-destructive text-destructive",
          )}
        >
          <option value="">Network?</option>
          {NETWORKS.map((n) => (
            <option key={n} value={n}>
              {NETWORK_LABEL[n]}
            </option>
          ))}
        </select>
        <div role="radiogroup" onKeyDown={radioKeys} aria-label="Airtime or data" className="flex rounded-full bg-muted p-0.5 text-sm font-semibold">
          {(["airtime", "data"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={line.kind === k}
              tabIndex={line.kind === k ? 0 : -1}
              onClick={() => onChange({ kind: k, planCode: "" })}
              className={cn("min-h-10 rounded-full px-3 capitalize transition-colors md:min-h-8", line.kind === k ? "bg-background shadow-sm" : "text-muted-foreground")}
            >
              {k}
            </button>
          ))}
        </div>
        {line.kind === "airtime" ? (
          <div className="flex min-w-[9rem] flex-1 items-center rounded-xl border border-input pl-3 focus-within:ring-2 focus-within:ring-ring">
            <span className="text-muted-foreground">₦</span>
            <input
              inputMode="numeric"
              autoComplete="off"
              name={`amount-${index + 1}`}
              aria-label={`Amount ${index + 1}`}
              placeholder="e.g. 500…"
              value={line.amount}
              onChange={(e) => onChange({ amount: e.target.value.replace(/\D/g, "").slice(0, 6) })}
              className="amount h-10 min-w-0 flex-1 bg-transparent px-2 outline-none"
            />
          </div>
        ) : (
          <select
            aria-label={`Data plan ${index + 1}`}
            value={line.planCode}
            disabled={!service || plans.isPending}
            onChange={(e) => onChange({ planCode: e.target.value })}
            className="h-11 min-w-[9rem] flex-1 rounded-xl border border-input bg-background px-2 text-base text-foreground md:h-10 md:text-sm"
          >
            <option value="">{!service ? "Pick the network first" : plans.isPending ? "Loading plans…" : "Choose a plan"}</option>
            {plans.data?.plans.map((p) => (
              <option key={p.code} value={p.code}>
                {[p.size, validityLabel(p.validityDays)].filter(Boolean).join(", ") || p.name} · {formatNaira(p.amount)}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="pl-7">
        <Input
          aria-label={`Customer ${index + 1}`}
          name={`customer-${index + 1}`}
          autoComplete="off"
          placeholder="Customer name, only you see it…"
          value={line.label}
          maxLength={AGENT.customerLabelMax}
          onChange={(e) => onChange({ label: e.target.value })}
        />
      </div>
      {problem ? (
        <FormError id={`line-${line.key}-problem`} className="pl-7">
          {`Line ${index + 1}: ${problem}`}
        </FormError>
      ) : null}
    </>
  );
}

function PasteSheet({
  open,
  onOpenChange,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (lines: Line[]) => void;
}) {
  const [text, setText] = useState("");
  const [amount, setAmount] = useState("");
  const parsed = parseList(text, amount);
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Paste a list"
      description="One number per line. Add an amount and a name after commas if you like."
    >
      <div className="space-y-3 pb-2">
        <Textarea
          rows={7}
          aria-label="Numbers, one per line"
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"08031234567, 500, Mama Ngozi\n08051234567, 1000\n09031234567"}
          className="amount"
        />
        <label className="flex items-center gap-2 text-sm">
          <span className="shrink-0 font-semibold">Amount when a line has none</span>
          <span className="flex flex-1 items-center rounded-xl border border-input pl-3 focus-within:ring-2 focus-within:ring-ring">
            <span className="text-muted-foreground">₦</span>
            <input
              inputMode="numeric"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className="amount h-10 min-w-0 flex-1 bg-transparent px-2 outline-none"
            />
          </span>
        </label>
        <Button className="w-full" size="lg" disabled={parsed.length === 0} onClick={() => onAdd(parsed)}>
          Add {parsed.length || ""} {parsed.length === 1 ? "number" : "numbers"} as airtime
        </Button>
        <p className="text-center text-xs text-muted-foreground">Switch any line to data after adding.</p>
      </div>
    </ResponsiveSheet>
  );
}
