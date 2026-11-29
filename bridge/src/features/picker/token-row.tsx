import { BadgeCheck, Check } from "lucide-react";

import { TokenLogo } from "@/components/ui/token-logo";
import { findChain } from "@/engine/chains";
import { isNative, type Token } from "@/engine/tokens";
import type { Holding } from "@/features/balances/use-holdings";
import { formatAmount, formatUsd, shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";

/** One token in the picker (the site's sheet and the chat card's list). */
export function TokenRow({ token, holding, selected, onClick }: { token: Token; holding?: Holding; selected: boolean; onClick: () => void }) {
  const chain = findChain(token.chainId);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected || undefined}
      className={cn("flex h-16 w-full items-center gap-3 rounded-2xl px-2 text-left hover:bg-secondary focus-visible:bg-secondary", selected && "bg-secondary")}
    >
      <TokenLogo logo={token.logo} symbol={token.symbol} chain={chain} wrapped={token.wrapped} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1">
          <span className="truncate font-medium">{token.name}</span>
          {token.official ? <BadgeCheck aria-label="QIE's own token" className="size-4 shrink-0 text-sky-500" /> : null}
        </span>
        <span className="block truncate text-sm text-muted-foreground">
          {token.symbol} · {chain?.name}
          {!isNative(token) && !token.official ? ` · ${shortAddress(token.address)}` : ""}
        </span>
      </span>
      {holding ? (
        <span className="text-right">
          <span className="block text-sm font-medium">{formatUsd(holding.usd)}</span>
          <span className="block font-mono text-xs text-muted-foreground">{formatAmount(holding.amount)}</span>
        </span>
      ) : selected ? (
        <Check aria-hidden className="size-4 text-foreground" />
      ) : null}
    </button>
  );
}
