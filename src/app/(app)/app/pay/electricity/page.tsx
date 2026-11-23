import type { Metadata } from "next";

import { ElectricityFlow } from "@/components/app/pay/electricity-flow";

export const metadata: Metadata = { title: "Pay for electricity" };

export default function Page() {
  return <ElectricityFlow />;
}
