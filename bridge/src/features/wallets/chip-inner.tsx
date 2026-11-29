"use client";

import { useAppKit } from "@reown/appkit/react";
import { useConnection } from "wagmi";

import { Button } from "@/components/ui/button";
import { findChain } from "@/engine/chains";
import { SOLANA_CHAIN_ID, TON_CHAIN_ID, TRON_CHAIN_ID } from "@/engine/vm";
import { shortAddress } from "@/lib/format";

import { useQieName } from "./use-qie-name";
import { useVmAccounts } from "./use-vm-accounts";

/** Each other wallet that's connected, as its chain's logo stacked before the EVM name (revamp R4). */
const VM_CHAIN = { svm: SOLANA_CHAIN_ID, tvm: TRON_CHAIN_ID, ton: TON_CHAIN_ID } as const;

/** The header's wallet control: Connect, Restoring… after a reload, or the connected wallet by its .qie name. */
export default function ChipInner() {
  const { address, status } = useConnection();
  const { open } = useAppKit();
  const name = useQieName(address);
  const vms = useVmAccounts();
  const others = (Object.keys(VM_CHAIN) as (keyof typeof VM_CHAIN)[]).filter((vm) => vms[vm]).map((vm) => ({ vm, chain: findChain(VM_CHAIN[vm]), address: vms[vm]! }));
  if (status === "reconnecting" || status === "connecting") {
    return (
      <Button variant="secondary" className="h-10 rounded-full px-4" disabled>
        Restoring…
      </Button>
    );
  }
  if (!address) {
    return (
      <Button className="h-10 rounded-full px-5" onClick={() => void open({ view: "Connect", namespace: "eip155" })}>
        Connect
      </Button>
    );
  }
  return (
    <Button variant="secondary" className="h-10 rounded-full px-4 font-mono text-sm" onClick={() => void open({ view: "Account" })}>
      {others.length ? (
        <span className="flex -space-x-1.5" aria-label={`Also connected: ${others.map((o) => `${o.chain?.name} ${shortAddress(o.address)}`).join(", ")}`}>
          {others.map((o) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={o.vm} src={o.chain?.logo} alt="" width={18} height={18} title={`${o.chain?.name} · ${shortAddress(o.address)}`} className="size-[18px] rounded-md ring-2 ring-secondary" />
          ))}
        </span>
      ) : (
        <span aria-hidden className="size-2 rounded-full bg-success" />
      )}
      {name ?? shortAddress(address)}
    </Button>
  );
}

