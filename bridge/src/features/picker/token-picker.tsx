"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";

import { Input } from "@/components/ui/input";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { TokenLogo } from "@/components/ui/token-logo";
import { CHAINS, type ChainInfo, findChain } from "@/engine/chains";
import { type Token, tokenKey } from "@/engine/tokens";
import type { Holding } from "@/features/balances/use-holdings";
import { useTokenSearch } from "@/features/tokens/use-tokens";
import { useDebounced } from "@/hooks/use-debounced";
import { formatAmount, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The token picker (Uniswap's selector, context/bridge/06 §1; Hashi's "what you hold first", 05 §2.2):
 * your tokens by USD across every chain, then the popular ones, then search hits on other chains. Chain chips are
 * ordered by where your money is. "usdc base" reads the chain from the words; a pasted address finds the token.
 */

type Row = { kind: "header"; label: string } | { kind: "token"; token: Token; holding?: Holding };

function chainFromWords(words: string[]): { chain?: ChainInfo; rest: string[] } {
  for (const w of words) {
    const chain = CHAINS.find((c) => c.key === w || c.name.toLowerCase() === w || (w.length >= 3 && c.name.toLowerCase().startsWith(w)));
    if (chain) return { chain, rest: words.filter((x) => x !== w) };
  }
  return { rest: words };
}

function matches(t: Token, terms: string[]): boolean {
  if (terms.length === 0) return true;
  const hay = `${t.symbol} ${t.name} ${t.address}`.toLowerCase();
  return terms.every((term) => hay.includes(term));
}

export function TokenPicker({
  open,
  onOpenChange,
  title,
  chainIds,
  tokens,
  holdings,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** The chains this picker offers (sources for "from", QIE for "to" on the way in). */
  chainIds: number[];
  tokens: Token[];
  holdings: Holding[];
  onSelect: (token: Token) => void;
}) {
  const [query, setQuery] = useState("");
  const [chainFilter, setChainFilter] = useState<number | null>(null);
  const debounced = useDebounced(query, 250);
  const words = debounced.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const { chain: wordChain, rest: terms } = chainFromWords(words);
  const activeChain = chainFilter ?? wordChain?.id ?? null;
  const search = useTokenSearch(terms.join(" "));

  const allowed = useMemo(() => new Set(chainIds), [chainIds]);
  const chips = useMemo(() => {
    const usdByChain = new Map<number, number>();
    for (const h of holdings) usdByChain.set(h.token.chainId, (usdByChain.get(h.token.chainId) ?? 0) + (h.usd ?? 0));
    return chainIds
      .map((id) => findChain(id))
      .filter((c): c is ChainInfo => Boolean(c))
      .sort((a, b) => (usdByChain.get(b.id) ?? 0) - (usdByChain.get(a.id) ?? 0) || a.order - b.order);
  }, [chainIds, holdings]);

  const rows = useMemo<Row[]>(() => {
    const inChain = (t: Token) => allowed.has(t.chainId) && (activeChain === null || t.chainId === activeChain);
    const held = holdings.filter((h) => inChain(h.token) && matches(h.token, terms));
    const heldKeys = new Set(held.map((h) => tokenKey(h.token)));
    const listed = tokens.filter((t) => inChain(t) && !heldKeys.has(tokenKey(t)) && matches(t, terms));
    const listedKeys = new Set([...heldKeys, ...listed.map(tokenKey)]);
    const found = (search.data ?? []).filter((t) => inChain(t) && !listedKeys.has(tokenKey(t)));
    const out: Row[] = [];
    if (held.length) out.push({ kind: "header", label: "Your tokens" }, ...held.map((h) => ({ kind: "token" as const, token: h.token, holding: h })));
    if (listed.length) out.push({ kind: "header", label: terms.length ? "Matches" : "Popular" }, ...listed.map((t) => ({ kind: "token" as const, token: t })));
    if (found.length) out.push({ kind: "header", label: "More results" }, ...found.map((t) => ({ kind: "token" as const, token: t })));
    return out;
  }, [allowed, activeChain, holdings, tokens, search.data, terms]);

  // The dialog mounts its body in a portal after this renders, so the scroll box is held in state: the virtualizer
  // re-runs once it exists (a plain ref stays null for the first measure and the list renders nothing).
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollEl,
    estimateSize: (i) => (rows[i]?.kind === "header" ? 36 : 64),
    // Rows are keyed by token, not position: when balances or prices re-sort the list, a row never keeps another
    // token's logo while the new one loads.
    getItemKey: (i) => {
      const row = rows[i];
      return row.kind === "header" ? `h:${row.label}` : `t:${tokenKey(row.token)}`;
    },
    overscan: 8,
  });

  function choose(token: Token) {
    onSelect(token);
    onOpenChange(false);
    setQuery("");
    setChainFilter(null);
  }

  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title={title}>
      <div className="flex min-w-0 flex-col gap-3">
        <label className="relative block">
          <span className="sr-only">Search tokens</span>
          <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              const first = rows.find((r) => r.kind === "token");
              if (e.key === "Enter" && first?.kind === "token") choose(first.token);
            }}
            placeholder="Search name, symbol or address"
            className="h-12 rounded-full pl-10"
          />
        </label>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Filter by chain">
          <ChainChip active={chainFilter === null} onClick={() => setChainFilter(null)} label="All" />
          {chips.map((c) => (
            <ChainChip key={c.id} active={chainFilter === c.id} onClick={() => setChainFilter(chainFilter === c.id ? null : c.id)} label={c.name} logo={c.logo} />
          ))}
        </div>
        <div ref={setScrollEl} className="-mx-2 max-h-[min(60vh,28rem)] overflow-y-auto overscroll-contain">
          {rows.length === 0 ? (
            <p className="px-2 py-10 text-center text-sm text-muted-foreground">
              {search.isFetching ? "Searching…" : `No token matches “${query}”`}
            </p>
          ) : (
            <div style={{ height: virtualizer.getTotalSize() }} className="relative">
              {virtualizer.getVirtualItems().map((item) => {
                const row = rows[item.index];
                return (
                  <div key={item.key} className="absolute inset-x-0" style={{ transform: `translateY(${item.start}px)`, height: item.size }}>
                    {row.kind === "header" ? (
                      <p className="px-2 pb-1 pt-3 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">{row.label}</p>
                    ) : (
                      <TokenRow token={row.token} holding={row.holding} onClick={() => choose(row.token)} />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </ResponsiveSheet>
  );
}

function ChainChip({ active, onClick, label, logo }: { active: boolean; onClick: () => void; label: string; logo?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors",
        active ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-secondary",
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {logo ? <img src={logo} alt="" width={16} height={16} className="size-4 rounded-[4px]" /> : null}
      {label}
    </button>
  );
}

function TokenRow({ token, holding, onClick }: { token: Token; holding?: Holding; onClick: () => void }) {
  const chain = findChain(token.chainId);
  return (
    <button type="button" onClick={onClick} className="flex h-16 w-full items-center gap-3 rounded-2xl px-2 text-left hover:bg-secondary focus-visible:bg-secondary">
      <TokenLogo logo={token.logo} symbol={token.symbol} chain={chain} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{token.symbol}</span>
        <span className="block truncate text-sm text-muted-foreground">
          {token.name} · {chain?.name}
        </span>
      </span>
      {holding ? (
        <span className="text-right">
          <span className="block font-mono text-sm">{formatAmount(holding.amount)}</span>
          <span className="block text-xs text-muted-foreground">{formatUsd(holding.usd)}</span>
        </span>
      ) : null}
    </button>
  );
}
