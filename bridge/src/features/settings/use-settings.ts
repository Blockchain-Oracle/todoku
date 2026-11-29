"use client";

import { useEffect, useState } from "react";
import { getAddress, isAddress, zeroAddress } from "viem";

import { QIE_CONTRACTS } from "@/config/qie";
import { api } from "@/features/flow/api";
import { useDebounced } from "@/hooks/use-debounced";

/** Slippage: Auto lets Relay set it per route; the rest are the user's ceiling (the server caps at 2%). */
export const SLIPPAGE_OPTIONS = [
  { value: "auto", label: "Auto", bps: null },
  { value: "50", label: "0.5%", bps: 50 },
  { value: "100", label: "1%", bps: 100 },
  { value: "200", label: "2%", bps: 200 },
] as const;
export type Slippage = (typeof SLIPPAGE_OPTIONS)[number]["value"];

const SLIPPAGE_KEY = "bridge:slippage";
const QIE_NAME = /^[a-z0-9-]+\.qie$/;
/** Token contracts on QIE: native QIE sent there is lost. */
const CONTRACTS = new Set(Object.values(QIE_CONTRACTS).map((a) => a.toLowerCase()));

export type Recipient =
  | { status: "self" }
  | { status: "checking" }
  | { status: "ok"; address: string; name: string | null }
  | { status: "bad"; reason: string };

/** Who gets the QIE: your own address by default, or another address / .qie name, checked as you type. */
function useRecipient(input: string, self: string | undefined): Recipient {
  const text = input.trim();
  const settled = useDebounced(text, 400);
  const [named, setNamed] = useState<{ name: string; address: string | null } | null>(null);

  const isName = QIE_NAME.test(settled.toLowerCase());
  useEffect(() => {
    if (!isName) return;
    let live = true;
    const name = settled.toLowerCase();
    api
      .qieName(name)
      .then((r) => live && setNamed({ name, address: r.address }))
      .catch(() => live && setNamed({ name, address: null }));
    return () => {
      live = false;
    };
  }, [isName, settled]);

  if (!text) return { status: "self" };
  if (isAddress(text)) {
    const lower = text.toLowerCase();
    if (lower === zeroAddress) return { status: "bad", reason: "That's the zero address: anything sent there is gone" };
    if (CONTRACTS.has(lower)) return { status: "bad", reason: "That's a token contract on QIE: QIE sent there is lost" };
    if (self && lower === self.toLowerCase()) return { status: "self" };
    return { status: "ok", address: getAddress(text), name: null };
  }
  if (QIE_NAME.test(text.toLowerCase())) {
    if (text !== settled || named?.name !== text.toLowerCase()) return { status: "checking" };
    if (!named.address) return { status: "bad", reason: `${named.name} isn't linked to a QIE address` };
    if (self && named.address.toLowerCase() === self.toLowerCase()) return { status: "self" };
    return { status: "ok", address: named.address, name: named.name };
  }
  return { status: "bad", reason: "Use a 0x… address or a name.qie" };
}

function readSlippage(): Slippage {
  try {
    const saved = typeof window === "undefined" ? null : localStorage.getItem(SLIPPAGE_KEY);
    return saved && SLIPPAGE_OPTIONS.some((o) => o.value === saved) ? (saved as Slippage) : "auto";
  } catch {
    return "auto"; // storage blocked
  }
}

export function useBridgeSettings(self: string | undefined, initialRecipient: string | null = null) {
  // The card renders only in the browser (inside the wallet layer), so the saved choice is read once, up front.
  const [slippage, setSlippageState] = useState<Slippage>(readSlippage);
  // A link from Todoku names where the QIE lands (the person's Todoku wallet); they can still change it.
  const [recipientInput, setRecipientInput] = useState(initialRecipient ?? "");
  const recipient = useRecipient(recipientInput, self);

  function setSlippage(next: Slippage) {
    setSlippageState(next);
    try {
      localStorage.setItem(SLIPPAGE_KEY, next);
    } catch {
      // storage blocked: this visit only
    }
  }

  const slippageBps = SLIPPAGE_OPTIONS.find((o) => o.value === slippage)?.bps ?? null;
  const changed = slippage !== "auto" || recipient.status === "ok";
  return { slippage, setSlippage, slippageBps, recipientInput, setRecipientInput, recipient, changed };
}

export type BridgeSettings = ReturnType<typeof useBridgeSettings>;
