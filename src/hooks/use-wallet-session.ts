"use client";

import { useLogout, usePrivy } from "@privy-io/react-auth";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { useConnectSheet } from "@/components/app/connect-sheet";
import { useConnection } from "@/hooks/use-connection";
import { sessionQuery } from "@/hooks/session-query";

export { sessionQuery } from "@/hooks/session-query";

/**
 * The signed-in person (S1): connecting IS signing in. Privy proves the wallet (a passkey wallet it created, or a
 * wallet that signed its sign-in message) and `SessionSync` (app-providers.tsx) turns that into our session cookie.
 * `signIn` opens the sign-in sheet; there is no second "sign in with your wallet" step anywhere.
 */

export function useWalletSession() {
  const { address } = useConnection();
  const { ready, authenticated } = usePrivy();
  const { logout } = useLogout();
  const queryClient = useQueryClient();
  const session = useQuery(sessionQuery());
  const sheet = useConnectSheet();

  const signedInAs = session.data?.address ?? null;
  const signedIn = Boolean(address && signedInAs && signedInAs.toLowerCase() === address.toLowerCase());
  // Privy has signed the person in and the cookie is being written: a moment, not a question.
  const syncing = ready && authenticated && Boolean(address) && !signedIn;

  const signIn = useCallback(async (): Promise<boolean> => {
    sheet.open();
    return false;
  }, [sheet]);

  const signOut = useCallback(async () => {
    await logout().catch(() => undefined);
    await fetch("/api/auth/logout", { method: "POST" });
    // Nothing private outlives the sign-out (orders, rewards, saved numbers are keyed per wallet, but clear anyway).
    await queryClient.resetQueries();
  }, [logout, queryClient]);

  return {
    signedIn,
    isOperator: signedIn && Boolean(session.data?.isOperator),
    /** Still finding out who this is (Privy starting, the session loading, or the cookie being written). */
    loading: !ready || session.isPending || syncing,
    signIn,
    signOut,
    pending: syncing,
    error: null as string | null,
  };
}
