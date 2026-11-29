"use client";

import {
  BadgeCheck,
  Bookmark,
  BookOpen,
  ChevronRight,
  ExternalLink,
  Fingerprint,
  Gauge,
  Gem,
  KeyRound,
  Laptop,
  LogOut,
  Moon,
  Send,
  ShieldCheck,
  Sun,
  UserRound,
  Wrench,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { useExportWallet, useLinkWithPasskey, usePrivy, useWallets } from "@privy-io/react-auth";
import { useState, useSyncExternalStore } from "react";

import { useConnection } from "@/hooks/use-connection";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { LIMITS } from "@/config/constants";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { appChain, explorerUrl } from "@/lib/network";
import { telegramQuery } from "@/lib/query-keys";
import { radioKeys } from "@/lib/radio-keys";
import { cn } from "@/lib/utils";

import { useConnectSheet } from "./connect-sheet";
import { EmptyState } from "./empty-state";
import { AddressAvatar, IdentityBadges, useIdentity } from "./identity";
import { SavedManager } from "./saved-recipients";
import { LoadError } from "./load-error";
import { TelegramCard } from "./telegram-card";

const QIE_ID_URL = "https://id.qie.digital/";
const QIE_ID_VERIFY_URL = "https://id.qie.digital/verify";

/**
 * Settings: a few plain things, one at a time. Tabs across the top (Account, Notifications, Saved numbers,
 * Appearance, Help) and only the open one below, in a readable column. AI apps have their own place in the sidebar.
 * The tab lives in the URL (?tab=notifications), so links from elsewhere open the right one.
 */
const TABS = [
  { id: "account", label: "Account", icon: UserRound },
  { id: "notifications", label: "Notifications", icon: Send },
  { id: "saved", label: "Saved numbers", icon: Bookmark },
  { id: "appearance", label: "Appearance", icon: Sun },
  { id: "help", label: "Help", icon: BookOpen },
] as const;
type Tab = (typeof TABS)[number]["id"];

export function AccountScreen() {
  const { address, status, connector } = useConnection();
  const { open } = useConnectSheet();
  const params = useSearchParams();
  const router = useRouter();
  const wanted = params.get("tab");
  const tab: Tab = TABS.some((t) => t.id === wanted) ? (wanted as Tab) : "account";
  const signedIn = status === "connected" && Boolean(address);

  return (
    <div className="space-y-6 pb-4">
      <h1 className="pt-2 font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em]">Settings</h1>
      <nav aria-label="Settings" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]">
        <div role="tablist" className="inline-flex gap-1 rounded-full bg-wash p-1">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => router.replace(id === "account" ? "/app/account" : `/app/account?tab=${id}`, { scroll: false })}
              className={cn(
                "flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors",
                tab === id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </div>
      </nav>

      <div role="tabpanel" className="space-y-4">
        {tab === "appearance" ? (
          <ThemeCard />
        ) : tab === "help" ? (
          <HelpCard />
        ) : !signedIn || !address ? (
          <section className="rounded-3xl bg-wash p-5">
            <p className="font-semibold">You’re not signed in</p>
            <Button className="mt-4" onClick={open}>
              Sign in
            </Button>
          </section>
        ) : tab === "notifications" ? (
          <NotificationsTab />
        ) : tab === "saved" ? (
          <SavedManager />
        ) : (
          <>
            <GuestCard />
            <WalletCard address={address} walletName={connector?.name ?? "Wallet"} />
            <QieIdCard address={address} />
          </>
        )}
      </div>
    </div>
  );
}

/** Telegram receipts, or a plain line when this server has no Telegram bot (local runs). */
function NotificationsTab() {
  const { address } = useConnection();
  const status = useQuery({ ...telegramQuery(address, false), enabled: Boolean(address) });
  if (status.isPending) return <Skeleton className="h-28 w-full rounded-[28px]" />;
  if (!status.data?.configured) {
    return (
      <EmptyState
        icon={Send}
        title="No notifications here"
        body="Telegram receipts aren’t switched on for this server. Every receipt, token and PIN stays in Activity."
        action={
          <Button asChild size="sm" variant="outline">
            <Link href="/app/orders">Open Activity</Link>
          </Button>
        }
      />
    );
  }
  return <TelegramCard />;
}

/** A guest account lives on this device only; one passkey keeps it (same wallet, same bills) anywhere. */
function GuestCard() {
  const { user } = usePrivy();
  const { linkWithPasskey } = useLinkWithPasskey();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user?.isGuest) return null;
  return (
    <section className="space-y-3 rounded-[28px] bg-butter/70 p-5">
      <div>
        <p className="font-semibold">You’re on a guest account</p>
        <p className="text-sm text-foreground/70">It lives on this device. Add a passkey to keep it, with the same wallet and bills, on any device.</p>
      </div>
      <Button
        loading={busy}
        onClick={async () => {
          setError(null);
          setBusy(true);
          try {
            await linkWithPasskey();
          } catch {
            setError("No passkey was added. Try again when you’re ready.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Fingerprint className="size-4" /> Add a passkey
      </Button>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </section>
  );
}

/** Where to read more, from inside the app: the docs, how the money moves, the public record; ops for operators. */
function HelpCard() {
  const session = useWalletSession();
  const links = [
    {
      href: "/docs/guide/how-it-works",
      label: "How your money is kept safe",
      icon: ShieldCheck,
    },
    { href: "/docs", label: "Docs and help", icon: BookOpen },
    {
      href: "/scorecard",
      label: "Scorecard: every bill, counted in public",
      icon: Gauge,
    },
    ...(session.isOperator ? [{ href: "/ops", label: "Operations", icon: Wrench }] : []),
  ];
  return (
    <nav aria-label="Help" className="overflow-hidden rounded-[28px] border border-border bg-card">
      {links.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          className="flex min-h-14 items-center gap-3 border-b border-border px-4 text-[15px] font-semibold last:border-b-0 hover:bg-muted focus-visible:bg-muted"
        >
          <Icon className="size-[18px] shrink-0 text-muted-foreground" />
          <span className="flex-1">{label}</span>
          <ChevronRight className="size-4 text-muted-foreground" />
        </Link>
      ))}
    </nav>
  );
}

function WalletCard({ address, walletName }: { address: `0x${string}`; walletName: string }) {
  const { signOut } = useWalletSession();
  const { data } = useIdentity(address);
  // A passkey account's wallet was made by Todoku's sign-in (Privy): its key can be exported, it's the person's own.
  const { wallets } = useWallets();
  const { exportWallet } = useExportWallet();
  const embedded = wallets.some((w) => w.walletClientType === "privy" && w.address.toLowerCase() === address.toLowerCase());
  return (
    <section className="rounded-3xl bg-wash p-5">
      <div className="flex items-center gap-3">
        <AddressAvatar address={address} className="size-12" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate text-lg font-semibold">
            {data?.qieName ?? "No .qie name"} <IdentityBadges address={address} size="md" />
          </p>
          <p className="truncate font-mono text-xs text-muted-foreground">{address}</p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-2xl bg-background p-3">
          <dt className="text-muted-foreground">Wallet</dt>
          <dd className="font-semibold">{embedded ? "Passkey wallet" : walletName}</dd>
        </div>
        <div className="rounded-2xl bg-background p-3">
          <dt className="text-muted-foreground">Network</dt>
          <dd className="font-semibold">{appChain.name}</dd>
        </div>
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <a href={`${explorerUrl}/address/${address}`} target="_blank" rel="noreferrer">
            View on explorer <ExternalLink className="size-3.5" />
          </a>
        </Button>
        {embedded ? (
          <Button variant="outline" size="sm" onClick={() => void exportWallet()}>
            <KeyRound className="size-3.5" /> Export key
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" onClick={() => void signOut()}>
          <LogOut className="size-3.5" /> Sign out
        </Button>
      </div>
      <DeleteMyData />
    </section>
  );
}

/** Delete my data: saved numbers, Telegram, reminders and AI-app connections go; orders stay as anonymised records. */
function DeleteMyData() {
  const { signOut } = useWalletSession();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (done) return <p className="mt-4 text-sm text-muted-foreground">Deleted. You’re signed out.</p>;
  return (
    <div className="mt-4 border-t border-border pt-4">
      {confirm ? (
        <div role="alertdialog" aria-label="Delete my data" className="space-y-2 rounded-2xl bg-danger-surface p-3 text-sm text-destructive">
          <p>Delete your saved numbers, Telegram link, reminders and AI-app connections? Orders stay as records. This can’t be undone.</p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="destructive"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                await fetch("/api/account/delete", { method: "POST" }).catch(() => undefined);
                await signOut();
                setBusy(false);
                setDone(true);
              }}
            >
              Delete
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className="text-sm font-semibold text-destructive underline-offset-4 hover:underline">
          Delete my data
        </button>
      )}
    </div>
  );
}

/** What QIE ID changes in Todoku, in plain words: limits now; cashback multipliers arrive with Rewards. */
function QieIdCard({ address }: { address: `0x${string}` }) {
  const { data, isLoading, isError, refetch, isFetching } = useIdentity(address);
  if (isError) {
    return (
      <LoadError onRetry={() => refetch()} retrying={isFetching}>
        Your QIE ID didn’t load.
      </LoadError>
    );
  }
  if (isLoading || !data) return <Skeleton className="h-40 w-full rounded-3xl" />;

  return (
    <section className="space-y-3 rounded-[28px] border border-border bg-card p-5">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- local logo */}
        <img width={40} height={40} decoding="async" src="/logos/qie-id.png" alt="" className="size-10 rounded-full object-cover" />
        <div>
          <h2 className="font-semibold">QIE ID</h2>
          <p className="text-sm text-muted-foreground">Your name and badges on QIE.</p>
        </div>
      </div>
      <ul className="space-y-2 text-sm">
        <li className="flex items-center gap-2">
          <Gem className="size-4 text-success-ink" />
          <span className="flex-1">{data.isPaidId ? `Paid name: ${data.qieName}` : "No paid .qie name yet"}</span>
          {!data.isPaidId ? (
            <a href={QIE_ID_URL} target="_blank" rel="noreferrer" className="hit-44 font-semibold underline-offset-4 hover:underline">
              Get one
            </a>
          ) : null}
        </li>
        <li className="flex items-center gap-2">
          <BadgeCheck className="size-4 text-success-ink" />
          <span className="flex-1">
            {data.verified
              ? `Verified: spend up to ${LIMITS.dailyPerVerifiedWalletQusdc} QUSDC a day`
              : `Not verified: up to ${LIMITS.dailyPerWalletQusdc} QUSDC a day (${LIMITS.dailyPerVerifiedWalletQusdc} when verified)`}
          </span>
          {!data.verified ? (
            <a href={QIE_ID_VERIFY_URL} target="_blank" rel="noreferrer" className="hit-44 font-semibold underline-offset-4 hover:underline">
              Verify
            </a>
          ) : null}
        </li>
      </ul>
    </section>
  );
}

const THEMES = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "Auto", icon: Laptop },
] as const;

function ThemeCard() {
  const { theme, setTheme } = useTheme();
  // The chosen theme is only known in the browser; render the control after hydration.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  return (
    <section className="flex items-center justify-between rounded-[28px] border border-border bg-card p-4">
      <span className="font-semibold">Theme</span>
      <div role="radiogroup" onKeyDown={radioKeys} aria-label="Appearance" className="flex rounded-full bg-muted p-1">
        {THEMES.map(({ value, label, icon: Icon }) => {
          const active = mounted && theme === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => setTheme(value)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${
                active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
              }`}
            >
              <Icon className="size-3.5" /> {label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
