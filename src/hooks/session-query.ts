import { queryOptions } from "@tanstack/react-query";

/** Who our server's session cookie says is signed in (set from Privy's sign-in by `/api/auth/privy`). */

export interface SessionResponse {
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
