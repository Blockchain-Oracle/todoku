"use client";

import { useAppKit } from "@reown/appkit/react";
import { useConnection } from "wagmi";

import { Button } from "@/components/ui/button";
import { shortAddress } from "@/lib/format";

import { useQieName } from "./use-qie-name";

/** The header's wallet control: Connect, Restoring… after a reload, or the connected wallet by its .qie name. */
export default function ChipInner() {
  const { address, status } = useConnection();
  const { open } = useAppKit();
  const name = useQieName(address);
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
      <span aria-hidden className="size-2 rounded-full bg-success" />
      {name ?? shortAddress(address)}
    </Button>
  );
}

