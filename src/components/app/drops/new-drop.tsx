"use client";

/* eslint-disable @next/next/no-img-element -- local logos */
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BadgeCheck, Loader2, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { DROP } from "@/config/constants";
import { useConnection } from "@/hooks/use-connection";
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { formatNaira } from "@/lib/format";
import { qieSymbol, qusdcSymbol } from "@/lib/network";
import { validityLabel } from "@/lib/plans";
import { plansQuery, pricesQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { radioKeys } from "@/lib/radio-keys";

import { useConnectSheet } from "../connect-sheet";
import { SignInCard } from "../sign-in-card";
import { NETWORK_LOGO, NETWORK_NAME } from "./drop-parts";
import { useFundDrop } from "./use-fund-drop";
import { LoadError } from "../load-error";

/**
 * Start a drop (C13): what each person gets (airtime on any network, or one network's data plan), for how many
 * people, for how long, who may claim, and a title. Then one payment funds the whole pot in the escrow on QIE;
 * whatever nobody claims comes back when it ends.
 */

const AMOUNTS = [100, 200, 500, 1_000];
const PEOPLE = [10, 25, 50, 100];
const DURATIONS = [
  { hours: 6, label: "6 hours" },
  { hours: 24, label: "1 day" },
  { hours: 72, label: "3 days" },
  { hours: 168, label: "7 days" },
];
const NETWORKS = ["mtn", "airtel", "glo", "9mobile"] as const;

function Chip({ active, onClick, children, className }: { active: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors",
        active ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-muted",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** A group of choices with its name as the legend, so every chip and field inside is announced with it. */
function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <fieldset className="min-w-0 space-y-2.5">
      <legend className="mb-2.5 px-1 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">{label}</legend>
      {children}
      {hint ? <p className="px-1 text-xs text-muted-foreground">{hint}</p> : null}
    </fieldset>
  );
}

export function NewDrop() {
  const router = useRouter();
  const { status } = useConnection();
  const { open } = useConnectSheet();
  const session = useWalletSession();
  const prices = useQuery(pricesQuery());
  const funding = useFundDrop();

  const [kind, setKind] = useState<"airtime" | "data">("airtime");
  const [network, setNetwork] = useState<string | null>(null);
  const [amount, setAmount] = useState(200);
  const [custom, setCustom] = useState("");
  const [planCode, setPlanCode] = useState<string | null>(null);
  const [people, setPeople] = useState(25);
  // The "Other" box keeps what was typed, even a number that matches a chip.
  const [peopleOther, setPeopleOther] = useState("");
  const [hours, setHours] = useState(72);
  const [rule, setRule] = useState<"open" | "verified">("open");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [asset, setAsset] = useState<"QIE" | "QUSDC">("QIE");

  const dataNetwork = kind === "data" ? (network ?? "mtn") : null;
  const plans = useQuery(plansQuery(dataNetwork ? `ng-data-${dataNetwork}` : null));
  const planList = useMemo(() => (plans.data?.plans ?? []).filter((p) => p.amount <= DROP.maxPerClaimLocal).slice(0, 12), [plans.data]);
  const plan = planList.find((p) => p.code === planCode) ?? null;

  const each = kind === "data" ? (plan?.amount ?? 0) : custom ? Number(custom) : amount;
  const total = each * people;
  const qie = prices.data && total > 0 ? total / prices.data.ngnPerUsd / prices.data.qieUsd : null;
  const titleRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // What still stands between the form and funding, in words; null when it can go.
  const missing =
    kind === "data" && !plan
      ? "Choose the data plan each person gets."
      : kind === "airtime" && (each < DROP.minPerClaimLocal || each > DROP.maxPerClaimLocal)
        ? `Each person gets ${formatNaira(DROP.minPerClaimLocal)} to ${formatNaira(DROP.maxPerClaimLocal)}.`
        : people < DROP.minClaims || people > DROP.maxClaims
          ? `Choose from ${DROP.minClaims} to ${DROP.maxClaims} people.`
          : title.trim().length < 2
            ? "Give the drop a title people will see."
            : null;

  // A drop being set up is work: leaving before funding asks first.
  useUnsavedGuard(
    Boolean(title.trim() || message.trim() || custom || peopleOther || planCode) && !funding.done,
    "Leave this drop? What you set up will be lost.",
  );

  const start = async () => {
    // Fund stays on: pressing it early says what is missing.
    if (missing) {
      setProblem(missing);
      if (missing.startsWith("Give the drop a title")) titleRef.current?.focus();
      return;
    }
    setProblem(null);
    const id = await funding.fund({
      body: {
        title: title.trim(),
        message: message.trim() || undefined,
        kind,
        network: kind === "data" ? dataNetwork : network,
        amountLocal: kind === "airtime" ? each : undefined,
        planCode: kind === "data" ? (plan?.code ?? undefined) : undefined,
        claims: people,
        hours,
        rule,
        asset,
      },
    });
    if (id) router.push(`/app/drops/${id}`);
  };

  return (
    <div className="space-y-6 pb-10 pt-1">
      <header className="flex items-center gap-2">
        <Link href="/app/drops" aria-label="Back" className="grid size-11 shrink-0 place-items-center rounded-full border border-border bg-card hover:bg-muted">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="ml-1 font-display text-[1.85rem] font-semibold leading-none tracking-[-0.045em]">New drop</h1>
      </header>
      <p className="-mt-2 text-sm text-muted-foreground">
        Fund airtime or data for a group: your community, a giveaway, your customers. Each person claims once with their
        own number; what nobody claims comes back to you.
      </p>

      <Field label="What each person gets">
        <div className="flex gap-2">
          <Chip active={kind === "airtime"} onClick={() => setKind("airtime")}>
            Airtime
          </Chip>
          <Chip
            active={kind === "data"}
            onClick={() => {
              setKind("data");
              if (!network) setNetwork("mtn");
            }}
          >
            Data
          </Chip>
        </div>
        <div className="flex flex-wrap gap-2">
          {kind === "airtime" ? (
            <Chip active={network === null} onClick={() => setNetwork(null)}>
              Any network
            </Chip>
          ) : null}
          {NETWORKS.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={(kind === "data" ? dataNetwork : network) === n}
              onClick={() => {
                setNetwork(n);
                setPlanCode(null);
              }}
              className={cn(
                "flex min-h-11 items-center gap-1.5 rounded-full border py-1 pl-1.5 pr-3.5 text-sm font-semibold transition-colors",
                (kind === "data" ? dataNetwork : network) === n ? "border-foreground bg-card ring-1 ring-foreground" : "border-border bg-card hover:bg-muted",
              )}
            >
              <img width={28} height={28} decoding="async" src={NETWORK_LOGO[n]} alt="" className="size-7 rounded-full" />
              {NETWORK_NAME[n]}
            </button>
          ))}
        </div>
        {kind === "airtime" ? (
          <div className="flex flex-wrap items-center gap-2">
            {AMOUNTS.map((a) => (
              <Chip
                key={a}
                active={!custom && amount === a}
                onClick={() => {
                  setAmount(a);
                  setCustom("");
                }}
              >
                {formatNaira(a)}
              </Chip>
            ))}
            <label className="flex h-11 items-center rounded-full border border-border bg-card pl-3.5 pr-2 text-sm font-semibold focus-within:border-foreground">
              ₦
              <input
                inputMode="numeric"
                autoComplete="off"
                aria-label="Other amount in naira"
                value={custom}
                onChange={(e) => setCustom(e.target.value.replace(/\D/g, "").slice(0, 5))}
                placeholder="Other…"
                className="w-20 bg-transparent pl-1 outline-none placeholder:font-normal placeholder:text-muted-foreground"
              />
            </label>
          </div>
        ) : plans.isError ? (
          <LoadError onRetry={() => plans.refetch()} retrying={plans.isFetching}>
            The data plans didn’t load.
          </LoadError>
        ) : plans.isPending ? (
          <p role="status" className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading plans…
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {planList.map((p) => (
              <button
                key={p.code}
                type="button"
                aria-pressed={planCode === p.code}
                onClick={() => setPlanCode(p.code)}
                className={cn(
                  "rounded-[18px] border p-3 text-left transition-colors",
                  planCode === p.code ? "border-foreground bg-card ring-1 ring-foreground" : "border-border bg-card hover:bg-muted",
                )}
              >
                <span className="block font-display text-lg font-semibold tracking-[-0.03em]">{p.size ?? p.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {[validityLabel(p.validityDays), formatNaira(p.amount)].filter(Boolean).join(" · ")}
                </span>
              </button>
            ))}
          </div>
        )}
      </Field>

      <Field label="How many people">
        <div className="flex flex-wrap items-center gap-2">
          {PEOPLE.map((n) => (
            <Chip
              key={n}
              active={!peopleOther && people === n}
              onClick={() => {
                setPeople(n);
                setPeopleOther("");
              }}
            >
              {n}
            </Chip>
          ))}
          <label className="flex h-11 items-center gap-1 rounded-full border border-border bg-card pl-3 pr-2 text-sm font-semibold focus-within:border-foreground">
            <Users className="size-4 text-muted-foreground" />
            <input
              inputMode="numeric"
              autoComplete="off"
              aria-label="Other number of people"
              value={peopleOther}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 3);
                setPeopleOther(digits);
                setPeople(Math.min(DROP.maxClaims, Number(digits) || 0));
              }}
              placeholder="Other…"
              className="w-14 bg-transparent outline-none placeholder:font-normal placeholder:text-muted-foreground"
            />
          </label>
        </div>
      </Field>

      <Field label="Runs for" hint="When it ends, whatever nobody claimed goes back to your wallet on its own.">
        <div className="flex flex-wrap gap-2">
          {DURATIONS.map((d) => (
            <Chip key={d.hours} active={hours === d.hours} onClick={() => setHours(d.hours)}>
              {d.label}
            </Chip>
          ))}
        </div>
      </Field>

      <Field label="Who can claim">
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              { id: "open", title: "Anyone", body: "One claim per phone number and per wallet." },
              { id: "verified", title: "Verified QIE IDs", body: "Only wallets verified on QIE ID, one each. Harder to farm." },
            ] as const
          ).map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={rule === r.id}
              onClick={() => setRule(r.id)}
              className={cn(
                "rounded-[20px] border p-4 text-left transition-colors",
                rule === r.id ? "border-foreground bg-card ring-1 ring-foreground" : "border-border bg-card hover:bg-muted",
              )}
            >
              <span className="flex items-center gap-1.5 font-semibold">
                {r.id === "verified" ? <BadgeCheck className="size-4 text-success-ink" /> : null}
                {r.title}
              </span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{r.body}</span>
            </button>
          ))}
        </div>
      </Field>

      <Field label="Title and message">
        <input
          ref={titleRef}
          name="title"
          autoComplete="off"
          aria-label="Title people see"
          aria-invalid={problem?.startsWith("Give the drop a title") || undefined}
          value={title}
          onChange={(e) => setTitle(e.target.value.slice(0, DROP.titleMax))}
          placeholder="Title people see, e.g. Our class of 2019…"
          className="h-12 w-full rounded-[16px] border border-border bg-card px-4 font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground focus-visible:border-foreground"
        />
        <textarea
          name="message"
          aria-label="Message, optional"
          value={message}
          onChange={(e) => setMessage(e.target.value.slice(0, DROP.messageMax))}
          rows={2}
          placeholder="A short message, if you like…"
          className="w-full resize-none rounded-[16px] border border-border bg-card px-4 py-3 outline-none placeholder:text-muted-foreground focus-visible:border-foreground"
        />
      </Field>

      <section className="overflow-hidden rounded-[26px] border border-border bg-card">
        <dl className="space-y-2 px-4 py-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Each person</dt>
            <dd className="amount font-medium">{each ? formatNaira(each) : "—"}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">People</dt>
            <dd className="amount font-medium">{people}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Our fee</dt>
            <dd className="font-medium">₦0</dd>
          </div>
        </dl>
        <div className="flex items-end justify-between gap-3 border-t border-border bg-background/60 px-4 py-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">You fund</p>
            <p className="amount font-display text-[2.4rem] font-semibold leading-none tracking-[-0.05em]">{formatNaira(total)}</p>
          </div>
          {qie !== null && asset === "QIE" ? (
            <p className="amount pb-1 text-sm font-semibold">
              ≈ {qie.toFixed(qie < 10 ? 2 : 1)} {qieSymbol}
            </p>
          ) : null}
        </div>
      </section>

      <div role="radiogroup" onKeyDown={radioKeys} aria-label="Fund with" className="grid grid-cols-2 gap-2">
        {(["QIE", "QUSDC"] as const).map((a) => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={asset === a}
            tabIndex={asset === a ? 0 : -1}
            onClick={() => setAsset(a)}
            className={cn(
              "flex items-center gap-2.5 rounded-[20px] border p-3 text-left transition-colors",
              asset === a ? "border-foreground bg-card ring-1 ring-foreground" : "border-border hover:bg-muted",
            )}
          >
            <img width={32} height={32} decoding="async" src={a === "QIE" ? "/logos/qie-mark.png" : "/logos/qusdc.png"} alt="" className="size-8 rounded-full bg-white object-contain" />
            <span className="text-sm font-semibold">Fund with {a === "QIE" ? qieSymbol : qusdcSymbol}</span>
          </button>
        ))}
      </div>

      {status !== "connected" ? (
        <Button size="lg" className="w-full" onClick={open}>
          Connect wallet
        </Button>
      ) : !session.loading && !session.signedIn ? (
        <SignInCard compact title="Sign in to start a drop" body="One signature, no fee." />
      ) : (
        <div className="space-y-2">
          {problem && missing ? <FormError>{missing}</FormError> : null}
          {funding.error ? <FormError>{funding.error}</FormError> : null}
          <Button size="lg" className="w-full" loading={funding.busy} onClick={start}>
            {`Fund the drop · ${formatNaira(total)}`}
          </Button>
          <p role="status" className="min-h-4 text-center text-sm text-muted-foreground">
            {funding.label("")}
          </p>
          <p className="text-center text-xs text-muted-foreground">
            The money waits in the escrow on QIE. Each claim is paid out only when it arrives.
          </p>
        </div>
      )}
    </div>
  );
}
