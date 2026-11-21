import type { Metadata } from "next";

import { OpsScreen } from "@/components/app/ops/ops-screen";

export const metadata: Metadata = { title: "Operations", robots: { index: false } };

export default function OpsPage() {
  return <OpsScreen />;
}
