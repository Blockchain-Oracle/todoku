import Link from "next/link";

import { clientEnv } from "@/config/env";

import { Wordmark } from "./wordmark";

/** The bridge's top bar: the mark on the left, the way back to Todoku on the right. Later stages add Activity, Explorer, Status and the wallet chip. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background pt-[env(safe-area-inset-top)]">
      <div className="wrap flex h-16 items-center justify-between gap-4">
        <Link href="/" aria-label="Todoku Bridge home" className="rounded-full focus-visible:outline-2">
          <Wordmark />
        </Link>
        <a
          href={clientEnv.NEXT_PUBLIC_TODOKU_URL}
          className="hit-44 inline-flex items-center rounded-full px-3 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          Pay bills with QIE
        </a>
      </div>
    </header>
  );
}
