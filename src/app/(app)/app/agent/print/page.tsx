import type { Metadata } from "next";
import { Suspense } from "react";

import { PrintScreen } from "@/components/app/agent/print-receipts";

export const metadata: Metadata = { title: "Print receipts", robots: { index: false } };

export default function PrintPage() {
  // The order ids come from the URL, read in the browser.
  return (
    <Suspense fallback={null}>
      <PrintScreen />
    </Suspense>
  );
}
