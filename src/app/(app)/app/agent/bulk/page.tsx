import type { Metadata } from "next";

import { BulkSaleScreen } from "@/components/app/agent/bulk-sale";

export const metadata: Metadata = { title: "Bulk sale" };

export default function BulkSalePage() {
  return <BulkSaleScreen />;
}
