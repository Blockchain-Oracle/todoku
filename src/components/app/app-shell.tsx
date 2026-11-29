"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  BookOpen,
  Check,
  Copy,
  Gift,
  Home,
  LayoutGrid,
  ListOrdered,
  LogOut,
  Moon,
  Send,
  Settings,
  Store,
  Sun,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { type ReactNode, Suspense, createContext, useContext, useEffect, useState } from "react";

import { Wordmark } from "@/components/site/wordmark";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useConnection } from "@/hooks/use-connection";
import { useTestMode } from "@/hooks/use-test-mode";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { isTestnet } from "@/lib/network";
import { cn } from "@/lib/utils";

import { ConnectSheetProvider, useConnectSheet } from "./connect-sheet";
import { AddressAvatar, IdentityBadges, IdentityName } from "./identity";
import { ReceiveSheet } from "./receive-sheet";
import { ResponsiveSheet } from "./responsive-sheet";
import { trialQuery, walletQuery } from "./wallet-queries";

/**
 * The app frame (S2, NEAR Business's shape in Payday Paper): a sidebar on desktop with every place, the "Get started"
 * checklist and the account at its foot; on phones a top bar and a dock under the thumb, with "More" opening every
 * other place. Places come from jobs (context/product-fidelity/product.md): nothing is reachable only by URL.
 */

interface Place {
  href: string;
  label: string;
  icon: typeof Home;
}

const PLACES: readonly Place[] = [
  { href: "/app", label: "Home", icon: Home },
  { href: "/app/pay", label: "Pay a bill", icon: Zap },
  { href: "/app/orders", label: "Activity", icon: ListOrdered },
  { href: "/app/wallet", label: "Wallet", icon: Wallet },
  { href: "/app/rewards", label: "Rewards", icon: Gift },
  { href: "/app/drops", label: "Gifts & links", icon: Send },
  { href: "/app/agent", label: "Shop", icon: Store },
];
const SETTINGS: Place = { href: "/app/account", label: "Settings", icon: Settings };
/** The phone dock: the four places people come back to, then everything else. */
const DOCK = PLACES.slice(0, 4);

function activeHref(pathname: string | null): string | null {
  if (!pathname) return null;
  const all = [...PLACES, SETTINGS];
  const match = all
    .filter((p) => pathname === p.href || (p.href !== "/app" && pathname.startsWith(p.href)))
    .sort((a, b) => b.href.length - a.href.length)[0];
  if (match) return match.href;
  if (pathname.startsWith("/app/ask")) return "/app/drops";
  if (pathname.startsWith("/app/get-qie")) return "/app/wallet";
  return null;
}

/** Checkout, order and print screens own the whole page: no dock under them. */
function isFocused(pathname: string) {
  return (
    pathname.startsWith("/app/pay/") ||
    pathname.startsWith("/app/orders/") ||
    pathname.startsWith("/app/agent/bulk") ||
    pathname.startsWith("/app/agent/print") ||
    pathname === "/app/drops/new" ||
    pathname.startsWith("/oauth/")
  );
}

/** Public share pages (`/p`, `/r`, `/a`, `/d`) show public facts only: no app frame (rule 9). */
function isPublic(pathname: string) {
  return /^\/(p|r|a|d)\//.test(pathname) || pathname === "/shops";
}

const ShellContext = createContext<{ openReceive: () => void } | null>(null);
export function useShell() {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell must be used inside AppShell");
  return ctx;
}

export function AppShell({ children }: { children: ReactNode }) {
  const [receive, setReceive] = useState(false);
  return (
    <ConnectSheetProvider>
      <ShellContext.Provider value={{ openReceive: () => setReceive(true) }}>
        <Suspense fallback={<Frame pathname={null}>{children}</Frame>}>
          <PathFrame>{children}</PathFrame>
        </Suspense>
        <ReceiveSheet open={receive} onOpenChange={setReceive} />
      </ShellContext.Provider>
    </ConnectSheetProvider>
  );
}

