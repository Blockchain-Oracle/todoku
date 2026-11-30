"use client";

import { useEffect, useState } from "react";

import { injectedWallet } from "@/lib/injected-qie";

/**
 * Open this page inside a phone wallet's own browser (S4): a phone camera opens a pay link in Safari or Chrome, where
 * no wallet lives; these links reopen it in MetaMask, Trust, Coinbase Wallet or OKX, where the wallet is right there.
 * Formats from each wallet's deep-link docs. Shown on phones only.
 */
function links(url: string) {
  const bare = url.replace(/^https?:\/\//, "");
  const enc = encodeURIComponent(url);
  return [
    { name: "MetaMask", href: `https://link.metamask.io/dapp/${bare}` },
    { name: "Trust", href: `https://link.trustwallet.com/open_url?coin_id=60&url=${enc}` },
    { name: "Coinbase", href: `https://go.cb-w.com/dapp?cb_url=${enc}` },
    { name: "OKX", href: `https://web3.okx.com/download?deeplink=${encodeURIComponent(`okx://wallet/dapp/url?dappUrl=${enc}`)}` },
  ];
}

/** `to`: the page to open (default: this one). */
export function OpenInWallet({ to }: { to?: string } = {}) {
  const [here, setHere] = useState<string | null>(null);
  // Already inside a wallet's own browser (or a desktop extension): nothing to reopen.
  const [inWallet, setInWallet] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the page's address and wallet exist only in the browser
    setHere(window.location.href);
    setInWallet(injectedWallet() !== null);
  }, []);
  const url = to ?? here;
  if (!url || inWallet) return null;
  return (
    <div className="space-y-2 sm:hidden">
      <p className="px-1 text-center text-xs text-muted-foreground">No wallet in this browser? Open this page in your wallet app:</p>
      <div className="grid grid-cols-4 gap-2">
        {links(url).map((l) => (
          <a key={l.name} href={l.href} className="flex h-11 items-center justify-center rounded-2xl border border-border bg-card text-sm font-semibold">
            {l.name}
          </a>
        ))}
      </div>
    </div>
  );
}
