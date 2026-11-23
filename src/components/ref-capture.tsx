"use client";

import { Gift, Store, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { AGENT, REWARDS } from "@/config/constants";

/**
 * Invite links (C21): `?ref=<code or name.qie>` on any page. Storefront links (C10): `?shop=<handle>`. The first link a device arrives with is remembered
 * (first touch) and sent with this device's quotes; the server records it only when a new wallet's first order is
 * released. A short note says who invited you.
 */

const KEY = "todoku:ref";
const SHOP_KEY = "todoku:shop";

interface StoredRef {
  code: string;
  display: string;
  at: number;
}

/** The invite this device arrived with, if it is still fresh. */
export function storedRef(): StoredRef | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const ref = JSON.parse(raw) as StoredRef;
    if (Date.now() - ref.at > REWARDS.refRememberDays * 86_400_000) return null;
    return ref;
  } catch {
    return null;
  }
}

interface StoredShop {
  handle: string;
  shopName: string;
  at: number;
}

/**
 * The shop this device is buying through (C10): set by a storefront's "Buy through this shop" (`?shop=<handle>`),
 * the latest one wins, for `AGENT.shopRememberDays`. Sent with quotes; the server checks the shop again.
 */
export function storedShop(): StoredShop | null {
  try {
    const raw = window.localStorage.getItem(SHOP_KEY);
    if (!raw) return null;
    const shop = JSON.parse(raw) as StoredShop;
    if (Date.now() - shop.at > AGENT.shopRememberDays * 86_400_000) return null;
    return shop;
  } catch {
    return null;
  }
}

export function forgetShop(): void {
  try {
    window.localStorage.removeItem(SHOP_KEY);
  } catch {
    // Nothing stored.
  }
}

export function RefCapture() {
  const params = useSearchParams();
  const code = params.get("ref")?.trim().toLowerCase() ?? "";
  const shop = params.get("shop")?.trim().toLowerCase() ?? "";
  const [shown, setShown] = useState<string | null>(null);
  const [shopShown, setShopShown] = useState<string | null>(null);

  useEffect(() => {
    if (!shop) return;
    let cancelled = false;
    fetch(`/api/shops/${encodeURIComponent(shop)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ handle: string; shopName: string; open: boolean }>) : null))
      .then((found) => {
        if (!found?.open || cancelled) return;
        try {
          window.localStorage.setItem(
            SHOP_KEY,
            JSON.stringify({ handle: found.handle, shopName: found.shopName, at: Date.now() } satisfies StoredShop),
          );
        } catch {
          // Not remembered on this device.
        }
        setShopShown(found.shopName);
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [shop]);

  useEffect(() => {
    if (!code || storedRef()) return;
    let cancelled = false;
    fetch(`/api/referrals/resolve?code=${encodeURIComponent(code)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ code: string; display: string }>) : null))
      .then((ref) => {
        if (!ref || cancelled) return;
        try {
          window.localStorage.setItem(KEY, JSON.stringify({ ...ref, at: Date.now() } satisfies StoredRef));
        } catch {
          // Not remembered; the link still showed who sent it.
        }
        setShown(ref.display);
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [code]);

  useEffect(() => {
    if (!shown && !shopShown) return;
    const timer = setTimeout(() => {
      setShown(null);
      setShopShown(null);
    }, 8_000);
    return () => clearTimeout(timer);
  }, [shown, shopShown]);

  // A storefront link names the shop; an invite link names the friend.
  const note = shopShown
    ? { who: shopShown, text: "You're buying through this shop. Same prices, same money-back promise." }
    : shown
      ? { who: shown, text: "invited you. You get QIE back on every bill you pay." }
      : null;

  return (
    <AnimatePresence>
      {note ? (
        <motion.div
          role="status"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-sm items-center gap-3 rounded-2xl bg-ink p-3 text-ink-foreground shadow-lg md:bottom-6"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mint text-success-ink">
            {shopShown ? <Store className="size-4" /> : <Gift className="size-4" />}
          </span>
          <p className="flex-1 text-sm">
            <span className="font-semibold">{note.who}</span>
            {shopShown ? <span className="block">{note.text}</span> : ` ${note.text}`}
          </p>
          <button
            type="button"
            aria-label="Close"
            onClick={() => {
              setShown(null);
              setShopShown(null);
            }}
            className="opacity-70 hover:opacity-100"
          >
            <X className="size-4" />
          </button>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
