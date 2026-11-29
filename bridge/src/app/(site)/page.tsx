import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { Faq } from "@/features/landing/faq";
import { Hero } from "@/features/landing/hero";
import { Live } from "@/features/landing/live";
import { BothWays, FinalCta, HowItWorks, Why } from "@/features/landing/sections";
import { landingData } from "@/server/landing";

export const metadata: Metadata = {
  title: { absolute: "Todoku Bridge · Bridge to QIE, and back" },
  description: "Bring any coin from ten chains (Ethereum, Base, BNB Chain, Solana, Tron, TON and more) into QIE as the token you choose, take it back out, or swap on QIE. No sign-in, no fee from Todoku.",
};

/** Everything that reads live data (a quote, the explorer's records) renders per request, after the shell. */
async function LivePage() {
  await connection();
  const data = await landingData();
  return (
    <>
      <Hero data={data} />
      <Why />
      <HowItWorks sample={data.sample} />
      <Live data={data} />
      <BothWays />
      <Faq />
      <FinalCta />
    </>
  );
}

function LandingSkeleton() {
  return (
    <div className="wrap flex flex-col items-center gap-6 py-20">
      <Skeleton className="h-8 w-64 rounded-full" />
      <Skeleton className="h-40 w-full max-w-3xl rounded-3xl" />
      <Skeleton className="h-[30rem] w-full max-w-md rounded-[2rem]" />
    </div>
  );
}

/** The landing page: what the bridge does, the app playing a live quote, how, live numbers, both ways, FAQ. */
export default function LandingPage() {
  return (
    <Suspense fallback={<LandingSkeleton />}>
      <LivePage />
    </Suspense>
  );
}
