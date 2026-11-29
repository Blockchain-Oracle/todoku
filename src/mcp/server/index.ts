import { createHmac, timingSafeEqual } from "node:crypto";

import { McpServer } from "@modelcontextprotocol/server";
import { type Address, encodeFunctionData, erc20Abi, getAddress, isAddress, toHex } from "viem";
import { z } from "zod";

import { MCP, PAY } from "@/config/constants";
import { clientEnv, serverEnv } from "@/config/env";
import { COUNTRY_CURRENCY, SERVICES, type ServiceEntry, ngNetworkForPhone, serviceById } from "@/config/services";
import { todokuEscrowAbi } from "@/lib/abi/escrow";
import { type BillCard, EDIT_KEY_META, formatNaira, recipientLabel } from "@/mcp/bill-card";
import { isCompleteRecipient } from "@/lib/bills";
import { statusLabel } from "@/lib/order-copy";
import { describePlan } from "@/lib/plans";
import { listBeneficiaries } from "@/server/beneficiaries";
import { publicClient } from "@/server/chain/client";
import { QIE_NETWORKS } from "@/config/chain";
import { bridgeLink, shortfallUsd } from "@/lib/bridge";
import { activeChainId, activeNetwork, settlementToken } from "@/server/chain/network";
import { InboxError, inboxView, openInbox } from "@/server/inbox";
import { reportPayment } from "@/server/orders/report-payment";
import { maskName } from "@/server/crypto/pii";
import { orderHistory } from "@/server/orders/history";
import { GuardError, QuoteError, createQuote } from "@/server/orders/service";
import { orderById, transitionOrder } from "@/server/orders/transition";
import { orderView } from "@/server/orders/view";
import { cancelPayLink, createPayLink, payLinkView, replacePayLink } from "@/server/pay-links";
import { getPlans, verifyRecipient } from "@/server/providers/vtpass/catalog";
import { isVtpassConfigured } from "@/server/providers/vtpass/client";
import { fonbnkOpen } from "@/server/providers/fonbnk/open";
import { rateLimit } from "@/server/rate-limit";
import { type RateCurrency, currentRate } from "@/server/rates";
import { qiePerUsd } from "@/server/rates/qie";

import { type BridgeCatalog, claudeDomain, registerBridge } from "@/mcp/bridge";
import { mcpEndpoint } from "@/mcp/url";

import { cardFromOrder, cardFromPayLink, cardText } from "./card";
import { BILL_CARD_SHELL, BILL_CARD_VERSION } from "../generated/bill-card-html";

/**
 * The agent endpoint: Todoku as an MCP server, so an AI agent can pay a Nigerian bill for someone. It never
 * holds keys or money: a quote comes back as a pay link a person opens (`/p/<id>`), or, when the agent names the
 * wallet that will pay, as the unsigned transaction(s) for that wallet to sign. Every rule a payment on the website
 * meets applies here too (verification, caps, kill switches, including `surface:mcp`).
 */

const INSTRUCTIONS = [
  "Pay Nigerian bills with QIE, and bridge to QIE from ten chains.",
  "Todoku pays Nigerian airtime, data, electricity, TV and exam PINs with the QIE coin. The money waits in an escrow on QIE until the bill arrives, and comes back on its own if it doesn't.",
  "Flow: list_services (pick a service; pass serviceId to see its plans) → verify_recipient (meters, smartcards and JAMB profiles: the holder's name, the minimum, what's due) → quote → order_status.",
  "quote returns a pay link for a person to open and pay. To pay from a wallet you control, pass `payer`: you get the unsigned transaction(s) to sign within the quote's lifetime instead.",
  "Hosts that draw MCP Apps show quote and order_status as a Todoku card: the person can change the biller, amount, number, plan or note right on it before anyone pays (priced live in QIE), then pay right there: from their own wallet (scan the card's QR to connect, approve in the wallet), by sending QIE to the bill's own address from any wallet or exchange, or on Todoku's page. It follows the bill to Delivered. When it shows, point the person to it instead of repeating the link.",
  "To call off a pay link nobody has paid, use cancel_bill (or the card's Cancel).",
  "Signing in is optional. my_orders and my_recipients (and quote with savedRecipientId) ask the person to connect Todoku with their wallet first; after that, pay links are made in their name. A sign-in never moves money.",
  "No QIE yet? Todoku Bridge brings it from Ethereum, BNB Chain, Base, Arbitrum, Optimism, Polygon, Avalanche, Solana, Tron or TON: call bridge_quote (for example 5 USDC on Base), and the Todoku Bridge card lets the person pick a route, connect their own wallet and sign. Then make the bill with quote as usual. bridge_status shows where a transfer (t_…) stands.",
  "Never ask anyone for a private key. Amounts are in naira.",
].join("\n\n");

/**
 * The in-chat card (MCP Apps). Hosts cache a card by its URI, so a new card gets a new one; the old URI keeps serving
 * the current card for chats that drew it before (the card reads both result shapes).
 */
const BILL_CARD_URI = "ui://todoku/bill-card-v2.html";
const OLD_CARD_URIS = ["ui://todoku/bill-card-v1.html"];
const CARD_META = {
  ui: { resourceUri: BILL_CARD_URI },
  // Older spellings some hosts still read (the 2025 key and ChatGPT's alias).
  "ui/resourceUri": BILL_CARD_URI,
  "openai/outputTemplate": BILL_CARD_URI,
};
const MCP_APP_MIME = "text/html;profile=mcp-app";

