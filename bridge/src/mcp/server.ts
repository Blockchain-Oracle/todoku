import { McpServer } from "@modelcontextprotocol/server";
import { type Address, encodeFunctionData, erc20Abi, formatEther, formatUnits, getAddress, isAddress } from "viem";
import { Address as TonAddress } from "@ton/core";
import { z } from "zod";

import { clientEnv } from "@/config/env";
import { chainById } from "@/engine/chains";
import { BSC_LANE, ETH_LANE, qieBridgeV1Abi } from "@/engine/lanes";
import { QIE_SIDE } from "@/engine/pairs";
import { NON_EVM_TOKENS } from "@/engine/non-evm-tokens";
import { LANE_INFO, ROUTER_NAME, formatDuration } from "@/engine/route";
import type { Token } from "@/engine/tokens";
import { publicClient } from "@/server/chain/clients";
import { rateLimit } from "@/server/rate-limit";
import { popularTokens, searchTokens } from "@/server/tokens";
import { relayByDepositAddress, relayStatus } from "@/server/transfers/relay-status";

import { bridgeApi } from "./api";
import { BRIDGE_CARD_SHELL, BRIDGE_CARD_VERSION } from "./generated/bridge-card-html";
import { BRIDGE_CHAINS, CHAIN_KEYS, ResolveError, baseUnits, chainFor, tokenFor } from "./resolve";

/**
 * Todoku Bridge as an MCP server (bridge.todokupay.xyz/mcp; Todoku's own connector, mcp.todokupay.xyz/mcp, carries
 * these tools too). `bridge_quote` prices a transfer into QIE (or back out) on every route and opens the bridge card,
 * where the person changes the tokens or the amount, picks a route, connects their own wallet and signs; the card
 * follows the transfer to the QIE landing. `bridge_status` reopens a transfer. Todoku never holds the money or a key:
 * every transaction is signed in the person's wallet, and every step goes through the bridge's own API.
 */

export const BRIDGE_INSTRUCTIONS = [
  "Todoku Bridge moves tokens into QIE (native QIE, WQIE, QUSDC and QIE's bridged tokens) from Ethereum, BNB Chain, Base, Arbitrum, Optimism, Polygon, Avalanche, Solana, Tron and TON, and back out. Todoku takes no fee and never holds the money: the person signs in their own wallet.",
  "When someone wants QIE (to pay a bill, for gas, or to hold), call bridge_quote: it prices every route and shows the Todoku Bridge card, where they can change the token or amount, pick a route, connect their wallet and sign. Two signatures are normal: the deposit on their chain, then the release on BNB Chain or Ethereum.",
  "To see where a transfer stands, call bridge_status with its id (t_…).",
].join("\n\n");

const CARD_URI = "ui://todoku/bridge-card-v1.html";
const CARD_META = { ui: { resourceUri: CARD_URI }, "ui/resourceUri": CARD_URI, "openai/outputTemplate": CARD_URI };
const APP_ONLY = { ui: { resourceUri: CARD_URI, visibility: ["app"] } };
const MCP_APP_MIME = "text/html;profile=mcp-app";

const origin = () => new URL(clientEnv.NEXT_PUBLIC_APP_URL).origin;

/** WalletConnect (Reown) for the in-card wallet, the chains' public RPCs, Relay's status, logos. */
function cardCsp() {
  const walletConnect = [
    "https://rpc.walletconnect.org",
    "https://rpc.walletconnect.com",
    "wss://relay.walletconnect.org",
    "wss://relay.walletconnect.com",
    "https://relay.walletconnect.org",
    "https://relay.walletconnect.com",
    "https://pulse.walletconnect.org",
    "https://api.web3modal.org",
    "https://keys.walletconnect.org",
    "https://verify.walletconnect.org",
    "https://verify.walletconnect.com",
  ];
  // TON Connect's bridges, for a TON source (Tonkeeper, Telegram Wallet, MyTonWallet, Tonhub).
  const tonConnect = ["https://bridge.tonapi.io", "https://walletbot.me", "https://tonconnectbridge.mytonwallet.org", "https://connect.tonhubapi.com", "https://config.ton.org"];
  return {
    connectDomains: [origin(), ...walletConnect, ...tonConnect],
    resourceDomains: [origin(), "https://assets.relay.link", "https://coin-images.coingecko.com", "https://static.tronscan.org", "https://upload.wikimedia.org"],
    frameDomains: ["https://verify.walletconnect.org", "https://verify.walletconnect.com"],
  };
}

