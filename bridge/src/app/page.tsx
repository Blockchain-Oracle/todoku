import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { BridgeCard } from "@/features/card/bridge-card";
import { LaneStrip } from "@/features/status/lane-strip";

export default function Home() {
  return (
    <section className="wrap grid flex-1 grid-cols-[minmax(0,1fr)] items-center gap-10 py-12 lg:grid-cols-[minmax(0,1fr)_30rem] lg:gap-16 lg:py-20">
      <div className="flex flex-col gap-8">
        <h1 className="font-display text-5xl font-bold leading-[0.95] tracking-[-0.045em] text-balance sm:text-7xl">
          Any chain to QIE. <span className="text-second">Gas included.</span>
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground">And back out. No sign-in, no fee from us.</p>
        <Suspense fallback={<Skeleton className="h-4 w-80" />}>
          <LaneStrip />
        </Suspense>
      </div>
      <BridgeCard />
    </section>
  );
}
