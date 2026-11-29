"use client";

import { type ComponentType, type ReactNode, useEffect, useState } from "react";

type Root = ComponentType<{ children: ReactNode }>;

/** One shared import of the wallet layer, started by whichever island renders first. */
let loading: Promise<Root> | null = null;
let loaded: Root | null = null;

function loadRoot(): Promise<Root> {
  loading ??= import("./wallet-root").then((m) => {
    loaded = m.WalletRoot;
    return m.WalletRoot;
  });
  return loading;
}

/**
 * Renders `children` inside the wallet layer once it has loaded after first paint, and `fallback` until then.
 * The landing HTML, the lane strip and the card's skeleton never wait for wallet code.
 */
export function WithWallet({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const [Root, setRoot] = useState<Root | null>(() => loaded);
  useEffect(() => {
    if (Root) return;
    let live = true;
    loadRoot().then((r) => live && setRoot(() => r));
    return () => {
      live = false;
    };
  }, [Root]);
  if (!Root) return <>{fallback}</>;
  return <Root>{children}</Root>;
}
