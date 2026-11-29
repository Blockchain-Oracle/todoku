import type { Metadata } from "next";

import { WalletScreen } from "@/components/app/wallet-screen";

export const metadata: Metadata = { title: "Wallet" };

/** The app opens on your wallet (Abu, 29 Nov): what you hold, your free first bill, and what's on its way. */
export default function AppHomePage() {
  return <WalletScreen />;
}
