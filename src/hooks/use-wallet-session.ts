"use client";

import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { createSiweMessage } from "viem/siwe";
import { useSignMessage } from "wagmi";

import { useConnection } from "@/hooks/use-connection";
import { appChain } from "@/lib/network";

import { txErrorCopy } from "./use-tx-flow";

/**
 * Signing in with the wallet (SIWE): one signature, no transaction and no fee. Used where something must stay
 * private to the payer (tokens, history, support) and for the operator console.
 */

interface SessionResponse {
  address: string | null;
  isOperator: boolean;
}

export const sessionQuery = () =>
  queryOptions({
    queryKey: ["session"],
    queryFn: async (): Promise<SessionResponse> => {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      if (!response.ok) throw new Error("session_unavailable");
      return response.json();
    },
    staleTime: 60_000,
  });

export function useWalletSession() {
  const { address } = useConnection();
  const { signMessageAsync } = useSignMessage();
  const queryClient = useQueryClient();
  const session = useQuery(sessionQuery());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signedInAs = session.data?.address ?? null;
  const signedIn = Boolean(address && signedInAs && signedInAs.toLowerCase() === address.toLowerCase());

  const signIn = useCallback(async (): Promise<boolean> => {
    if (!address) return false;
    setError(null);
    setPending(true);
    try {
      const { nonce } = (await (await fetch("/api/auth/nonce", { cache: "no-store" })).json()) as { nonce: string };
      const message = createSiweMessage({
        address,
        chainId: appChain.id,
        domain: window.location.host,
        uri: window.location.origin,
        nonce,
        version: "1",
        issuedAt: new Date(),
        statement: "Sign in to Todoku. This only proves the wallet is yours; it doesn’t move any money.",
      });
      const signature = await signMessageAsync({ message });
      const response = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, signature }),
      });
      if (!response.ok) throw new Error("Sign-in was refused");
      await queryClient.invalidateQueries({ queryKey: ["session"] });
      return true;
    } catch (e) {
      setError(e instanceof Error && e.message === "Sign-in was refused" ? "Sign-in failed. Try again." : txErrorCopy(e));
      return false;
    } finally {
      setPending(false);
    }
  }, [address, queryClient, signMessageAsync]);

  const signOut = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    await queryClient.invalidateQueries({ queryKey: ["session"] });
  }, [queryClient]);

  return {
    signedIn,
    isOperator: signedIn && Boolean(session.data?.isOperator),
    loading: session.isPending,
    signIn,
    signOut,
    pending,
    error,
  };
}
