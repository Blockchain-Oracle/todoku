import type { Metadata } from "next";

import { TvFlow } from "@/components/app/pay/tv-flow";

export const metadata: Metadata = { title: "Pay for TV" };

export default function Page() {
  return <TvFlow />;
}
