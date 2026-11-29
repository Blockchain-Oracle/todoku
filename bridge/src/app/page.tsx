import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { BridgeCard } from "@/features/card/bridge-card";
import { LaneStrip } from "@/features/status/lane-strip";

/** One column, the card in the middle (the Uniswap interface's layout): the line above it, QIE's lanes under it. */
export default function Home() {
  return (
    <section className="wrap flex flex-1 flex-col items-center gap-8 py-10 lg:gap-10 lg:py-16">
      <div className="flex max-w-2xl flex-col items-center gap-3 text-center">
        <h1 className="font-display text-[2.6rem] font-bold leading-[0.95] tracking-[-0.045em] text-balance sm:text-6xl">
          Any chain to QIE. <span className="text-second">Gas included.</span>
        </h1>
        <p className="text-lg text-muted-foreground">No sign-in, no fee from us.</p>
      </div>
      <div className="w-full max-w-[30rem]">
        <BridgeCard />
      </div>
      <Suspense fallback={<Skeleton className="h-4 w-80" />}>
        <LaneStrip />
      </Suspense>
    </section>
  );
}
