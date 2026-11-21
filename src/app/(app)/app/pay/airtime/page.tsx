import type { Metadata } from "next";

import { PayFlow } from "@/components/app/pay/pay-flow";

export const metadata: Metadata = { title: "Buy airtime" };

export default function AirtimePage() {
  return <PayFlow kind="airtime" />;
}
