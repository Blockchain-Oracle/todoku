import type { Metadata } from "next";

import { BatchScreen } from "@/components/app/agent/batch-screen";

export const metadata: Metadata = { title: "Bulk sale" };

export default async function BatchPage({ params }: { params: Promise<{ batchId: string }> }) {
  const { batchId } = await params;
  return <BatchScreen batchId={batchId} />;
}
