"use client";

import { Gift, Home, Plus, ReceiptText, UserRound } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { useSwitchChain } from "wagmi";

import { useConnection } from "@/hooks/use-connection";
import { useTestMode } from "@/hooks/use-test-mode";
import { Wordmark } from "@/components/site/wordmark";
import { Button } from "@/components/ui/button";
import { appChain, isTestnet } from "@/lib/network";
import { cn } from "@/lib/utils";

import { ConnectSheetProvider, useConnectSheet } from "./connect-sheet";
import { AddressAvatar, IdentityBadges, IdentityName } from "./identity";

/**
 * The app frame: header (wordmark, network chip, wallet), the wrong-network banner, the page, and the tabs.
 * Phones get a floating tab bar under the thumb; on desktop the tabs move into the header as one pill group.
 */

const TABS = [
  { href: "/app", label: "Home", icon: Home },
  { href: "/app/orders", label: "Orders", icon: ReceiptText },
  { href: "/app/rewards", label: "Rewards", icon: Gift },
  { href: "/app/get-qie", label: "Get QIE", icon: Plus },
  { href: "/app/account", label: "Account", icon: UserRound },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/app" ? pathname === "/app" : pathname.startsWith(href);
}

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

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ConnectSheetProvider>
      <div className="flex min-h-dvh w-full flex-col">
        <Header />
        <NetworkBanner />
        {/* Pages sit in a phone-width column by default; a page whose root carries data-wide (Home, the agent
            dashboard) spreads across the desktop frame instead. */}
        {/* :where() keeps the default at zero specificity, so a page's own narrower width (receipts, storefronts) wins. */}
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 outline-none px-4 pb-4 pt-3 sm:px-6 lg:pb-16 print:p-0 [:where(&>:not([data-wide]))]:mx-auto [:where(&>:not([data-wide]))]:max-w-2xl">
          {children}
        </main>
        {/* The URL is only known at request time on dynamic pages; the nav streams in after the frame. */}
        <Suspense fallback={<BottomNavFrame pathname={null} />}>
          <BottomNav />
        </Suspense>
      </div>
    </ConnectSheetProvider>
  );
}

function Header() {
  return (
    <header className="sticky top-0 z-30 bg-background/80 backdrop-blur-md print:hidden">
      <div className="relative mx-auto flex max-w-6xl items-center gap-3 px-4 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)] sm:px-6">
        <Link href="/app" aria-label="Todoku home" className="flex items-center gap-2.5">
          <Wordmark />
          <ModeChip />
        </Link>
        <Suspense fallback={<DesktopNavFrame pathname={null} />}>
          <DesktopNav />
        </Suspense>
        <div className="ml-auto">
          <WalletButton />
        </div>
      </div>
    </header>
  );
}

/** Testnet builds say so; mainnet says "Test mode" while bills run on VTpass's test system (the server decides). */
function ModeChip() {
  const testMode = useTestMode();
  if (!isTestnet && !testMode) return null;
  return (
    <span
      title={isTestnet ? undefined : "Bills go through VTpass’s test system until live access opens. Your QIE and the escrow are real, on QIE mainnet."}
      className="rounded-full bg-butter px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em]"
    >
      {isTestnet ? "Testnet" : "Test mode"}
    </span>
  );
}

function DesktopNav() {
  return <DesktopNavFrame pathname={usePathname()} />;
}