const appOrigin = () => new URL(clientEnv.NEXT_PUBLIC_APP_URL).origin;

/** WalletConnect (Reown), for paying from the person's own wallet inside the card. */
const WALLETCONNECT_DOMAINS = [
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
const WALLETCONNECT_VERIFY = ["https://verify.walletconnect.org", "https://verify.walletconnect.com"];
/** The EVM chains Todoku Bridge signs on, asked for with QIE so one connection serves both cards. */
const BRIDGE_EVM_CHAINS = [1, 56, 8453, 42161, 10, 137, 43114];

/** What the bill card needs to connect a wallet: never a secret (the Reown id is public). */
function billCardConfig() {
  const network = QIE_NETWORKS[activeNetwork()];
  return {
    origin: appOrigin(),
    reownProjectId: clientEnv.NEXT_PUBLIC_REOWN_PROJECT_ID ?? "",
    chain: { id: network.id, name: network.name, rpcUrls: [...network.rpcUrls], explorerUrl: network.explorerUrl },
    chains: [network.id, ...BRIDGE_EVM_CHAINS],
  };
}

/** Todoku's logo for hosts that show a server's icon. */
function serverInfo() {
  const origin = appOrigin();
  return {
    name: "todoku",
    title: "Todoku",
    version: "1.1.0",
    websiteUrl: origin,
    icons: [
      { src: `${origin}/brand/todoku-512.png`, mimeType: "image/png", sizes: ["512x512"] },
      { src: `${origin}/brand/todoku-192.png`, mimeType: "image/png", sizes: ["192x192"] },
    ],
  };
}

/**
 * A bill card answer: plain lines for the model and text-only hosts, the card (plus extras) for the drawn card, and
 * the Edit key in `_meta`, which hosts hand to the card but not to the model.
 */
function cardResult(card: BillCard, extra: Record<string, unknown> = {}, editKey?: string) {
  return {
    content: [{ type: "text" as const, text: cardText(card) }],
    structuredContent: { ...card, ...extra },
    ...(editKey ? { _meta: { [EDIT_KEY_META]: editKey } } : {}),
  };
}

const KINDS = ["airtime", "data", "electricity", "tv", "exam"] as const;

/** Tools that need a signed-in wallet. The route answers 401 for them without a token, which starts the sign-in. */
export const PERSONAL_TOOLS: ReadonlySet<string> = new Set(["my_orders", "my_recipients"]);

export function needsSignIn(tool: string, args: unknown): boolean {
  if (PERSONAL_TOOLS.has(tool)) return true;
  const a = args as { savedRecipientId?: unknown; editKey?: unknown } | null;
  if (tool === "quote") return typeof a?.savedRecipientId === "string";
  // Without the card's key, cancelling needs the wallet that asked for the link.
  return tool === "cancel_bill" && typeof a?.editKey !== "string";
}

/**
 * The card's Edit is keyed to the chat that made the pay link: an HMAC of the link id that only quote and update_bill
 * hand out (order_status never does), so someone who was only sent the link can't change it.
 */
function editKeyFor(payLinkId: string): string | undefined {
  const secret = serverEnv().SESSION_SECRET;
  if (!secret) return undefined;
  return createHmac("sha256", secret).update(`pay-link-edit:${payLinkId}`).digest("base64url").slice(0, 32);
}

function editKeyMatches(payLinkId: string, key: string): boolean {
  const expected = editKeyFor(payLinkId);
  if (!expected) return false;
  const a = Buffer.from(key);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** One JSON answer, as text for any client (after an optional plain line) and as structured content. */
function result(data: Record<string, unknown>, lead?: string) {
  const json = JSON.stringify(data, null, 2);
  return { content: [{ type: "text" as const, text: lead ? `${lead}\n${json}` : json }], structuredContent: data };
}

function failure(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

function failureFor(error: unknown) {
  if (error instanceof GuardError && error.code === "possible_duplicate") {
    return failure(`possible_duplicate: ${error.message}. If this repeat is intended, call quote again with confirmRepeat: true.`);
  }
  if (error instanceof QuoteError || error instanceof GuardError) return failure(`${error.code}: ${error.message}`);
  console.error("[mcp] unexpected error", error);
  return failure("Something went wrong on Todoku's side. Try again in a moment.");
}

function describeService(service: ServiceEntry) {
  return {
    serviceId: service.id,
    name: service.name,
    kind: service.kind,
    country: service.country,
    currency: COUNTRY_CURRENCY[service.country],
    recipient: service.recipient === "none" ? null : service.recipient,
    choosesPlan: service.planBased,
    checksRecipient: service.verifiable,
    minimumNaira: service.minLocal ?? null,
    logoUrl: service.logo ? `${appOrigin()}/logos/${service.logo}` : null,
  };
}

const billFields = {
  serviceId: z.string().describe("From list_services"),
  recipient: z.string().max(32).optional().describe("Phone number, meter, smartcard or JAMB profile code (none for WAEC PINs)"),
  amountNaira: z
    .number()
    .positive()
    .max(10_000_000)
    .optional()
    .describe("For airtime and electricity, in the service's own currency (naira; shillings or cedis for airtime abroad)"),
  planCode: z.string().max(64).optional().describe("For data, TV and exam PINs: a code from list_services with serviceId"),
  meterType: z.enum(["prepaid", "postpaid"]).optional(),
  subscriptionType: z.enum(["renew", "change"]).optional().describe("TV: renew the current bouquet, or change to planCode"),
  quantity: z.number().int().min(1).max(12).optional().describe("TV months, or number of exam PINs"),
  contactPhone: z.string().max(20).optional().describe("Nigerian phone the provider texts the token or PIN to (needed for meters, TV and exams)"),
  confirmRepeat: z.boolean().optional().describe("Set true when the same amount to the same recipient within 24 hours is intended"),
};

/**
 * One server per request (stateless). `ip` scopes the rate limits to the caller; `wallet` is the signed-in wallet
 * (from a verified token), or null.
 */
export function createTodokuMcpServer(ip: string, wallet: string | null = null, bridge: BridgeCatalog | null = null, forClaude = false, caller: string = ip): McpServer {
  const signedIn = wallet && isAddress(wallet) ? getAddress(wallet) : null;
  const server = new McpServer(serverInfo(), { instructions: INSTRUCTIONS });

  // The card is a small page; its code (bill.js, plus the wallet's chunk) and the billers' logos load from Todoku's own
  // origin. Everything it reads goes through tools; the only other network it uses is WalletConnect's relay, for
  // paying from the person's own wallet.
  const cardHtml = BILL_CARD_SHELL.replace("__CARD_SRC__", `${appOrigin()}/mcp-card/bill.js?v=${BILL_CARD_VERSION}`).replace(
    "__CARD_CONFIG__",
    JSON.stringify(billCardConfig()).replace(/</g, "\\u003c"),
  );
  for (const [i, cardUri] of [BILL_CARD_URI, ...OLD_CARD_URIS].entries()) {
    server.registerResource(
      i === 0 ? "bill-card" : `bill-card-${i}`,
      cardUri,
      { title: "Todoku bill card", description: "A bill you can change in place and pay from your own wallet, by its own QIE address, or on Todoku's page", mimeType: MCP_APP_MIME },
      async (uri) => {
        const ui: Record<string, unknown> = {
          prefersBorder: false,
          csp: { connectDomains: [appOrigin(), ...WALLETCONNECT_DOMAINS], resourceDomains: [appOrigin()], frameDomains: WALLETCONNECT_VERIFY },
          permissions: { clipboardWrite: {} },
        };
        // One sandbox for every Todoku card in Claude, so a wallet connected in the bridge card is still connected here.
        if (forClaude) ui.domain = await claudeDomain(mcpEndpoint());
        return { contents: [{ uri: uri.href, mimeType: MCP_APP_MIME, text: cardHtml, _meta: { ui } }] };
      },
    );
  }

  server.registerTool(
    "list_services",
    {
      title: "List services",
      description:
        "What Todoku can pay: services by kind (Nigeria; plus Kenya and Ghana airtime when open, each with its country and currency). With serviceId, that service's plans (data bundles, TV bouquets, exam PIN types) and their codes.",
      inputSchema: z.object({
        kind: z.enum(KINDS).optional(),
        serviceId: z.string().optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ kind, serviceId }) => {
      if (serviceId) {
        const service = serviceById(serviceId);
        if (!service) return failure(`unknown_service: ${serviceId}`);
        if (!service.planBased) return result({ service: describeService(service), plans: [] });
        try {
          const plans = (await getPlans(service.providerServiceId)).slice(0, MCP.plansShown).map((plan) => {
            const view = describePlan(plan);
            return { planCode: plan.code, name: plan.name, amountNaira: plan.amount, size: view.size, validityDays: view.validityDays };
          });
          return result({ service: describeService(service), plans });
        } catch (error) {
          return failureFor(error);
        }
      }
      // Airtime abroad (Kenya, Ghana through Fonbnk, S14) is listed only while it's open here.
      const abroad = await fonbnkOpen().catch(() => false);
      const services = SERVICES.filter((s) => (s.country === "NG" || (abroad && s.provider === "fonbnk")) && (!kind || s.kind === kind)).map(
        describeService,
      );
      return result({ services });
    },
  );

  server.registerTool(
    "verify_recipient",
    {
      title: "Check who a bill is for",
      description:
        "Ask the provider who a meter, smartcard or JAMB profile belongs to before paying: the holder's name (masked), the minimum, what's owed, a TV card's due date and renewal price.",
      inputSchema: z.object({
        serviceId: z.string(),
        recipient: z.string().max(32),
        meterType: z.enum(["prepaid", "postpaid"]).optional(),
        planCode: z.string().max(64).optional().describe("JAMB: the PIN type"),
      }),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ serviceId, recipient, meterType, planCode }) => {
      const service = serviceById(serviceId);
      if (!service || !service.verifiable) return failure(`not_checkable: ${serviceId} has nothing to check before paying`);
      const digits = recipient.replace(/\D/g, "");
      const meter = service.kind === "electricity" ? (meterType ?? "prepaid") : undefined;
      if (!isCompleteRecipient(service, digits, meter)) return failure(`bad_request: that isn't a complete ${service.recipient.replace("_", " ")} number`);
      if (!rateLimit(`mcp-verify:${ip}`, MCP.verifyPerMinute, 60_000).ok || !rateLimit("mcp-verify:all", MCP.verifyPerMinuteAll, 60_000).ok) {
        return failure("rate_limited: wait a minute");
      }
      if (!isVtpassConfigured()) return failure("not_open: payments aren't open on this deployment yet");
      const type = meter ?? (service.recipient === "jamb_profile" ? planCode : undefined);
      try {
        const verified = await verifyRecipient(service.providerServiceId, digits, type);
        if (!verified.ok) return result({ found: false, problem: verified.problem });
        return result({
          found: true,
          holder: maskName(verified.holderName),
          canPay: verified.canVend !== false,
          minimumNaira: verified.minimumAmount,
          owedNaira: verified.outstanding ?? verified.arrears,
          dueDate: verified.dueDate,
          currentBouquet: verified.currentBouquet,
          renewalNaira: verified.renewalAmount,
        });
      } catch (error) {
        return failureFor(error);
      }
    },
  );

  server.registerTool(
    "quote",
    {
      title: "Price a bill",
      description:
        "Price a bill and return how to pay it. Without payer: a pay link (valid 72 hours) for a person to open and pay with QIE (made in the signed-in wallet's name when there is one). With payer: the unsigned transaction(s) for that wallet to sign before the price expires (about a minute).",
      inputSchema: z.object({
        ...billFields,
        savedRecipientId: z.string().uuid().optional().describe("A saved number from my_recipients, instead of recipient (needs sign-in)"),
        note: z.string().max(80).optional().describe("Pay link only: a short note shown to the payer"),
        payer: z.string().optional().describe("The wallet that will sign and pay; omit to get a pay link"),
        asset: z.enum(["QIE", "QUSDC"]).optional().describe("With payer: pay in QIE (default, one transaction) or QUSDC (approve, then pay)"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      _meta: CARD_META,
    },
    async (input) => {
      const caller = signedIn ? `wallet:${signedIn.toLowerCase()}` : ip;
      if (!rateLimit(`mcp-quote:${caller}`, MCP.quotesPerMinute, 60_000).ok || !rateLimit("mcp-quote:all", MCP.quotesPerMinuteAll, 60_000).ok) {
        return failure("rate_limited: wait a minute");
      }
      const service = serviceById(input.serviceId);
      if (!service) return failure(`unknown_service: ${input.serviceId}`);
      let recipient = input.recipient;
      let meterType = input.meterType;
      if (input.savedRecipientId) {
        if (!signedIn) return failure("sign_in_required: connect Todoku with your wallet to use saved numbers");
        const saved = (await listBeneficiaries(signedIn)).find((b) => b.id === input.savedRecipientId);
        if (!saved) return failure("not_found: no such saved number for this wallet");
        recipient = saved.recipient;
        meterType = meterType ?? ((saved.meterType as "prepaid" | "postpaid" | null) ?? undefined);
      }
      const line = {
        serviceId: input.serviceId,
        recipient,
        amountLocal: input.amountNaira,
        planCode: input.planCode,
        meterType,
        subscriptionType: input.subscriptionType,
        quantity: input.quantity,
        contactPhone: input.contactPhone,
        confirmRepeat: input.confirmRepeat,
      };
      try {
        if (!input.payer) {
          const link = await createPayLink({ ...line, note: input.note }, signedIn);
          const view = await payLinkView(link.id);
          if (!view) return failure("Something went wrong on Todoku's side. Try again in a moment.");
          return cardResult(
            cardFromPayLink(view),
            { next: "Give payUrl to the person paying (or let them use the card). Follow it with order_status { payLinkId }." },
            editKeyFor(link.id),
          );
        }
        if (!isAddress(input.payer)) return failure("bad_request: payer must be a wallet address");
        const payer = getAddress(input.payer);
        // A live quote holds its payer's daily cap: nobody gets to hold someone else's for long.
        if (!rateLimit(`mcp-quote:payer:${payer.toLowerCase()}`, MCP.quotesPerPayerPerMinute, 60_000).ok) {
          return failure("rate_limited: too many quotes for this wallet; wait a minute");
        }
        const asset = input.asset ?? "QIE";
        const quote = await createQuote({ ...line, payer, asset, surface: "mcp" });
        const args = [
          {
            payer,
            orderIds: [quote.chainOrderId as `0x${string}`],
            amounts: [BigInt(quote.amountQusdc)],
            expiry: BigInt(quote.expiry),
          },
          quote.signature as `0x${string}`,
        ] as const;
        // Ready for eth_sendTransaction as-is.
        const chainId = toHex(activeChainId());
        const tx = (to: Address, data: `0x${string}`, value = 0n) => ({ from: payer, to, data, value: toHex(value), chainId });
        if (asset === "QUSDC") {
          const token = settlementToken();
          const escrow = getAddress(quote.escrow);
          const allowance = await publicClient().readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [payer, escrow] });
          const amount = BigInt(quote.amountQusdc);
          if (allowance < amount) {
            // An approval can take longer than a price lives: approve first, then ask for a fresh price. This one is
            // let go at once so it holds nothing while the agent waits.
            await transitionOrder({ orderId: quote.orderId, from: ["quoted"], to: "expired", actor: "mcp", detail: { reason: "approve_first" } });
            const approve = (amount * BigInt(10_000 + PAY.approveBufferBps) + 9_999n) / 10_000n;
            return result(
              {
              approveFirst: true,
              amountNaira: quote.amountLocal,
              steps: [
                {
                  description: "Let the escrow take QUSDC for this bill",
                  tx: tx(token, encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [escrow, approve] })),
                },
              ],
              next: "Send this approval from payer, wait until it is confirmed, then call quote again with the same details.",
              },
              `Approve first: ${payer} must let the escrow take QUSDC (the one transaction below), wait until it is confirmed, then call quote again with the same details.`,
            );
          }
        }
        const steps = [
          {
            description: asset === "QIE" ? "Pay with QIE (the escrow swaps it on QIEDEX and returns what's left)" : "Pay with QUSDC",
            tx: tx(
              getAddress(quote.escrow),
              encodeFunctionData({ abi: todokuEscrowAbi, functionName: asset === "QIE" ? "payWithQIE" : "payWithQUSDC", args }),
              asset === "QIE" ? BigInt(quote.maxQieWei ?? "0") : 0n,
            ),
          },
        ];
        const order = await orderById(quote.orderId);
        if (!order) return failure("Something went wrong on Todoku's side. Try again in a moment.");
        const card = await cardFromOrder(await orderView(order));
        const expiresAt = new Date(quote.expiry * 1000).toISOString();
        return {
          content: [
            {
              type: "text" as const,
              text: `${cardText(card)}\nSign and send the transaction in steps from ${payer} before ${expiresAt}, then follow order_status { orderId: "${quote.orderId}" }.\n${JSON.stringify({ steps }, null, 2)}`,
            },
          ],
          structuredContent: {
            ...card,
            amountQusdc: quote.amountQusdc,
            maxQieWei: quote.maxQieWei ?? null,
            expiresAt,
            steps,
            next: "Sign and send each step in order from payer before expiresAt, then follow order_status { orderId }.",
          },
        };
      } catch (error) {
        return failureFor(error);
      }
    },
  );

  server.registerTool(
    "order_status",
    {
      title: "Follow an order",
      description: "Where an order or a pay link stands: waiting for payment, delivering, delivered or refunded, with the public receipt. Tokens and PINs are never returned here.",
      inputSchema: z.object({
        orderId: z.string().uuid().optional(),
        payLinkId: z.string().regex(/^[A-Za-z0-9_-]{8,32}$/).optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
      // The card calls this tool itself to stay current, so the model and the card both see it.
      _meta: CARD_META,
    },
    async ({ orderId, payLinkId }) => {
      try {
        return await orderStatus(orderId, payLinkId);
      } catch (error) {
        return failureFor(error);
      }
    },
  );

  server.registerTool(
    "update_bill",
    {
      title: "Change a pay link",
      description:
        "Used by the Todoku card: change an unpaid pay link's biller (same kind), amount, number, plan or note. It makes a fresh link (checked again) and closes the old one. Needs the editKey the card got from quote.",
      inputSchema: z.object({
        payLinkId: z.string().regex(/^[A-Za-z0-9_-]{8,32}$/),
        editKey: z.string().max(64),
        serviceId: z.string().max(64).optional().describe("Another biller of the same kind (MTN → Airtel)"),
        amountNaira: z.number().positive().max(10_000_000).optional(),
        recipient: z.string().max(32).optional(),
        planCode: z.string().max(64).optional(),
        note: z.string().max(80).nullable().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      // Only the card calls this; hosts keep it out of the model's tool list.
      _meta: { ui: { resourceUri: BILL_CARD_URI, visibility: ["app"] } },
    },
    async (input) => {
      if (!editKeyMatches(input.payLinkId, input.editKey)) return failure("forbidden: this card can't change that pay link");
      // Counted per link (the card's own), not per caller: hosted chat apps share IPs. The global cap still holds.
      if (!rateLimit(`mcp-edit:${input.payLinkId}`, MCP.editsPerLinkPerMinute, 60_000).ok || !rateLimit("mcp-quote:all", MCP.quotesPerMinuteAll, 60_000).ok) {
        return failure("rate_limited: wait a minute");
      }
      try {
        const fresh = await replacePayLink(input.payLinkId, {
          serviceId: input.serviceId,
          recipient: input.recipient,
          amountLocal: input.amountNaira,
          planCode: input.planCode,
          note: input.note,
        });
        const view = await payLinkView(fresh.id);
        if (!view) return failure("Something went wrong on Todoku's side. Try again in a moment.");
        return cardResult(cardFromPayLink(view), { replaced: input.payLinkId }, editKeyFor(fresh.id));
      } catch (error) {
        return failureFor(error);
      }
    },
  );

  server.registerTool(
    "price_bill",
    {
      title: "Preview a change to a pay link",
      description:
        "Used by the Todoku card while the person edits: the price of a bill in QIE now, the minimum, the holder's name for meters and smartcards, and the network a phone number is on. Reads only; nothing changes until update_bill.",
      inputSchema: z.object({
        payLinkId: z.string().regex(/^[A-Za-z0-9_-]{8,32}$/),
        editKey: z.string().max(64),
        serviceId: z.string().max(64),
        amountNaira: z.number().positive().max(10_000_000).optional(),
        planCode: z.string().max(64).optional(),
        recipient: z.string().max(32).optional(),
        meterType: z.enum(["prepaid", "postpaid"]).optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: true },
      _meta: { ui: { resourceUri: BILL_CARD_URI, visibility: ["app"] } },
    },
    async (input) => {
      if (!editKeyMatches(input.payLinkId, input.editKey)) return failure("forbidden: this card can't change that pay link");
      if (!rateLimit(`mcp-price:${input.payLinkId}`, MCP.pricesPerLinkPerMinute, 60_000).ok) return failure("rate_limited: wait a minute");
      try {
        return result(await priceBill(input, input.payLinkId));
      } catch (error) {
        return failureFor(error);
      }
    },
  );

  server.registerTool(
    "cancel_bill",
    {
      title: "Cancel a pay link",
      description:
        "Call off a pay link nobody has paid, so it can't be paid. Allowed for whoever made it: the Todoku card (its Cancel button) or the signed-in wallet that asked for it. Refused once it's paid or while someone is paying.",
      inputSchema: z.object({
        payLinkId: z.string().regex(/^[A-Za-z0-9_-]{8,32}$/),
        editKey: z.string().max(64).optional().describe("Sent by the card; agents leave it out and sign in instead"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      _meta: CARD_META,
    },
    async ({ payLinkId, editKey }) => {
      const caller = signedIn ? `wallet:${signedIn.toLowerCase()}` : ip;
      const bucket = editKey ? `mcp-edit:${payLinkId}` : `mcp-quote:${caller}`;
      if (!rateLimit(bucket, editKey ? MCP.editsPerLinkPerMinute : MCP.quotesPerMinute, 60_000).ok) return failure("rate_limited: wait a minute");
      try {
        const view = await payLinkView(payLinkId);
        if (!view) return failure("not_found: no such pay link");
        const byKey = Boolean(editKey && editKeyMatches(payLinkId, editKey));
        const byWallet = Boolean(signedIn && view.requester && view.requester.toLowerCase() === signedIn.toLowerCase());
        if (!byKey && !byWallet) {
          return failure("forbidden: only whoever made this pay link can cancel it (the card's Cancel, or the wallet that asked for it)");
        }
        if (view.cancelled) return cardResult(cardFromPayLink(view));
        await cancelPayLink(payLinkId);
        const after = await payLinkView(payLinkId);
        return after ? cardResult(cardFromPayLink(after)) : failure("not_found: no such pay link");
      } catch (error) {
        return failureFor(error);
      }
    },
  );

  // ── Paying right in the card (only the card calls these; hosts keep them out of the model's tool list) ──

  server.registerTool(
    "bill_pay_tx",
    {
      title: "Price a pay link for a wallet",
      description:
        "Used by the Todoku card's Pay from your wallet: prices the pay link for the connected wallet and returns the one transaction to send on QIE (the escrow's payWithQIE). The wallet approves it; Todoku never signs.",
      inputSchema: z.object({
        payLinkId: z.string().regex(/^[A-Za-z0-9_-]{8,32}$/),
        payer: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      _meta: { ui: { resourceUri: BILL_CARD_URI, visibility: ["app"] } },
    },
    async ({ payLinkId, payer: raw }) => {
      const payer = getAddress(raw);
      if (
        !rateLimit(`mcp-cardpay:${payLinkId}`, MCP.cardPaysPerLinkPerMinute, 60_000).ok ||
        !rateLimit(`mcp-quote:payer:${payer.toLowerCase()}`, MCP.quotesPerPayerPerMinute, 60_000).ok ||
        !rateLimit("mcp-quote:all", MCP.quotesPerMinuteAll, 60_000).ok
      ) {
        return failure("rate_limited: wait a minute");
      }
      try {
        const quote = await createQuote({ serviceId: "", payer, asset: "QIE", surface: "pay_link", payLinkId });
        const maxQieWei = BigInt(quote.maxQieWei ?? "0");
        const balance = await publicClient().getBalance({ address: payer });
        if (balance < maxQieWei) {
          // Let the price go at once: it holds the payer's daily cap while it lives.
          await transitionOrder({ orderId: quote.orderId, from: ["quoted"], to: "expired", actor: "mcp", detail: { reason: "not_enough_qie" } });
          const perUsd = await qiePerUsd().catch(() => null);
          const gap = Number(maxQieWei - balance) / 1e18;
          const usd = shortfallUsd(gap, perUsd ? 1 / perUsd : null);
          return result(
            { notEnough: true, haveQie: Number(balance) / 1e18, needQie: Number(maxQieWei) / 1e18, bridgeUrl: bridgeLink({ usd, recipient: payer }) },
            `not_enough_qie: ${payer} has ${(Number(balance) / 1e18).toFixed(3)} QIE; this bill needs up to ${(Number(maxQieWei) / 1e18).toFixed(3)} QIE.`,
          );
        }
        const data = encodeFunctionData({
          abi: todokuEscrowAbi,
          functionName: "payWithQIE",
          args: [
            { payer, orderIds: [quote.chainOrderId as `0x${string}`], amounts: [BigInt(quote.amountQusdc)], expiry: BigInt(quote.expiry) },
            quote.signature as `0x${string}`,
          ],
        });
        return result({
          orderId: quote.orderId,
          expiresAt: new Date(quote.expiry * 1000).toISOString(),
          maxQie: Number(maxQieWei) / 1e18,
          tx: { to: getAddress(quote.escrow), data, value: maxQieWei.toString() },
        });
      } catch (error) {
        return failureFor(error);
      }
    },
  );

  server.registerTool(
    "bill_paid",
    {
      title: "Report a card payment",
      description: "Used by the Todoku card once the wallet has sent the payment: Todoku reads that transaction from QIE (it never trusts the hash alone) and the card follows the order.",
      inputSchema: z.object({ orderId: z.string().uuid(), txHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      _meta: { ui: { resourceUri: BILL_CARD_URI, visibility: ["app"] } },
    },
    async ({ orderId, txHash }) => {
      if (!rateLimit(`mcp-report:${orderId}`, MCP.cardReportsPerOrderPerMinute, 60_000).ok) return failure("rate_limited: wait a minute");
      try {
        const reported = await reportPayment(orderId, txHash);
        if (!reported.ok) return failure(`${reported.error}: this order can't take a payment report`);
        return cardResult(await cardFromOrder(reported.order), { state: reported.order.status });
      } catch (error) {
        return failureFor(error);
      }
    },
  );

  server.registerTool(
    "bill_address",
    {
      title: "A pay link's own QIE address",
      description:
        "Used by the Todoku card's Send QIE: opens this bill's own address on QIE. Sending QIE there from any wallet or exchange pays the bill; anything that can't pay it goes back to refundTo. With orderId instead, where that address stands (received so far, paid).",
      inputSchema: z.object({
        payLinkId: z.string().regex(/^[A-Za-z0-9_-]{8,32}$/).optional(),
        refundTo: z.string().regex(/^0x[0-9a-fA-F]{40}$/).optional(),
        orderId: z.string().uuid().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      _meta: { ui: { resourceUri: BILL_CARD_URI, visibility: ["app"] } },
    },
    async ({ payLinkId, refundTo, orderId }) => {
      try {
        if (orderId) {
          if (!rateLimit(`mcp-status:${ip}`, MCP.statusChecksPerMinute, 60_000).ok) return failure("rate_limited: wait a minute");
          const view = await inboxView(orderId);
          return view ? result({ ...view }) : failure("not_found: no such address");
        }
        if (!payLinkId || !refundTo) return failure("bad_request: pass payLinkId and refundTo, or orderId");
        if (!rateLimit(`mcp-address:${payLinkId}`, MCP.cardAddressesPerLinkPerTenMinutes, 10 * 60_000).ok || !rateLimit("mcp-quote:all", MCP.quotesPerMinuteAll, 60_000).ok) {
          return failure("rate_limited: wait a few minutes");
        }
        const view = await openInbox({ serviceId: "", surface: "pay_link", payLinkId }, refundTo);
        return result({ ...view });
      } catch (error) {
        if (error instanceof InboxError) return failure(`${error.code}: ${error.message}`);
        return failureFor(error);
      }
    },
  );

  server.registerTool(
    "my_orders",
    {
      title: "My orders",
      description:
        "The signed-in wallet's latest orders, newest first: what, which number (last digits), how much, and where each stands. Needs sign-in (Todoku asks the person to connect their wallet). For one order's card, call order_status with its orderId.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(MCP.myOrdersMax).optional(),
        filter: z.enum(["all", "active", "delivered", "refunded"]).optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ limit, filter }) => {
      if (!signedIn) return failure("sign_in_required: connect Todoku with your wallet first");
      try {
        const page = await orderHistory(signedIn, { filter: filter ?? "all", limit: limit ?? 10 });
        const orders = page.items.map((item) => ({
          orderId: item.id,
          service: item.service.name,
          kind: item.kind,
          recipient: recipientLabel(serviceById(item.service.id)?.recipient ?? "phone", item.recipientLast4),
          plan: item.planName,
          amountNaira: item.amountLocal,
          status: statusLabel(item.status).label,
          at: item.createdAt,
        }));
        const lines = orders.map(
          (o) => `- ${o.service} ${o.kind}, ${o.recipient}${o.plan ? `, ${o.plan}` : ""}: ${formatNaira(o.amountNaira)}, ${o.status} on ${o.at.slice(0, 10)} (orderId ${o.orderId})`,
        );
        return {
          content: [{ type: "text" as const, text: orders.length ? `Latest orders:\n${lines.join("\n")}` : "No orders from this wallet yet." }],
          structuredContent: { wallet: signedIn, orders },
        };
      } catch (error) {
        return failureFor(error);
      }
    },
  );

  server.registerTool(
    "my_recipients",
    {
      title: "My saved numbers",
      description:
        "Numbers the signed-in wallet saved (phones, meters, TV cards), with labels like Mum or Shop. Needs sign-in. Pass savedRecipientId to quote to pay one without typing the number; the full number never leaves Todoku.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      if (!signedIn) return failure("sign_in_required: connect Todoku with your wallet first");
      try {
        const recipients = (await listBeneficiaries(signedIn)).map((b) => ({
          savedRecipientId: b.id,
          label: b.label,
          serviceId: b.service.id,
          service: b.service.name,
          kind: b.service.kind,
          recipient: recipientLabel(b.kind, b.last4),
          holder: b.holderMasked,
          lastUsedAt: b.lastUsedAt,
        }));
        const lines = recipients.map((r) => `- ${r.label}: ${r.service} ${r.kind}, ${r.recipient}${r.holder ? ` (${r.holder})` : ""} (savedRecipientId ${r.savedRecipientId}, serviceId ${r.serviceId})`);
        return {
          content: [{ type: "text" as const, text: recipients.length ? `Saved numbers:\n${lines.join("\n")}` : "No saved numbers yet. They are saved from the receipt after a payment." }],
          structuredContent: { recipients },
        };
      } catch (error) {
        return failureFor(error);
      }
    },
  );

  // Todoku Bridge's tools and card (bridge_quote, bridge_status), passed through to the bridge's own MCP server, after
  // Todoku's own. The bridge counts each caller apart: the signed-in wallet, or the chat app's address.
  if (bridge) registerBridge(server, bridge, { ip: caller, connectorUrl: mcpEndpoint(), forClaude });

  return server;
}

/** order_status: an order (by id) or a pay link (by id), in public terms only, as a bill card. */
async function orderStatus(orderId: string | undefined, payLinkId: string | undefined) {
  if (payLinkId) {
    let view = await payLinkView(payLinkId);
    if (!view) return failure("not_found: no such pay link");
    // An edited link points at its replacement: follow it, so an old card (or the model) sees the bill that's live.
    for (let hops = 0; view.replacedBy && hops < 5; hops++) {
      const next = await payLinkView(view.replacedBy);
      if (!next) break;
      view = next;
    }
    return cardResult(cardFromPayLink(view), { linkStatus: view.status, ...(view.id !== payLinkId ? { replacedLink: payLinkId } : {}) });
  }
  if (!orderId) return failure("bad_request: pass orderId or payLinkId");
  const order = await orderById(orderId);
  if (!order) return failure("not_found: no such order");
  const view = await orderView(order);
  return cardResult(await cardFromOrder(view), {
    state: view.status,
    ...(view.testMode ? { testMode: "Delivered by VTpass’s test system (Todoku runs in Test mode until VTpass live access opens)" } : {}),
    paidAt: view.paidAt,
    deliveredAt: view.deliveredAt,
    transactions: view.tx,
  });
}

type PriceInput = {
  serviceId: string;
  amountNaira?: number;
  planCode?: string;
  recipient?: string;
  meterType?: "prepaid" | "postpaid";
};

/**
 * price_bill: what the card shows while someone edits, without making anything. The QIE amount is an estimate at
 * today's rate (the pay page prices it exactly when they pay).
 */
async function priceBill(input: PriceInput, payLinkId: string) {
  const service = serviceById(input.serviceId);
  if (!service) throw new QuoteError("unknown_service", `Unknown service ${input.serviceId}`);
  const currency = COUNTRY_CURRENCY[service.country] as RateCurrency;

  let amount = input.amountNaira ?? null;
  let plan: string | null = null;
  if (service.planBased && input.planCode) {
    const found = (await getPlans(service.providerServiceId)).find((p) => p.code === input.planCode);
    if (!found) return { problem: "That plan isn't offered any more. Pick another." };
    amount = found.amount;
    plan = found.name;
  }
  const minimum = service.planBased ? null : (service.minLocal ?? null);
  const problem = amount !== null && minimum !== null && amount < minimum ? `The least ${service.name} takes is ${formatNaira(minimum)}.` : null;

  // A phone number on another network: airtime follows it (data plans belong to one network).
  const digits = (input.recipient ?? "").replace(/\D/g, "");
  let network: { serviceId: string; name: string } | null = null;
  if (service.recipient === "phone" && service.country === "NG" && (service.kind === "airtime" || service.kind === "data") && digits.length >= 11) {
    const on = ngNetworkForPhone(digits);
    const moved = on ? serviceById(`ng-${service.kind}-${on}`) : undefined;
    if (moved && moved.id !== service.id) network = { serviceId: moved.id, name: moved.name };
  }

  // The holder's name, for meters, smartcards and JAMB profiles, once the number is complete.
  let holder: string | null = null;
  let checkProblem: string | null = null;
  const meter = service.kind === "electricity" ? (input.meterType ?? "prepaid") : undefined;
  if (service.verifiable && digits && isCompleteRecipient(service, digits, meter) && isVtpassConfigured()) {
    const allowed =
      rateLimit(`mcp-verify-link:${payLinkId}`, MCP.verifiesPerLinkPerMinute, 60_000).ok && rateLimit("mcp-verify:all", MCP.verifyPerMinuteAll, 60_000).ok;
    if (allowed) {
      const type = meter ?? (service.recipient === "jamb_profile" ? input.planCode : undefined);
      const verified = await verifyRecipient(service.providerServiceId, digits, type).catch(() => null);
      if (verified?.ok) holder = maskName(verified.holderName);
      else if (verified) checkProblem = verified.problem ?? "Not found with the provider";
    }
  }

  let qie: number | null = null;
  if (amount !== null) {
    const [rate, perUsd] = await Promise.all([currentRate(currency).catch(() => null), qiePerUsd().catch(() => null)]);
    if (rate && perUsd) qie = Math.round(((amount * perUsd) / rate.localPerUsd) * 100) / 100;
  }

  return {
    serviceId: service.id,
    amountNaira: amount,
    currency,
    plan,
    qieEstimate: qie,
    minimumNaira: minimum,
    problem,
    network,
    holder,
    checkProblem,
  };
}