/** Claude's sandbox origin for a connector URL: the first 32 hex of SHA-256(url) at claudemcpcontent.com. */
async function claudeDomain(connectorUrl: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(connectorUrl));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 32)}.claudemcpcontent.com`;
}

function result(data: Record<string, unknown>, text: string) {
  return { content: [{ type: "text" as const, text }], structuredContent: data };
}
function failure(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}
function failureFor(error: unknown) {
  if (error instanceof ResolveError) return failure(error.message);
  console.error("[bridge mcp]", error);
  return failure("Something went wrong on Todoku Bridge's side. Try again in a moment.");
}

const amountText = (raw: string | bigint, decimals: number) => {
  const n = Number(formatUnits(BigInt(raw), decimals));
  return n.toLocaleString("en-US", { maximumFractionDigits: n < 1 ? 6 : n < 1000 ? 4 : 2 });
};

type WireRoute = {
  id: string;
  kind: "lane" | "plan";
  to: Token;
  qieOut: string;
  qieOutMin: string;
  usdIn: number | null;
  usdOut: number | null;
  costs: { label: string; usd: number }[];
  etaSeconds: number;
  signatures: number;
  router: keyof typeof ROUTER_NAME;
  lane: "bsc" | "eth";
  legs: { provider: string }[];
  tags: string[];
  conditions: { id: string; copy?: string; blocking?: boolean }[];
  requestId: string | null;
};
type WireQuote = { routes: WireRoute[]; unavailable: { label: string; copy: string; minAmount: string | null }[]; notices: string[]; quotedAt: number };

/** The routes as lines the model and text-only apps read. */
function quoteText(from: Token, to: Token, amount: string, q: WireQuote, link: string): string {
  const head = `${amountText(amount, from.decimals)} ${from.symbol} on ${chainById(from.chainId).name} → ${to.symbol} on ${chainById(to.chainId).name}`;
  if (!q.routes.length) {
    const why = [...q.unavailable.map((u) => u.copy), ...q.notices].filter(Boolean).join(" ");
    return `${head}: no route right now.${why ? ` ${why}` : ""} Open ${link} to try another amount.`;
  }
  const lines = q.routes.map((r) => {
    const fees = r.costs.reduce((s, c) => s + c.usd, 0);
    const tags = r.tags.length ? ` (${r.tags.join(", ")})` : "";
    return `- ${r.legs.map((l) => l.provider).join(" → ")} via ${LANE_INFO[r.lane].name}: ${amountText(r.qieOut, r.to.decimals)} ${r.to.symbol}, about ${formatDuration(r.etaSeconds)}, $${fees.toFixed(2)} in fees, ${r.signatures} signature${r.signatures === 1 ? "" : "s"}${tags}`;
  });
  return [`Todoku Bridge: ${head}.`, ...lines, `Approve it in the Todoku Bridge card, in your own wallet, or at ${link}`].join("\n");
}

/** The bridge app with this transfer filled in: what lands, what's sent and how much, the dollar amount, who gets it. */
const prefill = (to: Token, usd: number | null, recipient?: string | null, from?: Token, amount?: bigint) => {
  const q = new URLSearchParams({ to: to.symbol.toLowerCase() });
  if (usd) q.set("usd", usd.toFixed(2));
  if (recipient) q.set("recipient", recipient);
  if (from && amount !== undefined) {
    q.set("from", `${from.chainId}:${from.address.toLowerCase()}`);
    q.set("amount", formatUnits(amount, from.decimals));
  }
  return `${origin()}/app?${q}`;
};

const LANE_ADDR = { bsc: { bridge: BSC_LANE.bscBridge, wqie: BSC_LANE.bscWqie }, eth: { bridge: ETH_LANE.vault, wqie: ETH_LANE.ethWqie } } as const;

const evmAddress = z.string().refine((v) => isAddress(v), "An EVM address");

function tonFriendly(address: string): string {
  if (!/^-?\d+:[0-9a-fA-F]{64}$/.test(address)) return address;
  try {
    return TonAddress.parse(address).toString({ bounceable: false, urlSafe: true });
  } catch {
    return address;
  }
}
const transferId = z.string().regex(/^t_[a-z0-9]{12,32}$/);

/** One server per request (stateless). `ip` keeps the bridge's own per-visitor limits per chat-app caller. */
export function createBridgeMcpServer(ip: string, connectorUrl: string, forClaude: boolean): McpServer {
  const server = new McpServer(
    {
      name: "todoku-bridge",
      title: "Todoku Bridge",
      version: "1.0.0",
      websiteUrl: origin(),
      icons: [{ src: `${origin()}/icon.png`, mimeType: "image/png", sizes: ["512x512"] }],
    },
    { instructions: BRIDGE_INSTRUCTIONS },
  );

  server.registerResource(
    "bridge-card",
    CARD_URI,
    { title: "Todoku Bridge card", description: "Price a transfer into QIE, sign it in your own wallet, and follow it to QIE", mimeType: MCP_APP_MIME },
    async (uri) => {
      const ui: Record<string, unknown> = { prefersBorder: false, csp: cardCsp(), permissions: { clipboardWrite: {} } };
      if (forClaude) ui.domain = await claudeDomain(connectorUrl);
      const config = { origin: origin(), todokuUrl: new URL(clientEnv.NEXT_PUBLIC_TODOKU_URL).origin, reownProjectId: clientEnv.NEXT_PUBLIC_REOWN_PROJECT_ID ?? "", chains: BRIDGE_CHAINS.map((c) => ({ id: c.id, key: c.key, name: c.name, kind: c.kind, logo: c.logo, native: c.native.symbol, explorer: c.explorer, txPath: c.txPath })) };
      const html = BRIDGE_CARD_SHELL.replace("__CARD_SRC__", `${origin()}/mcp-card/bridge.js?v=${BRIDGE_CARD_VERSION}`).replace("__CARD_CONFIG__", JSON.stringify(config).replace(/</g, "\\u003c"));
      return { contents: [{ uri: uri.href, mimeType: MCP_APP_MIME, text: html, _meta: { ui } }] };
    },
  );

  server.registerTool(
    "bridge_quote",
    {
      title: "Bridge to QIE",
      description:
        "Price a transfer into QIE (or back out) on every route Todoku Bridge has, and show the Todoku Bridge card, where the person can change the tokens, the amount or the direction, pick a route, connect their own wallet and sign. Reads only: nothing moves until they sign in their wallet.",
      inputSchema: z.object({
        fromChain: z.string().describe(`Where the money is now: ${CHAIN_KEYS.join(", ")}`),
        fromToken: z.string().describe("What they send: a symbol (USDC, ETH, BNB, SOL, TRX, TON, QIE…) or a token address"),
        amount: z.union([z.number().positive(), z.string()]).describe("How much of fromToken, in its own units (5 means 5 USDC)"),
        toChain: z.string().default("qie").describe("Where it lands: qie (default), or another chain for the way out"),
        toToken: z.string().default("QIE").describe(`What lands: on QIE one of ${QIE_SIDE.map((t) => t.symbol).join(", ")} (default QIE)`),
        user: evmAddress.optional().describe("The person's EVM address, if known (the card fills it once a wallet connects)"),
        recipient: z.string().max(80).optional().describe("Someone else who should receive it (an address on the destination chain)"),
        origin: z.string().max(80).optional().describe("Card only: the TON wallet sending it, once connected (Relay builds the TON messages for it)"),
      }),
      annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
      _meta: CARD_META,
    },
    async (input) => {
      try {
        const fromChain = chainFor(input.fromChain);
        const toChain = chainFor(input.toChain);
        if (!fromChain) return failure(`Unknown chain "${input.fromChain}". Use one of ${CHAIN_KEYS.join(", ")}.`);
        if (!toChain) return failure(`Unknown chain "${input.toChain}". Use one of ${CHAIN_KEYS.join(", ")}.`);
        const [from, to] = await Promise.all([tokenFor(fromChain, input.fromToken), tokenFor(toChain, input.toToken)]);
        const amount = baseUnits(input.amount, from);
        // A TON wallet names itself in raw form ("0:…"); Relay takes the friendly one ("UQ…").
        const sender = input.origin ? tonFriendly(input.origin.trim()) : undefined;
        const answer = await bridgeApi.quote<WireQuote>(
          { from, to, amount, user: input.user, recipient: input.recipient, origin: sender, slippageBps: null },
          ip,
        );
        if (!answer.ok) return failure(answer.error);
        const link = prefill(to, answer.data.routes[0]?.usdIn ?? null, input.recipient, from, BigInt(amount));
        return result({ mode: "quote", from, to, amount, user: input.user ?? null, recipient: input.recipient ?? null, origin: sender ?? null, link, quote: answer.data }, quoteText(from, to, amount, answer.data, link));
      } catch (error) {
        return failureFor(error);
      }
    },
  );

  server.registerTool(
    "bridge_status",
    {
      title: "Todoku Bridge transfer",
      description: "Where a Todoku Bridge transfer stands, by its id (t_…): the deposit, the release, the QIE landing and the transactions. Opens the card on it.",
      inputSchema: z.object({ id: transferId.describe("The transfer id (t_…), from the card or the bridge") }),
      annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
      _meta: CARD_META,
    },
    async ({ id }) => {
      const answer = await bridgeApi.transfer<Record<string, unknown> | null>(id, ip);
      if (!answer.ok || !answer.data) return failure("No Todoku Bridge transfer with that id.");
      const t = answer.data as {
        state: string;
        kind: "lane" | "plan";
        lane: "bsc" | "eth";
        user: string;
        to: { chainId: number; symbol: string; decimals: number } | null;
        from: { amount: string; decimals: number; symbol: string; chainId: number };
        releasedQie: string | null;
        quotedQie: string;
      };
      const page = `${origin()}/t/${id}`;
      const sent = `${amountText(t.from.amount, t.from.decimals)} ${t.from.symbol} on ${chainById(t.from.chainId).name}`;
      // A plan can land as another token, or on another chain; the lane lands native QIE on QIE.
      const out = t.kind === "plan" && t.to ? { symbol: t.to.symbol, decimals: t.to.decimals, chain: chainById(t.to.chainId).name } : { symbol: "QIE", decimals: 18, chain: "QIE" };
      const where: Record<string, string> = {
        started: "the deposit is on its way to the lane",
        filled: `it arrived on ${LANE_INFO[t.lane].name} and waits for its release, signed by the wallet that sent it (${t.user})`,
        partial: `it arrived on ${LANE_INFO[t.lane].name} and waits for its release, signed by the wallet that sent it (${t.user})`,
        burned: "released; QIE's bridge is paying the QIE on QIE",
        done: t.kind === "plan" ? `done: the ${out.symbol} is on ${out.chain}` : `done: ${amountText(t.releasedQie ?? t.quotedQie, 18)} QIE landed at ${t.user} on QIE`,
        refunded: `refunded on ${chainById(t.from.chainId).name}`,
        failed: "it failed; Todoku Bridge is looking at it",
        stalled: "it is taking longer than usual; Todoku Bridge is looking at it",
      };
      return result({ mode: "track", transfer: answer.data, page }, `Transfer ${id} (${sent} → about ${amountText(t.quotedQie, out.decimals)} ${out.symbol} on ${out.chain}): ${where[t.state] ?? t.state}. The card shows each step; the page is ${page}`);
    },
  );

  // ── Tools only the card calls (hidden from the model) ──

  server.registerTool(
    "bridge_tokens",
    {
      title: "Tokens the bridge can route",
      description: "Internal to the Todoku Bridge card: the token picker's list (popular, or a search).",
      inputSchema: z.object({ query: z.string().max(64).optional() }),
      annotations: { readOnlyHint: true },
      _meta: APP_ONLY,
    },
    async ({ query }) => {
      if (!rateLimit(`mcp-tokens:${ip}`, 120, 60_000).ok) return failure("Busy. Try again in a minute.");
      try {
        const evm = query && query.trim().length >= 2 ? await searchTokens(query) : await popularTokens();
        return result({ tokens: evm, qie: QIE_SIDE, nonEvm: NON_EVM_TOKENS }, "ok");
      } catch (error) {
        return failureFor(error);
      }
    },
  );

  server.registerTool(
    "bridge_deposit",
    {
      title: "Send it yourself",
      description: "Internal to the Todoku Bridge card: a deposit address for this transfer (from any wallet or exchange, on an EVM chain, Solana or Tron); the WQIE lands at the person's own EVM address on BNB Chain for the release.",
      inputSchema: z.object({
        from: z.object({ chainId: z.number().int(), address: z.string().max(64) }),
        amount: z.string().regex(/^\d{1,40}$/),
        user: evmAddress,
        origin: z.string().min(20).max(64).optional().describe("Solana or Tron: the person's own address there, for a refund"),
      }),
      _meta: APP_ONLY,
    },
    async ({ from, amount, user, origin: refundOn }) => {
      const answer = await bridgeApi.deposit<{ address: string; requestId: string; wqieOut: string; wqieMin: string; usdIn: number | null }>({ from, amount, user, origin: refundOn, slippageBps: null }, ip);
      return answer.ok ? result(answer.data, "ok") : failure(answer.error);
    },
  );

  server.registerTool(
    "bridge_relay_seen",
    {
      title: "Has the deposit arrived",
      description: "Internal to the Todoku Bridge card: what Relay has seen of a request (the deposit and the fill). With depositAddress, an open address's own request is found by the address (its id comes back as requestId).",
      inputSchema: z.object({ requestId: z.string().max(100), depositAddress: z.string().min(20).max(64).optional() }),
      annotations: { readOnlyHint: true },
      _meta: APP_ONLY,
    },
    async ({ requestId, depositAddress }) => {
      // Per caller (a new requestId each time can't get around it), and per request.
      if (!rateLimit(`mcp-relay:${ip}`, 120, 60_000).ok || !rateLimit(`mcp-relay:${requestId}`, 60, 60_000).ok) return failure("Busy. Try again in a minute.");
      let status: (Awaited<ReturnType<typeof relayStatus>> & { requestId?: string }) | null = await relayStatus(requestId).catch(() => null);
      if (depositAddress && !status?.inTx) status = (await relayByDepositAddress(depositAddress).catch(() => null)) ?? status;
      return result({ requestId: status?.requestId ?? requestId, state: status?.state ?? "unknown", inTx: status?.inTx ?? null, fillTx: status?.fillTx ?? null, refundTx: status?.refundTx ?? null }, "ok");
    },
  );

  server.registerTool(
    "bridge_record",
    {
      title: "Record a transaction",
      description: "Internal to the Todoku Bridge card: record the transfer once its first transaction exists (checked on chain or against Relay), then its release and finish.",
      inputSchema: z.object({
        create: z.record(z.string(), z.unknown()).optional(),
        id: transferId.optional(),
        burnTx: z.string().regex(/^0x[0-9a-fA-F]{64}$/).optional(),
        finishTx: z.string().regex(/^0x[0-9a-fA-F]{64}$/).optional(),
      }),
      _meta: APP_ONLY,
    },
    async ({ create, id, burnTx, finishTx }) => {
      if (create) {
        const answer = await bridgeApi.createTransfer<Record<string, unknown>>(create, ip);
        return answer.ok ? result({ transfer: answer.data }, "ok") : failure(answer.error);
      }
      if (id && (burnTx || finishTx)) {
        const answer = await bridgeApi.patchTransfer<Record<string, unknown>>(id, burnTx ? { burnTx } : { finishTx }, ip);
        return answer.ok ? result({ transfer: answer.data }, "ok") : failure(answer.error);
      }
      return failure("Nothing to record");
    },
  );

  server.registerTool(
    "bridge_view",
    {
      title: "Read a transfer",
      description: "Internal to the Todoku Bridge card: where a transfer stands now.",
      inputSchema: z.object({ id: transferId }),
      annotations: { readOnlyHint: true },
      _meta: APP_ONLY,
    },
    async ({ id }) => {
      const answer = await bridgeApi.transfer<Record<string, unknown> | null>(id, ip);
      return answer.ok && answer.data ? result({ transfer: answer.data }, "ok") : failure("No such transfer");
    },
  );

  server.registerTool(
    "bridge_release",
    {
      title: "The release",
      description: "Internal to the Todoku Bridge card: the release (burn) transaction for a filled transfer, sized to what arrived and what the wallet holds, and whether the wallet has the gas for it.",
      inputSchema: z.object({ id: transferId, user: evmAddress }),
      annotations: { readOnlyHint: true },
      _meta: APP_ONLY,
    },
    async ({ id, user }) => {
      const answer = await bridgeApi.transfer<{ lane: "bsc" | "eth"; state: string; wqieArrived: string | null; user: string } | null>(id, ip);
      if (!answer.ok || !answer.data) return failure("No such transfer");
      const t = answer.data;
      const owner = getAddress(user);
      if (t.user.toLowerCase() !== owner.toLowerCase()) return failure("Only the wallet that sent this transfer can release it.");
      if (t.state !== "filled" && t.state !== "partial") return failure(t.state === "started" ? "The deposit hasn't arrived on the lane yet." : "Nothing to release.");
      const lanes = await bridgeApi.lanes<{ bsc: { paused: boolean } }>(ip, true);
      if (t.lane === "bsc" && lanes.ok && lanes.data.bsc.paused) return failure("QIE's BNB Chain bridge is paused for a moment. Try again shortly.");
      const lane = LANE_INFO[t.lane];
      const client = publicClient(lane.chainId);
      const [held, native, gasPrice] = await Promise.all([
        client.readContract({ address: LANE_ADDR[t.lane].wqie as Address, abi: erc20Abi, functionName: "balanceOf", args: [owner] }),
        client.getBalance({ address: owner }),
        client.getGasPrice(),
      ]);
      const arrived = BigInt(t.wqieArrived ?? "0");
      const amount = arrived < held ? arrived : held;
      if (amount <= 0n) return failure("The bridge token from this transfer isn't in this wallet any more.");
      const gasNeeded = (lane.burnGas * gasPrice * 12n) / 10n;
      return result(
        {
          chainId: lane.chainId,
          tx: { to: LANE_ADDR[t.lane].bridge, data: encodeFunctionData({ abi: qieBridgeV1Abi, functionName: "burn", args: [amount] }), value: "0" },
          amount: amount.toString(),
          gas: { enough: native >= gasNeeded, have: formatEther(native), need: formatEther(gasNeeded), symbol: chainById(lane.chainId).native.symbol },
        },
        "ok",
      );
    },
  );

  server.registerTool(
    "bridge_cover",
    {
      title: "Fee cover",
      description:
        "Internal to the Todoku Bridge card: ask Todoku to send the network fee when the wallet has none, for the release (by transfer) or for the first steps on the source chain (proved by the token they spend). The bridge's own policy decides.",
      inputSchema: z.object({
        transferId: transferId.optional(),
        source: z.object({ steps: z.array(z.enum(["source", "burn"])).min(1).max(2), chainId: z.number().int(), user: evmAddress, token: z.string().max(64) }).optional(),
      }),
      _meta: APP_ONLY,
    },
    async ({ transferId: id, source }) => {
      if (!id && !source) return failure("Nothing to cover");
      const answer = await bridgeApi.drip<Record<string, unknown>>(id ? { transferId: id } : source, ip);
      return answer.ok ? result(answer.data, "ok") : failure(answer.error);
    },
  );

  server.registerTool(
    "bridge_chain",
    {
      title: "Read the chain",
      description: "Internal to the Todoku Bridge card: a wallet's balance of the chain's own coin, and whether a transaction has landed.",
      inputSchema: z.object({ chainId: z.number().int(), address: evmAddress.optional(), hash: z.string().regex(/^0x[0-9a-fA-F]{64}$/).optional() }),
      annotations: { readOnlyHint: true },
      _meta: APP_ONLY,
    },
    async ({ chainId, address, hash }) => {
      if (!BRIDGE_CHAINS.some((c) => c.id === chainId && c.kind === "evm")) return failure("Not a chain the card reads");
      if (!rateLimit(`mcp-chain:${ip}`, 240, 60_000).ok) return failure("Busy. Try again in a minute.");
      const client = publicClient(chainId);
      const [balance, receipt] = await Promise.all([
        address ? client.getBalance({ address: getAddress(address) }).catch(() => null) : null,
        hash ? client.getTransactionReceipt({ hash: hash as `0x${string}` }).catch(() => null) : null,
      ]);
      return result({ balance: balance === null ? null : balance.toString(), receipt: receipt ? receipt.status : null }, "ok");
    },
  );

  server.registerTool(
    "bridge_permit",
    {
      title: "Gasless USDC",
      description: "Internal to the Todoku Bridge card: hand a signed gasless-USDC authorisation to Relay (the person pays no gas on the source chain).",
      inputSchema: z.object({ endpoint: z.string().max(200), body: z.record(z.string(), z.unknown()), signature: z.string().max(300) }),
      _meta: APP_ONLY,
    },
    async (input) => {
      const answer = await bridgeApi.permit<Record<string, unknown>>(input, ip);
      return answer.ok ? result(answer.data, "ok") : failure(answer.error);
    },
  );

  return server;
}
