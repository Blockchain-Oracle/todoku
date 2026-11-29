import Link from "next/link";

import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { Button } from "@/components/ui/button";

/** Hashi's lesson: a 404 that leads somewhere (the card, or everyone's transfers), in the site's own frame. */
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="wrap flex flex-1 flex-col items-start justify-center gap-5 py-20">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">/ 404</p>
        <h1 className="font-display text-[2.6rem] font-bold leading-[0.95] tracking-[-0.045em] sm:text-6xl">
          No bridge <span className="text-second">here.</span>
        </h1>
        <p className="max-w-[44ch] text-muted-foreground">That link doesn&apos;t lead to a page or a transfer. A transfer&apos;s own link starts with /t/.</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild className="h-12 rounded-full px-6">
            <Link href="/app">Open the app</Link>
          </Button>
          <Button asChild variant="secondary" className="h-12 rounded-full px-6">
            <Link href="/explorer">Every transfer</Link>
          </Button>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
