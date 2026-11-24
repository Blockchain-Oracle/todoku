import { connection } from "next/server";

import { explorerAddressUrl, QIE_NETWORKS } from "@/config/chain";
import { serverEnv } from "@/config/env";

/**
 * This deployment's own contracts (public): the escrow and the naira feed with explorer links, or null when one
 * isn't deployed yet. The docs' address tables read it, so they never show an address that isn't live.
 */
export async function GET(): Promise<Response> {
  await connection();
  const env = serverEnv();
  const network = env.QIE_NETWORK;
  const entry = (address: string | undefined) => (address ? { address, explorer: explorerAddressUrl(network, address) } : null);
  return Response.json(
    {
      network,
      chainId: QIE_NETWORKS[network].id,
      escrow: entry(env.ESCROW_ADDRESS),
      ngnFeed: entry(env.NGN_FEED_ADDRESS),
    },
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
}
