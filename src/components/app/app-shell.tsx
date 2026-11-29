"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Bot,
  Check,
  ChevronsUpDown,
  Copy,
  Gift,
  LayoutGrid,
  ListOrdered,
  Loader2,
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
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { type ReactNode, Suspense, createContext, useContext, useEffect, useState } from "react";

import { Wordmark } from "@/components/site/wordmark";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useConnection } from "@/hooks/use-connection";
import { useHydrated } from "@/hooks/use-hydrated";
import { formatMoney, useCurrency } from "@/hooks/use-currency";
import { useTestMode } from "@/hooks/use-test-mode";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { isTestnet } from "@/lib/network";
import { telegramQuery } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

import { ConnectSheetProvider } from "./connect-sheet";
import { AddressAvatar, IdentityName } from "./identity";
import { ReceiveSheet } from "./receive-sheet";
import { ResponsiveSheet } from "./responsive-sheet";
import { SignInPage } from "./sign-in-page";
import { trialQuery, walletQuery } from "./wallet-queries";

/**
 * The app frame, in NEAR Business's shape: an ink frame holding the sidebar (your account and balance on top, the
 * places, "Get started", Settings) and the page on a light panel. Phones get a top bar and a dock. Signed out, the app
 * shows the sign-in page instead of the page asked for, and opens that page once you're in.
 */

interface Place {
  href: string;
  label: string;
  icon: typeof Wallet;
}

const PLACES: readonly Place[] = [
  { href: "/app", label: "Wallet", icon: Wallet },
  { href: "/app/pay", label: "Pay a bill", icon: Zap },
  { href: "/app/orders", label: "Activity", icon: ListOrdered },
  { href: "/app/rewards", label: "Rewards", icon: Gift },
  { href: "/app/drops", label: "Gifts & links", icon: Send },
  { href: "/app/agent", label: "Shop", icon: Store },
  { href: "/app/ai", label: "AI apps", icon: Bot },
];
const SETTINGS: Place = {
  href: "/app/account",
  label: "Settings",
  icon: Settings,
};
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
  if (pathname.startsWith("/app/get-qie") || pathname.startsWith("/app/wallet")) return "/app";
  if (pathname.startsWith("/app/try")) return "/app";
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

/** Public pages (pay links, receipts, storefronts, gift claims, the shops list): open to anyone, no app frame. */
function isPublic(pathname: string) {
  return /^\/(p|r|a|d)\//.test(pathname) || pathname === "/shops" || pathname.startsWith("/oauth/");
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
        <Suspense fallback={<Loading />}>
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

function Loading() {
  return (
    <div className="grid min-h-dvh place-items-center bg-ink text-ink-foreground">
      <Loader2 className="size-5 animate-spin opacity-60" />
    </div>
  );
}

function Frame({ pathname, children }: { pathname: string | null; children: ReactNode }) {
  const session = useWalletSession();
  const { status } = useConnection();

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

  // Signed out: the sign-in page, then the page that was asked for (NEAR's flow). A wallet that's connected and
  // being signed in, or a session still loading, is a moment, not a question.
  if (session.loading || status === "reconnecting" || status === "connecting") return <Loading />;
  if (!session.signedIn) return <SignInPage />;

  const active = activeHref(pathname);
  const focused = pathname ? isFocused(pathname) : false;
  return (
    <div className="min-h-dvh lg:flex lg:bg-ink lg:p-2.5">
      <Sidebar active={active} />
      <div className="flex min-h-dvh flex-1 flex-col bg-background lg:min-h-[calc(100dvh-1.25rem)] lg:rounded-[26px]">
        <TopBar />
        {/* Pages sit in a readable column; a page whose root carries data-wide (Home, Wallet, the shop) uses the full width. */}
        <main
          id="main"
          tabIndex={-1}
          className={cn(
            "mx-auto w-full max-w-6xl flex-1 px-4 pt-3 outline-none sm:px-6 lg:px-10 lg:pt-8 print:p-0",
            focused ? "pb-8" : "pb-32 lg:pb-12",
            "[:where(&>:not([data-wide]))]:mx-auto [:where(&>:not([data-wide]))]:max-w-2xl",
          )}
        >
          {children}
        </main>
      </div>
      {focused ? null : <Dock active={active} />}
    </div>
  );
}

// ── Desktop sidebar ──────────────────────────────────────────────────────────────────────────────

const PILL = { type: "spring", stiffness: 500, damping: 36 } as const;

function Sidebar({ active }: { active: string | null }) {
  return (
    <aside className="sticky top-2.5 hidden h-[calc(100dvh-1.25rem)] w-[260px] shrink-0 flex-col gap-3 py-1 pl-1 pr-3 text-ink-foreground lg:flex print:hidden">
      <AccountCard />
      <nav aria-label="Places" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pt-2">
        {PLACES.map((place) => (
          <RailLink key={place.href} place={place} active={active === place.href} />
        ))}
      </nav>
      <SidebarCard />
      <div className="space-y-0.5">
        <RailLink place={SETTINGS} active={active === SETTINGS.href} />
        <div className="flex items-center gap-2 px-3 pt-2">
          <Link href="/" aria-label="Todoku" className="mr-auto opacity-80 hover:opacity-100">
            <Wordmark className="text-lg" />
          </Link>
          <ModeChip />
          <ThemeToggle />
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
        "relative flex h-10 shrink-0 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors",
        active ? "font-semibold text-ink-foreground" : "font-medium text-ink-foreground/65 hover:bg-white/5 hover:text-ink-foreground",
      )}
    >
      {active ? <motion.span layoutId="rail-pill" transition={PILL} className="absolute inset-0 rounded-xl bg-white/10" /> : null}
      <Icon className="relative size-[18px]" />
      <span className="relative">{place.label}</span>
    </Link>
  );
}

