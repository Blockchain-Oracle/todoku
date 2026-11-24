"use client";

import { RotateCcw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

import { StatePage } from "@/components/site/state-page";
import { Button } from "@/components/ui/button";

/**
 * What an error boundary shows: what happened in plain words, that payments are safe (they live in the escrow, not in
 * this page), Try again, and a way home. The digest is the reference support can look up in the logs.
 */
export function ErrorState({ error, reset, home = "/" }: { error: Error & { digest?: string }; reset: () => void; home?: string }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <StatePage
      icon={TriangleAlert}
      title="This page didn’t load"
      actions={
        <>
          <Button size="lg" onClick={reset}>
            <RotateCcw className="size-4" /> Try again
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href={home}>{home === "/" ? "Go to the home page" : "Go to your home screen"}</Link>
          </Button>
        </>
      }
      note={error.digest ? <>Reference for support: <span className="font-mono">{error.digest}</span></> : null}
    >
      Something went wrong on our side. Any payment you made is safe: it waits in the escrow on QIE until the bill
      arrives or the money comes back.
    </StatePage>
  );
}
