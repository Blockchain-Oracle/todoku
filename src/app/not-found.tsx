import { ArrowRight, Compass } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { StatePage } from "@/components/site/state-page";
import { Wordmark } from "@/components/site/wordmark";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

/** Any address nothing answers: say so plainly and offer the ways on. */
export default function NotFound() {
  return (
    <>
      <header className="wrap flex h-16 items-center">
        <Link href="/" aria-label="Todoku home" className="flex min-h-11 items-center">
          <Wordmark />
        </Link>
      </header>
      <main id="main" tabIndex={-1} className="flex flex-1 items-center outline-none">
        <StatePage
          icon={Compass}
          title="There’s nothing at this address"
          actions={
            <>
              <Button asChild size="lg">
                <Link href="/app">
                  Pay a bill <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/">Go to the home page</Link>
              </Button>
            </>
          }
          note={
            <>
              Looking for a receipt or an order? Open it from{" "}
              <Link href="/app/orders" className="font-semibold text-foreground underline-offset-4 hover:underline">
                your orders
              </Link>
              .
            </>
          }
        >
          The link may be old or mistyped. Your orders and money are not affected.
        </StatePage>
      </main>
    </>
  );
}
