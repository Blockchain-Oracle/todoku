import type { Metadata } from "next";

import { PayScreen } from "@/components/app/pay-screen";

export const metadata: Metadata = { title: "Pay a bill" };

/** Pay a bill: the five bills, and what helps you pay them. The price is checked with the provider first. */
export default function PayPage() {
  return <PayScreen />;
}
