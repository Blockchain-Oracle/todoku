"use client";

import Link from "next/link";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";

/** Something on this page broke: say so, keep money facts straight, and offer a retry and a way out. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main id="main" className="wrap flex flex-1 flex-col items-start justify-center gap-5 py-20">
      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">/ Error</p>
      <h1 className="font-display text-[2.6rem] font-bold leading-[0.95] tracking-[-0.045em] sm:text-6xl">
        This page <span className="text-second">tripped.</span>
      </h1>
      <p className="max-w-[48ch] text-muted-foreground">Nothing moved because of it: any transfer you started keeps going, and Activity shows it on any device.</p>
      <div className="flex flex-wrap gap-2">
        <Button className="h-12 rounded-full px-6" onClick={reset}>
          Try again
        </Button>
        <Button asChild variant="secondary" className="h-12 rounded-full px-6">
          <Link href="/activity">Activity</Link>
        </Button>
      </div>
    </main>
  );
}
