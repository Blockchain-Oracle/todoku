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
    <section className="wrap flex flex-col gap-6 py-12">
      <h1 className="font-display text-3xl font-bold tracking-[-0.04em]">Transfer</h1>
      <Suspense fallback={<Skeleton className="h-72 w-full rounded-[28px]" />}>
        <Track params={params} />
      </Suspense>
    </section>
  );
}
