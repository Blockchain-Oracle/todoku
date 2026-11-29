"use client";

import { ChevronDown } from "lucide-react";

import { TokenLogo } from "@/components/ui/token-logo";
import { findChain } from "@/engine/chains";
import type { Token } from "@/engine/tokens";

/** The token button: the token with its chain badged on, the symbol, a chevron. */
export function TokenButton({ token, onPick }: { token: Token | null; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      aria-label={token ? `Choose a token (now ${token.symbol} on ${findChain(token.chainId)?.name})` : "Choose a token"}
      className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full bg-card py-1.5 pl-1.5 pr-3 font-semibold ring-1 ring-border transition-[background-color,transform] hover:bg-background active:scale-[0.97]"
    >
      {token ? (
        <>
          <TokenLogo logo={token.logo} symbol={token.symbol} chain={findChain(token.chainId)} size={34} wrapped={token.wrapped} />
          <span className="text-[1.0625rem]">{token.symbol}</span>
        </>
      ) : (
        <span className="pl-2.5">Pick token</span>
      )}
      <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
    </button>
  );
}
