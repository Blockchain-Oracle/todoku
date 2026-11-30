import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { Wordmark } from "@/components/site/wordmark";
import { GITHUB_URL } from "@/config/site-links";

/** The docs' top bar: the Todoku wordmark, a link back to the site, GitHub, and one filled action into the app. */
export function docsOptions(): BaseLayoutProps {
  return {
    // Fumadocs draws the GitHub mark in the top bar for this.
    githubUrl: GITHUB_URL,
    nav: {
      title: (
        <span className="inline-flex items-baseline gap-2">
          <Wordmark className="text-[1.3rem]" />
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Docs</span>
        </span>
      ),
      url: "/docs/guide",
    },
    links: [
      { text: "Pay bills", url: "/#pay", on: "menu" },
      { text: "Bridge", url: "https://bridge.todokupay.xyz", on: "menu", external: true },
      { text: "AI apps", url: "/#ai", on: "menu" },
      { text: "Scorecard", url: "/scorecard", on: "menu" },
      { text: "Todoku home", url: "/", on: "menu" },
      {
        type: "custom",
        on: "nav",
        children: (
          <Link
            href="/app"
            className="inline-flex h-9 items-center gap-1 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            Open Todoku <ArrowUpRight className="size-4" />
          </Link>
        ),
      },
      { text: "Open Todoku", url: "/app", on: "menu" },
    ],
  };
}
