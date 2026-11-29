"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import { Ban, BadgeCheck, Check, ChevronDown, Search } from "lucide-react";
import { useMemo, useState } from "react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { TokenLogo } from "@/components/ui/token-logo";
import { QIE_CHAIN_ID } from "@/config/qie";
import { CHAINS, type ChainInfo, findChain } from "@/engine/chains";
import { isNative, type Token, tokenKey } from "@/engine/tokens";
import type { Holding } from "@/features/balances/use-holdings";
import { useTokenSearch } from "@/features/tokens/use-tokens";
import { useDebounced } from "@/hooks/use-debounced";
import { formatAmount, formatUsd, shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The token selector (the Uniswap interface's, context/bridge/06 §1; Hashi's "what you hold first", 05 §2.2):
 * search with the network selector beside it, then your tokens by USD across every chain, QIE's own tokens, the
 * popular ones, and search hits. Fixed height, so it never jumps while results load. Every token listed is QIE's own
 * (ticked) or on Relay's verified list; "usdc base" reads the chain from the words; a pasted address finds the token.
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
  current,
  onSelect,
  blockedReason,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  chainIds: number[];
  tokens: Token[];
  holdings: Holding[];
  /** The token already on this side (ticked in the list). */
  current?: Token | null;
  onSelect: (token: Token) => void;
  /** Why a token can't pair with the other side (shown on its row, greyed and not clickable); null when it can. */
  blockedReason?: (token: Token) => string | null;
}) {
  const [query, setQuery] = useState("");
  const [chainFilter, setChainFilter] = useState<number | null>(null);
  const debounced = useDebounced(query, 250);
  const words = debounced.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const { chain: wordChain, rest: terms } = chainFromWords(words);
  const activeChain = chainFilter ?? wordChain?.id ?? null;
  const search = useTokenSearch(terms.join(" "));

  const allowed = useMemo(() => new Set(chainIds), [chainIds]);
  const networks = useMemo(() => {
    const usdByChain = new Map<number, number>();
    for (const h of holdings) usdByChain.set(h.token.chainId, (usdByChain.get(h.token.chainId) ?? 0) + (h.usd ?? 0));
    return chainIds
      .map((id) => findChain(id))
      .filter((c): c is ChainInfo => Boolean(c))
      .sort((a, b) => Number(b.id === QIE_CHAIN_ID) - Number(a.id === QIE_CHAIN_ID) || (usdByChain.get(b.id) ?? 0) - (usdByChain.get(a.id) ?? 0) || a.order - b.order);
  }, [chainIds, holdings]);

  const rows = useMemo<Row[]>(() => {
    const inChain = (t: Token) => allowed.has(t.chainId) && (activeChain === null || t.chainId === activeChain);
    const held = holdings.filter((h) => inChain(h.token) && matches(h.token, terms));
    const heldKeys = new Set(held.map((h) => tokenKey(h.token)));
    const qie = tokens.filter((t) => t.chainId === QIE_CHAIN_ID && inChain(t) && !heldKeys.has(tokenKey(t)) && matches(t, terms));
    const listed = tokens.filter((t) => t.chainId !== QIE_CHAIN_ID && inChain(t) && !heldKeys.has(tokenKey(t)) && matches(t, terms));
    const listedKeys = new Set([...heldKeys, ...qie.map(tokenKey), ...listed.map(tokenKey)]);
    const found = (search.data ?? []).filter((t) => inChain(t) && !listedKeys.has(tokenKey(t)));
    const out: Row[] = [];
    if (held.length) out.push({ kind: "header", label: "Your tokens" }, ...held.map((h) => ({ kind: "token" as const, token: h.token, holding: h })));
    if (qie.length) out.push({ kind: "header", label: "On QIE · QIE's own bridge" }, ...qie.map((t) => ({ kind: "token" as const, token: t })));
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

  const network = chainFilter === null ? null : findChain(chainFilter);
  const currentKey = current ? tokenKey(current) : null;

  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title={title === "You get" ? "Select what you get" : "Select a token"}>
      <div className="flex h-[min(68vh,34rem)] min-w-0 flex-col gap-3">
        <div className="flex gap-2">
          <label className="relative block min-w-0 flex-1">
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
              placeholder="Search tokens"
              className="h-12 rounded-full pl-10"
            />
          </label>
          <DropdownMenu>
            <DropdownMenuTrigger className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-full bg-secondary px-3 text-sm font-medium hover:bg-border" aria-label="Network">
              {network ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={network.logo} alt="" width={20} height={20} className="size-5 rounded-md" />
              ) : (
                <span className="flex -space-x-1.5">
                  {networks.slice(0, 3).map((c) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={c.id} src={c.logo} alt="" width={18} height={18} className="size-[18px] rounded-md ring-2 ring-secondary" />
                  ))}
                </span>
              )}
              <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 w-56 overflow-y-auto rounded-2xl p-1.5">
              <DropdownMenuItem onSelect={() => setChainFilter(null)} className="gap-2.5 rounded-xl p-2">
                <span className="flex-1 font-medium">All networks</span>
                {chainFilter === null ? <Check aria-hidden className="size-4" /> : null}
              </DropdownMenuItem>
              {networks.map((c) => (
                <DropdownMenuItem key={c.id} onSelect={() => setChainFilter(c.id)} className="gap-2.5 rounded-xl p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.logo} alt="" width={22} height={22} className="size-[22px] rounded-md" />
                  <span className="flex-1">{c.name}</span>
                  {chainFilter === c.id ? <Check aria-hidden className="size-4" /> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div ref={setScrollEl} className="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {rows.length === 0 ? (
            <p className="px-2 py-10 text-center text-sm text-muted-foreground">{search.isFetching ? "Searching…" : `No token matches “${query}”`}</p>
          ) : (
            <div style={{ height: virtualizer.getTotalSize() }} className="relative">
              {virtualizer.getVirtualItems().map((item) => {
                const row = rows[item.index];
                return (
                  <div key={item.key} className="absolute inset-x-0" style={{ transform: `translateY(${item.start}px)`, height: item.size }}>
                    {row.kind === "header" ? (
                      <p className="px-2 pb-1 pt-3 text-xs font-medium text-muted-foreground">{row.label}</p>
                    ) : (
                      <TokenRow token={row.token} holding={row.holding} selected={tokenKey(row.token) === currentKey} blocked={blockedReason?.(row.token) ?? null} onClick={() => choose(row.token)} />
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

function TokenRow({ token, holding, selected, blocked, onClick }: { token: Token; holding?: Holding; selected: boolean; blocked: string | null; onClick: () => void }) {
  const chain = findChain(token.chainId);
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={Boolean(blocked)}
      title={blocked ?? undefined}
      aria-current={selected || undefined}
      className={cn(
        "flex h-16 w-full items-center gap-3 rounded-2xl px-2 text-left hover:bg-secondary focus-visible:bg-secondary disabled:cursor-not-allowed disabled:hover:bg-transparent",
        selected && "bg-secondary",
        blocked && "[&>*:not(.blocked-why)]:opacity-40",
      )}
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
      {blocked ? (
        <span className="blocked-why flex max-w-[11rem] items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-right text-[11px] font-medium leading-tight text-muted-foreground">
          <Ban aria-hidden className="size-3.5 shrink-0" />
          {blocked}
        </span>
      ) : holding ? (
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