/** The top of the sidebar (NEAR's treasury card): who you are, what you hold, and the account menu. */
function AccountCard() {
  const { address } = useConnection();
  const wallet = useQuery({
    ...walletQuery(address),
    enabled: Boolean(address),
  });
  const currency = useCurrency();
  if (!address) return null;
  const total = wallet.data
    ? formatMoney(currency, {
        ngn: wallet.data.totalNgn,
        usd: wallet.data.totalUsd,
      })
    : "—";
  return (
    <AccountMenu side="bottom" align="start">
      <button type="button" className="w-full rounded-2xl bg-white/[0.06] p-3 text-left transition-colors hover:bg-white/10">
        <span className="flex items-center gap-3">
          <AddressAvatar address={address} className="size-10" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">
              <IdentityName address={address} className="truncate" />
            </span>
            <span className="amount block text-sm text-ink-foreground/65">{total}</span>
          </span>
          <ChevronsUpDown className="size-4 opacity-60" />
        </span>
      </button>
    </AccountMenu>
  );
}

/**
 * Get started (NEAR Business's checklist, no questionnaire): your account, your free first bill, QIE in your
 * wallet. Gone once done or dismissed.
 */
const GET_STARTED_KEY = "todoku:get-started-dismissed";

/** The sidebar's card above Settings: "Get started" until it's done or hidden, then your AI apps. */
function SidebarCard() {
  const { address } = useConnection();
  const session = useWalletSession();
  const trial = useQuery({ ...trialQuery(), enabled: session.signedIn });
  const wallet = useQuery({
    ...walletQuery(address),
    enabled: Boolean(address),
  });
  const telegram = useQuery({ ...telegramQuery(address, false), enabled: Boolean(address) && session.signedIn });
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
    // The free bill is a step only while it's on offer (or already taken); a closed offer isn't "done".
    ...(trial.data?.open || trial.data?.used
      ? [{ label: "Your first bill, on us", done: Boolean(trial.data?.used), href: "/app/try" as string | null }]
      : []),
    { label: "Add QIE to your wallet", done: hasQie, href: "/app" as string | null },
    ...(telegram.data?.configured
      ? [{ label: "Get receipts on Telegram", done: Boolean(telegram.data.linked), href: "/app/account?tab=notifications" as string | null }]
      : []),
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (dismissed || doneCount === steps.length) return <AiAppsCard />;
  return (
    <GetStarted
      steps={steps}
      doneCount={doneCount}
      onDismiss={() => {
        setDismissed(true);
        try {
          localStorage.setItem(GET_STARTED_KEY, "1");
        } catch {
          // Not remembered this time.
        }
      }}
    />
  );
}

const AI_PROMPTS = ["Buy ₦500 MTN airtime for 0803…", "Pay my IKEDC prepaid meter ₦5,000", "Renew my DStv Compact", "Send a WAEC PIN to my sister"];
const AI_MARKS = ["/logos/claude.svg", "/logos/openai.svg", "/logos/mcp.svg"];

/** Pay from your AI: the apps, one real request typing itself, and the way to set it up (the AI apps page). */
function AiAppsCard() {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setI((n) => (n + 1) % AI_PROMPTS.length), 3600);
    return () => clearInterval(t);
  }, [reduce]);
  return (
    <Link href="/app/ai" className="group block rounded-2xl bg-white/[0.06] p-4 transition-colors hover:bg-white/10">
      <span className="flex items-center justify-between">
        <span className="flex -space-x-1.5">
          {AI_MARKS.map((logo) => (
            // eslint-disable-next-line @next/next/no-img-element -- local marks
            <img key={logo} src={logo} alt="" width={28} height={28} className="size-7 rounded-lg bg-white p-1.5 ring-2 ring-ink" />
          ))}
        </span>
        <ArrowUpRight className="size-4 text-ink-foreground/50 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
      </span>
      <span className="mt-3 block text-sm font-semibold">Pay from your AI</span>
      <span className="mt-2 block h-[38px] overflow-hidden rounded-xl bg-black/30 px-3 py-2.5 font-mono text-[11.5px] text-ink-foreground/80">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={i}
            className="block truncate"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25 }}
          >
            {AI_PROMPTS[i]}
            <span className="ml-0.5 inline-block h-3 w-1.5 translate-y-0.5 animate-pulse bg-live" />
          </motion.span>
        </AnimatePresence>
      </span>
      <span className="mt-2 block text-xs text-ink-foreground/55">Claude, ChatGPT, Claude Code, Codex</span>
    </Link>
  );
}

