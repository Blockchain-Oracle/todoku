import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";

/**
 * The frame for public pages (scorecard now, landing and docs links later): wordmark, the way into the app, and
 * a quiet footer. No wallet code is loaded here.
 */
export function SiteFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-4 px-4 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)]">
          <Link href="/" className="font-display text-2xl font-extrabold tracking-tight">
            todoku
          </Link>
          <nav className="hidden items-center gap-1 text-sm font-semibold sm:flex">
            <Link href="/scorecard" className="rounded-full px-3 py-1.5 text-muted-foreground hover:text-foreground">
              Scorecard
            </Link>
          </nav>
          <Button asChild size="sm" className="ml-auto">
            <Link href="/app">
              Open the app <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-6 text-sm text-muted-foreground">
          <span className="font-display font-extrabold text-foreground">todoku</span>
          <span>Bills paid in QIE. Delivered, or your money back.</span>
          <Link href="/scorecard" className="ml-auto hover:text-foreground">
            Scorecard
          </Link>
          <Link href="/app" className="hover:text-foreground">
            App
          </Link>
        </div>
      </footer>
    </div>
  );
}
