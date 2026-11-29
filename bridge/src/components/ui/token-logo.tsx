"use client";

import { useState } from "react";

import type { ChainInfo } from "@/engine/chains";
import { cn } from "@/lib/utils";
import { assetUrl } from "@/lib/asset";

/**
 * A token's logo with its chain's logo in the corner: a 16 px rounded
 * square at the bottom-right of a 40 px logo, bordered in the card colour so it reads as cut out. A missing or broken
 * logo falls back to the first three letters of the symbol on a colour seeded from it.
 */

const SEEDS = ["bg-butter", "bg-mint", "bg-blush", "bg-sand", "bg-sky"] as const;

function seeded(symbol: string): string {
  let h = 0;
  for (const ch of symbol) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SEEDS[h % SEEDS.length];
}

function Monogram({ symbol, size }: { symbol: string; size: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.3 }}
      className={cn("inline-flex items-center justify-center rounded-full font-mono font-semibold text-foreground", seeded(symbol))}
    >
      {symbol.slice(0, 3).toUpperCase()}
    </span>
  );
}

export function LogoImage({ src, symbol, size, className }: { src?: string; symbol: string; size: number; className?: string }) {
  // Remember which source failed, so a new source gets its own chance (and a reused element never shows a stale one).
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  if (!src || brokenSrc === src) return <Monogram symbol={symbol} size={size} />;
  return (
    // Third-party logos at a fixed size; next/image optimisation is off in this image (sharp is not built).
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={src}
      src={assetUrl(src)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={() => setBrokenSrc(src)}
      className={cn("rounded-full bg-secondary object-cover", className)}
      style={{ width: size, height: size }}
    />
  );
}

export function TokenLogo({
  logo,
  symbol,
  chain,
  size = 40,
  wrapped,
}: {
  logo?: string;
  symbol: string;
  chain?: ChainInfo;
  size?: number;
  /** A wrapped coin (WQIE): a dashed ring and a lighter face, so it never reads as the coin itself. */
  wrapped?: boolean;
}) {
  const badge = Math.round(size * 0.4);
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      {wrapped ? (
        <>
          <span aria-hidden className="absolute inset-0 rounded-full border-[1.5px] border-dashed border-foreground/55" />
          <span className="absolute inset-[3px] overflow-hidden rounded-full opacity-80 saturate-50">
            <LogoImage src={logo} symbol={symbol} size={size - 6} />
          </span>
        </>
      ) : (
        <LogoImage src={logo} symbol={symbol} size={size} />
      )}
      {chain ? (
        <span
          title={chain.name}
          className="absolute -bottom-0.5 -right-0.5 overflow-hidden rounded-[5px] border-[1.5px] border-card bg-card"
          style={{ width: badge + 3, height: badge + 3 }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={assetUrl(chain.logo)} alt="" width={badge} height={badge} className="size-full rounded-[4px] object-cover" />
        </span>
      ) : null}
    </span>
  );
}