function PathFrame({ children }: { children: ReactNode }) {
  return <Frame pathname={usePathname()}>{children}</Frame>;
}

function Frame({ pathname, children }: { pathname: string | null; children: ReactNode }) {
  if (pathname && isPublic(pathname)) {
    return (
      <div className="flex min-h-dvh flex-col">
        <header className="mx-auto flex w-full max-w-2xl items-center px-4 pt-[max(env(safe-area-inset-top),1rem)] sm:px-6">
          <Link href="/" aria-label="Todoku">
            <Wordmark />
          </Link>
          <span className="ml-auto">
            <ModeChip />
          </span>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-2xl flex-1 px-4 pb-10 pt-3 outline-none sm:px-6">
          {children}
        </main>
      </div>
    );
  }
  const active = activeHref(pathname);
  const focused = pathname ? isFocused(pathname) : false;
  return (
    <div className="min-h-dvh lg:flex lg:gap-4 lg:p-4">
      <Sidebar active={active} />
      <TopBar />
      {/* Pages sit in a readable column; a page whose root carries data-wide (Home, the shop) uses the full width. */}
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          "mx-auto w-full max-w-5xl flex-1 px-4 pt-3 outline-none sm:px-6 lg:px-8 lg:pt-6 print:p-0",
          focused ? "pb-8" : "pb-32 lg:pb-12",
          "[:where(&>:not([data-wide]))]:mx-auto [:where(&>:not([data-wide]))]:max-w-2xl",
        )}
      >
        {children}
      </main>
      {focused ? null : <Dock active={active} />}
    </div>
  );
}

// ── Desktop sidebar ──────────────────────────────────────────────────────────────────────────────

const PILL = { type: "spring", stiffness: 500, damping: 36 } as const;

function Sidebar({ active }: { active: string | null }) {
  return (
    <aside className="sticky top-4 hidden h-[calc(100dvh-2rem)] w-[248px] shrink-0 flex-col gap-4 rounded-[28px] bg-card p-4 shadow-[0_24px_48px_-32px_rgb(22_22_23/0.35)] ring-1 ring-border lg:flex print:hidden">
      <div className="flex items-center gap-2 px-1 pt-1">
        <Link href="/app" aria-label="Todoku home">
          <Wordmark />
        </Link>
        <span className="ml-auto">
          <ModeChip />
        </span>
      </div>
      <nav aria-label="Places" className="-mx-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1">
        {PLACES.map((place) => (
          <RailLink key={place.href} place={place} active={active === place.href} />
        ))}
      </nav>
      <GetStarted />
      <div className="border-t border-border pt-3">
        <RailLink place={SETTINGS} active={active === SETTINGS.href} />
        <div className="mt-2">
          <Account placement="rail" />
        </div>
      </div>
    </aside>
  );
}

function RailLink({ place, active }: { place: Place; active: boolean }) {
  const Icon = place.icon;
  return (
    <Link
      href={place.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-11 shrink-0 items-center gap-3 rounded-2xl px-3 text-[15px] transition-colors",
        active ? "font-semibold text-foreground" : "font-medium text-muted-foreground hover:bg-wash hover:text-foreground",
      )}
    >
      {active ? <motion.span layoutId="rail-pill" transition={PILL} className="absolute inset-0 rounded-2xl bg-wash" /> : null}
      <Icon className="relative size-[18px]" />
      <span className="relative">{place.label}</span>
    </Link>
  );
}

/**
 * Get started (NEAR Business's checklist, no questionnaire): your account, your free first bill, QIE in your
 * wallet. Gone once done or dismissed.
 */
const GET_STARTED_KEY = "todoku:get-started-dismissed";

