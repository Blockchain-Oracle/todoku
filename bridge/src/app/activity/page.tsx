import type { Metadata } from "next";

import { ActivityList } from "@/features/activity/activity-list";

export const metadata: Metadata = { title: "Activity", robots: { index: false } };

/** This wallet's transfers, newest first, read from the server's record so any browser sees them. */
export default function ActivityPage() {
  return (
    <section className="wrap flex w-full max-w-2xl flex-col gap-6 py-10 lg:py-14">
      <h1 className="font-display text-3xl font-bold tracking-[-0.04em]">Activity</h1>
      <ActivityList />
    </section>
  );
}
