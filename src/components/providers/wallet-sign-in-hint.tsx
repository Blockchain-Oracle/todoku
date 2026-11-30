"use client";

import { useModalStatus, usePrivy, useWallets } from "@privy-io/react-auth";
import { useEffect } from "react";
import { toast } from "sonner";

/**
 * Signing in with a phone wallet is two steps in the wallet: approve the connection, then a "sign in to Todoku"
 * signature a few seconds later. Privy's window shows "Sign to verify… Connecting" until that signature comes back,
 * with no timeout and no hint, and on a phone the request only appears while the wallet app is open. So when a phone
 * wallet (WalletConnect) is connected but sign-in still hasn't finished, say where the request is waiting.
 */

const HINT_ID = "wallet-sign-in-hint";
/** Privy asks for the signature about six seconds after the wallet approves the connection. */
const WAIT_MS = 10_000;

export function WalletSignInHint() {
  const { ready, authenticated } = usePrivy();
  const { isOpen } = useModalStatus();
  const { wallets } = useWallets();
  const phone = wallets.find((wallet) => wallet.connectorType === "wallet_connect_v2");
  const name = phone?.meta?.name || "your wallet";
  const waiting = ready && !authenticated && isOpen && Boolean(phone);

  useEffect(() => {
    if (!waiting) {
      toast.dismiss(HINT_ID);
      return;
    }
    const timer = setTimeout(() => {
      toast.info(`Approve the sign-in in ${name}`, {
        id: HINT_ID,
        duration: Number.POSITIVE_INFINITY,
        description: `${name} on your phone is asking you to sign in to Todoku. No fee, nothing moves. Open ${name} and approve it. Don’t see it? Close ${name} completely and open it again: the request shows up.`,
      });
    }, WAIT_MS);
    return () => clearTimeout(timer);
  }, [waiting, name]);

  return null;
}
