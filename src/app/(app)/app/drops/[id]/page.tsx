import type { Metadata } from "next";

import { DropDashboard } from "@/components/app/drops/drop-dashboard";

export const metadata: Metadata = { title: "Your drop" };

export default async function DropDashboardPage({ params }: { params: Promise<{ id: string }> }) {
  return <DropDashboard id={(await params).id} />;
}