/** Desktop: the tabs as one pill group in the middle of the header (Nubo's pill nav). */
function DesktopNavFrame({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Main" className="absolute left-1/2 hidden -translate-x-1/2 lg:block">
      <ul className="flex items-center gap-0.5 rounded-full border border-border bg-card p-1">
        {TABS.map((tab) => {
          const active = pathname !== null && isActive(pathname, tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative block whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors",
                  active ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {active ? (
                  <motion.span
                    layoutId="desk-tab"
                    className="absolute inset-0 rounded-full bg-primary"
                    transition={{ type: "spring", bounce: 0.18, duration: 0.45 }}
                  />
                ) : null}
                <span className="relative">{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function WalletButton() {
  const { address, status } = useConnection();
  const { open } = useConnectSheet();

  if (status === "connected" && address) {
    return (
      <Link
        href="/app/account"
        className="flex items-center gap-2 rounded-full border border-border bg-card py-1 pl-1 pr-3 text-sm font-semibold transition-colors hover:bg-muted"
      >
        <AddressAvatar address={address} className="size-7" />
        <IdentityName address={address} className="max-w-[9rem] truncate" />
        <IdentityBadges address={address} />
      </Link>
    );
  }
  return (
    <Button size="sm" onClick={open} disabled={status === "connecting" || status === "reconnecting"}>
      {status === "connecting" || status === "reconnecting" ? "Connecting…" : "Connect"}
    </Button>
  );
}

function NetworkBanner() {
  const { status, chainId } = useConnection();
  const { switchChain, isPending, error } = useSwitchChain();
  if (status !== "connected" || chainId === appChain.id) return null;

  const hiddenTestnet = isTestnet && error && (error as { code?: number }).code === 4902;
  return (
    <div className="mx-auto mb-2 flex w-[calc(100%-2rem)] max-w-2xl flex-wrap items-center gap-3 rounded-2xl bg-warning px-4 py-3 text-sm text-warning-foreground print:hidden">
      <span className="flex-1 font-medium">
        {hiddenTestnet
          ? "Turn on testnets in QIE Wallet settings, then switch."
          : `Your wallet is on another network. Todoku runs on ${appChain.name}.`}
      </span>
      <Button size="sm" onClick={() => switchChain({ chainId: appChain.id })} disabled={isPending}>
        {isPending ? "Switching…" : `Switch to ${isTestnet ? "QIE Testnet" : "QIE"}`}
      </Button>
    </div>
  );
}

function BottomNav() {
  const pathname = usePathname();
  // Checkout and order screens hide the tab bar: the Pay button owns the bottom, the order page has its own close.
  if (isFocused(pathname)) return null;
  return <BottomNavFrame pathname={pathname} />;
}

/**
 * Phones: a floating ink pill under the thumb: every tab is an icon, and the one you're on opens into a paper pill with its name.
 */
const MotionLink = motion.create(Link);
const PILL_SPRING = { type: "spring", stiffness: 350, damping: 32 } as const;

function BottomNavFrame({ pathname }: { pathname: string | null }) {
  return (
    <>
      {/* Room under the page for the floating bar, so the last card isn't hidden behind it. */}
      <div aria-hidden className="h-28 lg:hidden print:hidden" />
      <nav
        aria-label="Main"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[max(env(safe-area-inset-bottom),0.875rem)] lg:hidden print:hidden"
      >
        <ul className="pointer-events-auto flex items-center gap-1 rounded-full bg-ink p-1.5 text-ink-foreground shadow-[0_18px_40px_-14px_rgb(22_22_23/0.6)] ring-1 ring-white/10">
          {TABS.map((tab) => {
            const active = pathname !== null && isActive(pathname, tab.href);
            const Icon = tab.icon;
            return (
              // The pill grows to show its name with a layout animation (transforms, not width), and its neighbours
              // slide along; reduced motion makes it a plain swap.
              <motion.li key={tab.href} layout="position" transition={PILL_SPRING}>
                <MotionLink
                  layout
                  transition={PILL_SPRING}
                  href={tab.href}
                  aria-label={tab.label}
                  aria-current={active ? "page" : undefined}
                  style={{ borderRadius: 999 }}
                  className={cn(
                    "flex h-11 min-w-11 items-center justify-center px-3 transition-colors duration-200",
                    active ? "bg-ink-foreground text-ink" : "text-ink-foreground/60 hover:text-ink-foreground",
                  )}
                >
                  <motion.span layout="position" transition={PILL_SPRING} className="grid place-items-center">
                    <Icon className="size-5 shrink-0" strokeWidth={active ? 2.25 : 2} />
                  </motion.span>
                  {active ? (
                    <motion.span
                      layout="position"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ ...PILL_SPRING, opacity: { duration: 0.18, delay: 0.06 } }}
                      className="ml-2 whitespace-nowrap text-sm font-semibold"
                    >
                      {tab.label}
                    </motion.span>
                  ) : null}
                </MotionLink>
              </motion.li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