function GetStarted() {
  const { address } = useConnection();
  const session = useWalletSession();
  const trial = useQuery({ ...trialQuery(), enabled: session.signedIn });
  const wallet = useQuery({ ...walletQuery(address), enabled: Boolean(address) });
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read this device's choice after mount
      setDismissed(localStorage.getItem(GET_STARTED_KEY) === "1");
    } catch {
      setDismissed(false);
    }
  }, []);

  const hasQie = (wallet.data?.tokens ?? []).some((t) => t.use === "pays" && t.balance !== null && BigInt(t.balance) > 0n);
  const steps = [
    { label: "Create your account", done: session.signedIn, href: null as string | null },
    { label: "Your first bill, on us", done: Boolean(trial.data?.used), href: "/app/try" },
    { label: "Add QIE to your wallet", done: hasQie, href: "/app/wallet" },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (dismissed || doneCount === steps.length) return null;
  return (
    <section className="rounded-3xl bg-wash p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Get started</p>
        <button
          type="button"
          aria-label="Hide Get started"
          onClick={() => {
            setDismissed(true);
            try {
              localStorage.setItem(GET_STARTED_KEY, "1");
            } catch {
              // Not remembered this time.
            }
          }}
          className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-background"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-background">
        <div className="h-full rounded-full bg-foreground transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ul className="mt-3 space-y-1.5">
        {steps.map((step) => {
          const body = (
            <span className={cn("flex items-center gap-2 text-sm", step.done ? "text-muted-foreground line-through" : "font-medium")}>
              <span className={cn("grid size-4 shrink-0 place-items-center rounded-full border", step.done ? "border-transparent bg-success" : "border-border bg-background")}>
                {step.done ? <Check className="size-3 text-success-foreground" /> : null}
              </span>
              {step.label}
            </span>
          );
          return <li key={step.label}>{step.href && !step.done ? <Link href={step.href} className="hover:underline">{body}</Link> : body}</li>;
        })}
      </ul>
    </section>
  );
}

// ── Phone top bar and dock ───────────────────────────────────────────────────────────────────────

function TopBar() {
  return (
    <header className="sticky top-0 z-30 flex items-center gap-2 bg-background/85 px-4 pb-2 pt-[max(env(safe-area-inset-top),0.75rem)] backdrop-blur-md lg:hidden print:hidden">
      <Link href="/app" aria-label="Todoku home">
        <Wordmark />
      </Link>
      <ModeChip />
      <div className="ml-auto">
        <Account placement="bar" />
      </div>
    </header>
  );
}

function Dock({ active }: { active: string | null }) {
  const [more, setMore] = useState(false);
  const inMore = active !== null && !DOCK.some((p) => p.href === active);
  return (
    <>
      <nav
        aria-label="Places"
        className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden print:hidden"
      >
        <div className="flex h-[62px] items-center gap-1 rounded-full bg-foreground px-2 text-background shadow-[0_18px_40px_-18px_rgb(22_22_23/0.6)]">
          {DOCK.map((place) => (
            <DockLink key={place.href} place={place} active={active === place.href} />
          ))}
          <button
            type="button"
            onClick={() => setMore(true)}
            aria-label="More places"
            className={cn("relative grid h-12 w-14 place-items-center rounded-full", inMore ? "bg-background text-foreground" : "text-background/70")}
          >
            <LayoutGrid className="size-5" />
          </button>
        </div>
      </nav>
      <ResponsiveSheet open={more} onOpenChange={setMore} title="Everything">
        <nav aria-label="All places" className="grid grid-cols-2 gap-2 pb-2">
          {[...PLACES.slice(4), SETTINGS].map((place) => {
            const Icon = place.icon;
            return (
              <Link
                key={place.href}
                href={place.href}
                onClick={() => setMore(false)}
                aria-current={active === place.href ? "page" : undefined}
                className={cn("flex h-24 flex-col justify-between rounded-3xl p-4 text-[15px] font-semibold", active === place.href ? "bg-foreground text-background" : "bg-wash")}
              >
                <Icon className="size-5" />
                {place.label}
              </Link>
            );
          })}
          <Link href="/docs" onClick={() => setMore(false)} className="flex h-24 flex-col justify-between rounded-3xl bg-wash p-4 text-[15px] font-semibold">
            <BookOpen className="size-5" />
            Docs
          </Link>
        </nav>
      </ResponsiveSheet>
    </>
  );
}

