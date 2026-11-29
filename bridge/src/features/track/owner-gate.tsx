"use client";

import { lazy, type ReactNode, Suspense } from "react";

import { WithWallet } from "@/features/wallets/with-wallet";

const OwnerGateInner = lazy(() => import("./owner-gate-inner"));

/**
 * Is the connected wallet the one that sent this transfer? Renders `children(false)` for everyone until the wallet
 * layer loads, then `children(true)` only for the sender, so a shared link never offers to continue someone else's.
 */
export function OwnerGate({ user, children }: { user: string; children: (mine: boolean) => ReactNode }) {
  const anyone = children(false);
  return (
    <WithWallet fallback={anyone}>
      <Suspense fallback={anyone}>
        <OwnerGateInner user={user}>{children}</OwnerGateInner>
      </Suspense>
    </WithWallet>
  );
}
