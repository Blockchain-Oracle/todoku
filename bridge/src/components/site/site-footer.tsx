import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { clientEnv } from "@/config/env";

import { ThemeToggle } from "./theme-toggle";

/** GitHub's mark (lucide 1.x has no brand icons). */
function GitHubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="currentColor">
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}

const external = "inline-flex items-center gap-1 hover:text-foreground";

/** Built on QIE, and plain about who runs what: the lanes are QIE's own bridge; Todoku holds no funds. */
export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border">
      <div className="wrap flex flex-col gap-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>Moves through QIE&apos;s own bridge, Relay and QIEDEX. Todoku never holds your money and takes no fee.</p>
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="sm:hidden">
            <ThemeToggle />
          </span>
          <Link className="hover:text-foreground" href="/explorer">
            Explorer
          </Link>
          <a className={external} href={clientEnv.NEXT_PUBLIC_TODOKU_URL} target="_blank" rel="noreferrer">
            Todoku <ArrowUpRight aria-hidden className="size-3.5" />
          </a>
          <a className={external} href={`${clientEnv.NEXT_PUBLIC_TODOKU_URL}/docs`} target="_blank" rel="noreferrer">
            Docs <ArrowUpRight aria-hidden className="size-3.5" />
          </a>
          <a
            className="inline-flex size-9 items-center justify-center rounded-full text-foreground/70 transition-colors hover:bg-secondary hover:text-foreground"
            href="https://github.com/Blockchain-Oracle/todoku"
            target="_blank"
            rel="noreferrer"
            aria-label="Todoku on GitHub"
          >
            <GitHubMark className="size-5" />
          </a>
        </nav>
      </div>
    </footer>
  );
}
