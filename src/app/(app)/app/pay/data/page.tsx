import type { Metadata } from "next";

import { PayFlow } from "@/components/app/pay/pay-flow";

export const metadata: Metadata = { title: "Buy data" };

export default function DataPage() {
  return <PayFlow kind="data" />;
}