function DockLink({ place, active }: { place: Place; active: boolean }) {
  const Icon = place.icon;
  return (
    <Link
      href={place.href}
      aria-label={place.label}
      aria-current={active ? "page" : undefined}
      className="relative grid h-12 min-w-14 place-items-center rounded-full px-3"
    >
      {active ? <motion.span layoutId="dock-pill" transition={PILL} className="absolute inset-0 rounded-full bg-background" /> : null}
      <span className={cn("relative flex items-center gap-1.5 text-sm font-semibold", active ? "text-foreground" : "text-background/70")}>
        <Icon className="size-5" />
        {active ? place.label.split(" ")[0] : null}
      </span>
    </Link>
  );
}

// ── The account: signed in, or Sign in ───────────────────────────────────────────────────────────

function Account({ placement }: { placement: "rail" | "bar" }) {
  const { address, status } = useConnection();
  const { open } = useConnectSheet();
  const session = useWalletSession();
  const { openReceive } = useShell();
  const { resolvedTheme, setTheme } = useTheme();
  const [copied, setCopied] = useState(false);

  if (status !== "connected" || !address) {
    return (
      <Button size="sm" className={placement === "rail" ? "w-full" : undefined} onClick={() => open()}>
        Sign in
      </Button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Account"
          className={cn(
            "flex items-center gap-2.5 rounded-2xl text-left transition-colors hover:bg-wash",
            placement === "rail" ? "w-full p-2" : "rounded-full border border-border bg-card py-1 pl-1 pr-3",
          )}
        >
          <AddressAvatar address={address} className={placement === "rail" ? "size-9" : "size-7"} />
          <span className="flex min-w-0 flex-col">
            <span className="flex items-center gap-1 truncate text-sm font-semibold">
              <IdentityName address={address} className="truncate" />
              <IdentityBadges address={address} />
            </span>
            {placement === "rail" ? <span className="truncate text-xs text-muted-foreground">{session.signedIn ? "Signed in" : "Signing in…"}</span> : null}
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={placement === "rail" ? "start" : "end"} side={placement === "rail" ? "top" : "bottom"} className="min-w-56 rounded-2xl p-1.5">
        <DropdownMenuItem onSelect={() => openReceive()} className="h-11 rounded-xl">
          <ArrowDownLeft className="size-4" /> Receive QIE
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={async (e) => {
            e.preventDefault();
            await navigator.clipboard.writeText(address).catch(() => undefined);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="h-11 rounded-xl"
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy address"}
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="h-11 rounded-xl">
          <Link href="/app/account">
            <Settings className="size-4" /> Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} className="h-11 rounded-xl">
          {resolvedTheme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          {resolvedTheme === "dark" ? "Light theme" : "Dark theme"}
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="h-11 rounded-xl">
          <Link href="/docs">
            <BookOpen className="size-4" /> Docs
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void session.signOut()} className="h-11 rounded-xl">
          <LogOut className="size-4" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Testnet builds say so; mainnet says "Test mode" while bills run on VTpass's test system (the server decides). */
function ModeChip() {
  const testMode = useTestMode();
  if (!isTestnet && !testMode) return null;
  return (
    <span
      title={isTestnet ? undefined : "Bills go through VTpass’s test system until live access opens. Your QIE and the escrow are real, on QIE mainnet."}
      className="rounded-full bg-butter px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-foreground"
    >
      {isTestnet ? "Testnet" : "Test mode"}
    </span>
  );
}
