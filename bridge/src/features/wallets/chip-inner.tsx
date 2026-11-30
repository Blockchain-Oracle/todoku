"use client";

import { useAppKitAccount } from "@reown/appkit/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useConnection } from "wagmi";

import { Button } from "@/components/ui/button";
import { shortAddress } from "@/lib/format";

import { watchConnectErrors } from "./kit";
import { useQieName } from "./use-qie-name";
import { ChainLogo, FAMILIES, WalletsSheet, useFamilyConnections } from "./wallet-sheet";
import { openWallets } from "./wallet-sheet-store";

/** "Restoring…" at most this long after load: a reconnect that hangs mustn't hide Connect. */
const RESTORE_MS = 5_000;

/**
 * The header's wallet control. It always opens "Your wallets", where each chain family (EVM, Solana, Tron, TON) connects
 * on its own: someone starting from TON never has to go through an EVM wallet first. Nothing connected: Connect.
 * Anything connected: the logo of each connected family and the EVM wallet by its .qie name. "Restoring…" while AppKit
 * reconnects after a reload. It also renders "Your wallets" once per page, and makes failed connects say why.
 */
export default function ChipInner() {
  const { address, status } = useConnection();
  const kit = useAppKitAccount({ namespace: "eip155" });
  const name = useQieName(address);
  const connected = useFamilyConnections();
  const families = FAMILIES.filter((f) => connected[f.vm]);

  useEffect(() => watchConnectErrors((text) => toast.error(text, { duration: 10_000 })), []);
  const [fresh, setFresh] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setFresh(false), RESTORE_MS);
    return () => clearTimeout(timer);
  }, []);

  const restoring = fresh && !families.length && (status === "reconnecting" || kit.status === "reconnecting");
  return (
    <>
      {restoring ? (
        <Button variant="secondary" className="h-10 rounded-full px-4" disabled>
          Restoring…
        </Button>
      ) : !families.length ? (
        <Button className="h-10 rounded-full px-5" onClick={openWallets}>
          Connect
        </Button>
      ) : (
        <Button
          variant="secondary"
          className="h-10 gap-2 rounded-full pl-1.5 pr-4 font-mono text-sm"
          aria-label={`Your wallets: ${families.map((f) => `${f.name} ${shortAddress(connected[f.vm]!.address)}`).join(", ")}`}
          onClick={openWallets}
        >
          <span className="flex -space-x-2">
            {families.map((f) => (
              <ChainLogo key={f.vm} chainId={f.chainId} size={26} className="ring-2 ring-secondary" />
            ))}
          </span>
          {address ? (name ?? shortAddress(address)) : families.length === 1 ? shortAddress(connected[families[0].vm]!.address) : `${families.length} wallets`}
        </Button>
      )}
      <WalletsSheet />
    </>
  );
}
