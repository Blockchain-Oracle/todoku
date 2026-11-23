"use client";

import { Gift, Home, Plus, ReceiptText, UserRound } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { useConnection, useSwitchChain } from "wagmi";

import { Button } from "@/components/ui/button";
import { appChain, isTestnet } from "@/lib/network";

import { ConnectSheetProvider, useConnectSheet } from "./connect-sheet";
import { AddressAvatar, IdentityBadges, IdentityName } from "./identity";

/**
 * The app frame: header (wordmark, network chip, wallet), the wrong-network banner, the page, and the tab bar.
 * Mobile-first: one centred column; the tab bar sits under the thumb on phones and moves into the header on desktop.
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
    pathname.startsWith("/app/agent/print")
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ConnectSheetProvider>
      <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col">
        <Header />
        <NetworkBanner />
        <main className="flex-1 px-4 pb-4 pt-2 md:pb-12 print:p-0">{children}</main>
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
    <header className="sticky top-0 z-30 flex items-center gap-3 bg-background/85 px-4 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)] backdrop-blur-md print:hidden">
      <Link href="/app" className="flex items-center gap-2">
        <span className="font-display text-2xl font-extrabold tracking-tight">todoku</span>
        {isTestnet ? (
          <span className="rounded-full bg-warning px-2 py-0.5 text-xs font-semibold text-warning-foreground">Testnet</span>
        ) : null}
      </Link>
      <Suspense fallback={<DesktopNavFrame pathname={null} />}>
        <DesktopNav />
      </Suspense>
      <div className="ml-auto">
        <WalletButton />
      </div>
    </header>
  );
}

function DesktopNav() {
  return <DesktopNavFrame pathname={usePathname()} />;
}

function DesktopNavFrame({ pathname }: { pathname: string | null }) {
  return (
    <nav className="ml-4 hidden items-center gap-0.5 md:flex">
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${
            pathname && isActive(pathname, tab.href)
              ? "bg-secondary text-secondary-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {tab.label}
        </Link>
      ))}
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
    <div className="mx-4 mb-2 flex flex-wrap items-center gap-3 rounded-2xl bg-warning px-4 py-3 text-sm text-warning-foreground print:hidden">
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

function BottomNavFrame({ pathname }: { pathname: string | null }) {
  return (
    <>
      {/* Room under the page for the fixed bar, so the last card isn't hidden behind it. */}
      <div aria-hidden className="h-24 md:hidden print:hidden" />
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden print:hidden">
        <ul className="mx-auto flex max-w-2xl justify-around px-2 py-1.5">
          {TABS.map((tab) => {
            const active = pathname !== null && isActive(pathname, tab.href);
            const Icon = tab.icon;
            return (
              <li key={tab.href} className="flex-1">
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className="relative flex flex-col items-center gap-0.5 rounded-2xl py-1.5 text-xs font-semibold"
                >
                  {active ? (
                    <motion.span
                      layoutId="tab-active"
                      className="absolute inset-0 rounded-2xl bg-secondary"
                      transition={{ type: "spring", bounce: 0.2, duration: 0.4 }}
                    />
                  ) : null}
                  <Icon className={`relative size-5 ${active ? "text-secondary-foreground" : "text-muted-foreground"}`} />
                  <span className={`relative ${active ? "text-secondary-foreground" : "text-muted-foreground"}`}>
                    {tab.label}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
