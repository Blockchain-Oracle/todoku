import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { ThemeToggle } from "@/components/site/theme-toggle";
import { Wordmark } from "@/components/site/wordmark";

const LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#live", label: "Live" },
  { href: "#faq", label: "FAQ" },
] as const;

/** The landing's floating pill: the mark, three anchors, the theme, and Open app (the card at /app). */
export function LandingNav() {
  return (
    <header className="sticky top-0 z-40 px-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
      <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 rounded-full border border-border bg-card/85 pl-5 pr-1.5 shadow-[0_12px_32px_-20px_rgba(22,22,23,0.35)] backdrop-blur-xl">
        <Link href="/" aria-label="Todoku Bridge home" className="shrink-0 rounded-full">
          <Wordmark className="text-[1.2rem] sm:text-[1.3rem]" />
        </Link>
        <nav aria-label="Sections" className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="rounded-full px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
              {l.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Link
            href="/app"
            className="group inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-transform active:scale-[0.97]"
          >
            Open app
            <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>
    </header>
  );
}
