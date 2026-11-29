import type { Metadata } from "next";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { TrackView } from "@/features/track/track-view";

export const metadata: Metadata = { title: "Transfer" };

async function Track({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TrackView id={id} />;
}

/** One transfer, shareable: the same timeline as the review modal, read from the server's record. */
export default function TransferPage({ params }: PageProps<"/t/[id]">) {
  return (
    <section className="wrap flex max-w-3xl flex-col gap-5 py-10 lg:py-14">
      <a href="/explorer" className="w-fit font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground hover:text-foreground">
        / Explorer / Transfer
      </a>
      <Suspense fallback={<Skeleton className="h-72 w-full rounded-[28px]" />}>
        <Track params={params} />
      </Suspense>
    </section>
  );
}
