import type { Metadata } from "next";

import { ActivityList } from "@/features/activity/activity-list";

export const metadata: Metadata = { title: "Activity", robots: { index: false } };

/** This wallet's transfers, newest first, read from the server's record so any browser sees them. */
export default function ActivityPage() {
  return (
    <section className="wrap flex max-w-3xl flex-col gap-6 py-10 lg:py-14">
      <div className="flex flex-col gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">/ Activity</p>
        <h1 className="font-display text-[2.6rem] font-bold leading-[0.95] tracking-[-0.045em] sm:text-6xl">
          Your transfers, <span className="text-second">kept.</span>
        </h1>
      </div>
      <ActivityList />
    </section>
  );
}
