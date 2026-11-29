"use client";

import type { ReactNode } from "react";
import { useConnection } from "wagmi";

export default function OwnerGateInner({ user, children }: { user: string; children: (mine: boolean) => ReactNode }) {
  const { address } = useConnection();
  return <>{children(Boolean(address) && address!.toLowerCase() === user.toLowerCase())}</>;
}