function GetStarted({
  steps,
  doneCount,
  onDismiss,
}: {
  steps: { label: string; done: boolean; href: string | null }[];
  doneCount: number;
  onDismiss: () => void;
}) {
  return (
    <section className="rounded-2xl bg-white/[0.06] p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Get started</p>
        <span className="flex items-center gap-1">
          <span className="font-mono text-[11px] text-ink-foreground/60">
            {doneCount}/{steps.length}
          </span>
          <button
            type="button"
            aria-label="Hide Get started"
            onClick={onDismiss}
            className="grid size-6 place-items-center rounded-full text-ink-foreground/60 hover:bg-white/10"
          >
            <X className="size-3.5" />
          </button>
        </span>
      </div>
      <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-live transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ul className="mt-3 space-y-2">
        {steps.map((step) => {
          const body = (
            <span className={cn("flex items-center gap-2.5 text-sm", step.done ? "text-ink-foreground/45 line-through" : "font-medium")}>
              <span className={cn("grid size-4 shrink-0 place-items-center rounded-full", step.done ? "bg-live" : "ring-1 ring-white/30")}>
                {step.done ? <Check className="size-3 text-white" /> : null}
              </span>
              {step.label}
            </span>
          );
          return (
            <li key={step.label}>
              {step.href && !step.done ? (
                <Link href={step.href} className="hover:underline">
                  {body}
                </Link>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ── Phone top bar and dock ───────────────────────────────────────────────────────────────────────

function TopBar() {
  const { address } = useConnection();
  return (
    <header className="sticky top-0 z-30 flex items-center gap-2 bg-background/85 px-4 pb-2 pt-[max(env(safe-area-inset-top),0.75rem)] backdrop-blur-md lg:hidden print:hidden">
      <Link href="/app" aria-label="Todoku home">
        <Wordmark />
      </Link>
      <ModeChip />
      {address ? (
        <div className="ml-auto">
          <AccountMenu side="bottom" align="end">
            <button type="button" aria-label="Account" className="rounded-full ring-1 ring-border">
              <AddressAvatar address={address} className="size-9" />
            </button>
          </AccountMenu>
        </div>
      ) : null}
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
        <div className="flex h-[62px] items-center gap-1 rounded-full bg-ink px-2 text-ink-foreground shadow-[0_18px_40px_-18px_rgb(22_22_23/0.6)]">
          {DOCK.map((place) => (
            <DockLink key={place.href} place={place} active={active === place.href} />
          ))}
          <button
            type="button"
            onClick={() => setMore(true)}
            aria-label="More places"
            className={cn(
              "relative grid h-12 w-14 place-items-center rounded-full",
              inMore ? "bg-ink-foreground text-ink" : "text-ink-foreground/65",
            )}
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
                className={cn(
                  "flex h-24 flex-col justify-between rounded-3xl p-4 text-[15px] font-semibold",
                  active === place.href ? "bg-ink text-ink-foreground" : "bg-wash",
                )}
              >
                <Icon className="size-5" />
                {place.label}
              </Link>
            );
          })}
          <Link
            href="/docs"
            onClick={() => setMore(false)}
            className="flex h-24 flex-col justify-between rounded-3xl bg-wash p-4 text-[15px] font-semibold"
          >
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
      {active ? <motion.span layoutId="dock-pill" transition={PILL} className="absolute inset-0 rounded-full bg-ink-foreground" /> : null}
      <span className={cn("relative flex items-center gap-1.5 text-sm font-semibold", active ? "text-ink" : "text-ink-foreground/65")}>
        <Icon className="size-5" />
        {active ? place.label.split(" ")[0] : null}
      </span>
    </Link>
  );
}

// ── The account menu ─────────────────────────────────────────────────────────────────────────────

function AccountMenu({ children, side, align }: { children: ReactNode; side: "top" | "bottom"; align: "start" | "end" }) {
  const { address } = useConnection();
  const session = useWalletSession();
  const { openReceive } = useShell();
  const { resolvedTheme, setTheme } = useTheme();
  const [copied, setCopied] = useState(false);
  if (!address) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} side={side} className="min-w-60 rounded-2xl p-1.5">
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
      title={
        isTestnet ? undefined : "Bills go through VTpass’s test system until live access opens. Your QIE and the escrow are real, on QIE mainnet."
      }
      className="rounded-full bg-butter px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-foreground"
    >
      {isTestnet ? "Testnet" : "Test bills"}
    </span>
  );
}

/** Light or dark, one tap from anywhere in the app (also in the account menu and Settings). */
function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useHydrated();
  const dark = mounted && resolvedTheme === "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      title={dark ? "Light theme" : "Dark theme"}
      className="grid size-8 place-items-center rounded-full text-ink-foreground/70 transition-colors hover:bg-white/10 hover:text-ink-foreground"
    >
      {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}
