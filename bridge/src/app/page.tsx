import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { LaneStrip } from "@/features/status/lane-strip";

export default function Home() {
  return (
    <section className="wrap flex flex-1 flex-col justify-center gap-10 py-16">
      <div className="max-w-3xl">
        <h1 className="font-display text-5xl font-bold leading-[0.95] tracking-[-0.045em] text-balance sm:text-7xl">
          Any chain to QIE. <span className="text-second">Gas included.</span>
        </h1>
        <p className="mt-5 max-w-xl text-lg text-muted-foreground">And back out. No sign-in, no fee from us.</p>
      </div>
      <Suspense fallback={<Skeleton className="h-4 w-80" />}>
        <LaneStrip />
      </Suspense>
    </section>
  );
}
