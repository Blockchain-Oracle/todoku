import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAddress } from "viem";

import { DropClaim } from "@/components/app/drops/drop-claim";
import { dropWhat } from "@/components/app/drops/drop-parts";
import { formatNaira } from "@/lib/format";
import { dropPublic } from "@/server/drops";
import { identityFor } from "@/server/identity/qie-id";

/** A drop's public page (C13): the gift card and the claim. Anyone with the link can claim once. */

async function funderName(address: string): Promise<string> {
  const identity = await identityFor(getAddress(address)).catch(() => null);
  return identity?.qieName ?? `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const drop = await dropPublic((await params).id).catch(() => null);
  if (!drop) return { title: "Drop" };
  return {
    title: drop.title,
    description: `${formatNaira(drop.perClaimLocal)} ${dropWhat(drop)} for ${drop.claims} people, paid with QIE. Claim yours with one signature.`,
  };
}

export default async function DropPage({ params }: { params: Promise<{ id: string }> }) {
  const drop = await dropPublic((await params).id);
  if (!drop) notFound();
  return <DropClaim initial={drop} funder={await funderName(drop.funder)} />;
}
