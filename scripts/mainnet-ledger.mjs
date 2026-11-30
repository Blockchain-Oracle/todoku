// Writes MAINNET.md: every QIE mainnet transaction that touches Todoku's contracts and wallets, read from the
// QIE explorer (Blockscout API v2), and every Todoku Bridge transfer, read from the bridge's public API. Run
// `pnpm ledger` after new activity; the file is plain Markdown so people and AI readers can follow each hash to its
// explorer.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const API = "https://mainnet.qie.digital/api/v2";
const EXPLORER = "https://mainnet.qie.digital";

/** Every address the ledger follows. `kind` decides how its transactions are described. */
const TRACKED = [
  { address: "0x2a2fD1193f51Bca1ABF85012316F3e835E6eE2a5", label: "Production escrow", kind: "escrow", env: "production" },
  { address: "0xff54634a5f27D7770Cd4C63dff46D3b0dce6a783", label: "Staging escrow", kind: "escrow", env: "staging" },
  { address: "0xd97837d5f7E0aAD0648E262FA0d374Ef9756934a", label: "NGN/USD rate feed", kind: "feed", env: "production" },
  { address: "0xAb7f32424A61A67a8B7710DD01BC50F91C303049", label: "Operator (production)", kind: "wallet", env: "production" },
  { address: "0x3A39BE2C629F37b069BB2fD2602F9D3f4b040336", label: "Operator (staging)", kind: "wallet", env: "staging" },
  { address: "0xD2Ab8637423196a0769851417c08352294BF60a9", label: "Rewards (cashback and invites)", kind: "wallet", env: "production" },
  { address: "0xb4d9538C9A2E6d67a6dE5602EB0E107563bFe704", label: "Treasury (revenue)", kind: "wallet", env: "production" },
  { address: "0xdA5e9DD839F057E3AA68c0B15dACC681Be32B8c1", label: "Todoku Bridge fee cover", kind: "wallet", env: "bridge" },
  // A bill's own address (PayInbox) is made and paid through its factory: the operator calls deployAndPay or deployAndSweep.
  { address: "0x48cdD08c7Ac1d116543946CFDEa2A89817Dcaaff", label: "Bill addresses (production)", kind: "inbox", env: "production" },
  { address: "0x2FB95c2c28a810E4F65f4f62Fcb4Dc0855dde968", label: "Bill addresses (staging)", kind: "inbox", env: "staging" },
];
const DRIP = "0xda5e9dd839f057e3aa68c0b15dacc681be32b8c1";

/** Transactions outside the tracked addresses that belong in the story (how the first QIE arrived). */
const EXTRA = [
  {
    hash: "0xee946aca40e7d7742e4b99ebff4945e7625d451a2e96145331ffa9e031f33d65",
    what: "12.449 QIE bridged in from BNB Chain (WQIE burned on BSC, native QIE released by QIE Bridge) to the funding wallet",
  },
];
const FUNDING_WALLET = { address: "0x481231a8DFE80B16Cdf823116eB62a71342b3210", label: "Funding wallet" };

const QUSDC = "0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5".toLowerCase();
const tracked = new Map(TRACKED.map((t) => [t.address.toLowerCase(), t]));
const nameOf = (address) => {
  if (!address) return "—";
  const a = address.toLowerCase();
  if (tracked.has(a)) return tracked.get(a).label;
  if (a === FUNDING_WALLET.address.toLowerCase()) return FUNDING_WALLET.label;
  return `\`${address.slice(0, 6)}…${address.slice(-4)}\``;
};

async function get(path) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(`${API}${path}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
      if (res.ok) return res.json();
    } catch {
      // A dropped connection or a timeout: try again below.
    }
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  throw new Error(`QIE explorer did not answer ${path}`);
}

async function allPages(path) {
  const items = [];
  let params = null;
  do {
    const query = params ? `?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}` : "";
    const page = await get(`${path}${query}`);
    items.push(...(page.items ?? []));
    params = page.next_page_params;
  } while (params);
  return items;
}

const qie = (wei) => Number(BigInt(wei ?? "0")) / 1e18;
const fmtQie = (n) => `${n.toLocaleString("en-US", { maximumFractionDigits: 6 })} QIE`;
const param = (tx, name) => tx.decoded_input?.parameters?.find((p) => p.name === name)?.value;

function describe(tx, transfers) {
  const to = tx.to?.hash?.toLowerCase();
  const from = tx.from?.hash?.toLowerCase();
  const method = tx.method ?? "";
  const target = to ? tracked.get(to) : undefined;
  const qusdc = transfers
    .filter((t) => t.token?.address_hash?.toLowerCase() === QUSDC || t.token?.address?.toLowerCase() === QUSDC)
    .map((t) => Number(t.total?.value ?? 0) / 1e6);
  const moved = qusdc.length ? `${qusdc.reduce((a, b) => a + b, 0).toFixed(6)} QUSDC` : "";

  if (tx.created_contract) return { kind: "Deploy", what: `Deployed ${tx.created_contract.name ?? "a contract"}: ${nameOf(tx.created_contract.hash)}` };
  if (target?.kind === "feed" && method === "updateAnswer") {
    const answer = Number(param(tx, "answer") ?? 0);
    const naira = answer ? (1e8 / answer).toLocaleString("en-US", { maximumFractionDigits: 2 }) : "?";
    return { kind: "Rate", what: `Naira rate published on chain: ₦${naira} per US dollar (answer ${answer})` };
  }
  if (target?.kind === "inbox") {
    const env = target.env;
    const map = {
      deployAndPay: ["Payment", `Bill paid by sending QIE to its own address: the address paid the ${env} escrow`],
      deployAndSweep: ["Refund", `A bill's own address sent everything back to its refund address (${env})`],
      deploy: ["Escrow", `A bill's own address deployed (${env})`],
    };
    const [kind, what] = map[method] ?? ["Escrow", `${method || "call"} on the ${env} bill addresses`];
    return { kind, what: moved ? `${what} (${moved})` : what };
  }
  if (target?.kind === "escrow") {
    const env = target.env;
    const map = {
      payWithQIE: ["Payment", `Bill paid in QIE, swapped on QIEDEX and held in the ${env} escrow`],
      payWithQUSDC: ["Payment", `Bill paid in QUSDC and held in the ${env} escrow`],
      release: ["Release", `Bill delivered: released to the treasury from the ${env} escrow`],
      refund: ["Refund", `Bill failed: refunded to the payer by the ${env} escrow`],
      reclaim: ["Reclaim", `Payer took the money back after the reclaim delay (${env})`],
      fundPotWithQIE: ["Drop", `Airtime drop funded in QIE (${env})`],
      fundPotWithQUSDC: ["Drop", `Airtime drop funded in QUSDC (${env})`],
      claimFromPot: ["Drop", `Drop claimed without gas: the operator reserved a held order (${env})`],
      reclaimPot: ["Drop", `Unclaimed drop money returned to its funder (${env})`],
      pause: ["Admin", `Intake paused (${env})`],
      unpause: ["Admin", `Intake resumed (${env})`],
    };
    const [kind, what] = map[method] ?? ["Escrow", `${method || "call"} on the ${env} escrow`];
    return { kind, what: moved ? `${what} (${moved})` : what };
  }
  if (Number(tx.value ?? 0) > 0 && (!tx.decoded_input || method === "")) {
    const amount = fmtQie(qie(tx.value));
    if (from === tracked.get("0xd2ab8637423196a0769851417c08352294bf60a9")?.address.toLowerCase())
      return { kind: "Reward", what: `Cashback or invite reward paid: ${amount} to ${nameOf(tx.to?.hash)}` };
    if (from === DRIP) return { kind: "Bridge", what: `Todoku Bridge covered a network fee on QIE: ${amount} to ${nameOf(tx.to?.hash)}` };
    if (to && tracked.has(to)) {
      const label = tracked.get(to).label;
      const purpose = label.startsWith("Rewards")
        ? "as its cashback and invite float"
        : to === DRIP
          ? "so the bridge can cover the next step's network fee for people who arrive with none"
          : "for network fees";
      return { kind: "Funding", what: `${amount} sent to ${nameOf(tx.to.hash)} ${purpose}` };
    }
    return { kind: "Transfer", what: `${amount} from ${nameOf(tx.from.hash)} to ${nameOf(tx.to?.hash)}` };
  }
  return { kind: "Other", what: `${method || "call"}: ${nameOf(tx.from?.hash)} → ${nameOf(tx.to?.hash)}` };
}

const seen = new Map();
for (const t of TRACKED) {
  for (const tx of await allPages(`/addresses/${t.address}/transactions`)) seen.set(tx.hash, tx);
}
for (const extra of EXTRA) seen.set(extra.hash, { ...(await get(`/transactions/${extra.hash}`)), _what: extra.what });

const rows = [];
for (const tx of seen.values()) {
  if (tx.status && tx.status !== "ok") continue;
  const transfers = tx._what ? [] : (await get(`/transactions/${tx.hash}/token-transfers`)).items ?? [];
  const d = tx._what ? { kind: "Funding", what: tx._what } : describe(tx, transfers);
  rows.push({ time: tx.timestamp, block: tx.block_number ?? tx.block, hash: tx.hash, ...d, fee: qie(tx.fee?.value) });
}
rows.sort((a, b) => (a.time < b.time ? -1 : 1));

const balances = [];
for (const t of TRACKED) {
  const info = await get(`/addresses/${t.address}`);
  balances.push({ ...t, balance: qie(info.coin_balance), verified: info.is_verified, name: info.name });
}

// ── Todoku Bridge transfers ─────────────────────────────────────────────────────────────────────────────────
// The bridge lists its latest transfers; each one is also re-read by id from the last MAINNET.md, so a transfer
// stays here after it scrolls off that list. If the bridge doesn't answer, the previous section is kept as it was.
const BRIDGE_API = "https://bridge.todokupay.xyz/api";
const CHAINS = {
  1: ["Ethereum", "https://etherscan.io/tx/"],
  10: ["Optimism", "https://optimistic.etherscan.io/tx/"],
  56: ["BNB Chain", "https://bscscan.com/tx/"],
  137: ["Polygon", "https://polygonscan.com/tx/"],
  1990: ["QIE", `${EXPLORER}/tx/`],
  8453: ["Base", "https://basescan.org/tx/"],
  42161: ["Arbitrum", "https://arbiscan.io/tx/"],
  43114: ["Avalanche", "https://snowtrace.io/tx/"],
  792703809: ["Solana", "https://solscan.io/tx/"],
  728126428: ["Tron", "https://tronscan.org/#/transaction/"],
  224235520: ["TON", "https://tonviewer.com/transaction/"],
};
/** Where a QIE Bridge lane's WQIE lands, burns and is released from. */
const LANE_CHAIN = { bsc: 56, eth: 1 };
const chainName = (id) => CHAINS[id]?.[0] ?? `chain ${id}`;
const txLink = (label, hash, chainId) =>
  CHAINS[chainId] ? `[${label} (${chainName(chainId)})](${CHAINS[chainId][1]}${hash})` : `${label} (${chainName(chainId)}) \`${hash}\``;
const units = (raw, decimals) => (Number(BigInt(raw ?? "0")) / 10 ** decimals).toLocaleString("en-US", { maximumFractionDigits: 6 });

async function bridgeGet(path) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${BRIDGE_API}${path}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
      if (res.ok) return res.json();
      if (res.status === 404) return null;
    } catch {
      // Try again below.
    }
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  throw new Error(`Todoku Bridge did not answer ${path}`);
}

const previous = existsSync(new URL("../MAINNET.md", import.meta.url)) ? readFileSync(new URL("../MAINNET.md", import.meta.url), "utf8") : "";
const previousBridge = previous.match(/## Todoku Bridge transfers\n[\s\S]*?(?=\n## |$)/)?.[0] ?? null;

let bridgeTransfers = null;
try {
  const byId = new Map();
  for (const t of (await bridgeGet("/transfers"))?.transfers ?? []) byId.set(t.id, t);
  for (const id of new Set(previousBridge?.match(/t_[a-z0-9]{16}/g) ?? [])) {
    if (byId.has(id)) continue;
    const t = await bridgeGet(`/transfers/${id}`);
    if (t?.id) byId.set(t.id, t);
  }
  bridgeTransfers = [...byId.values()].filter((t) => t.state === "done" || t.state === "partial").sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
} catch (error) {
  console.warn(`Todoku Bridge transfers kept from the last MAINNET.md: ${error.message}`);
}

/** Every hash a transfer recorded, in the order it happened, with the chain it's on. */
function bridgeSteps(t) {
  const laneChain = LANE_CHAIN[t.lane] ?? 56;
  const steps = (t.legs ?? []).filter((l) => l.tx).map((l) => [l.label ?? "Step", l.tx, l.chainId]);
  const seen = new Set(steps.map(([, hash]) => hash));
  const fromTx = [
    ["Send", t.tx?.source, t.from.chainId],
    ["Relay fill", t.tx?.fill, laneChain],
    ["Burn on QIE Bridge", t.tx?.burn, laneChain],
    ["Release", t.tx?.release, 1990],
    ["Last step", t.tx?.finish, 1990],
    ["Refund", t.tx?.refund, t.from.chainId],
  ];
  for (const [label, hash, chainId] of fromTx) if (hash && !seen.has(hash)) steps.push([label, hash, chainId]);
  return steps;
}

function bridgeRow(t) {
  const sent = `${units(t.from.amount, t.from.decimals)} ${t.from.symbol} on ${chainName(t.from.chainId)}`;
  const symbol = t.to?.symbol ?? (t.deliver === "wqie" ? "WQIE" : "QIE");
  const received = t.releasedQie
    ? `${units(t.releasedQie, t.to?.decimals ?? 18)} ${symbol} on QIE`
    : t.wqieArrived
      ? `${units(t.wqieArrived, 18)} WQIE on ${chainName(LANE_CHAIN[t.lane] ?? 56)}, not released to QIE yet`
      : "—";
  const who = `\`${t.user.slice(0, 6)}…${t.user.slice(-4)}\``;
  const steps = bridgeSteps(t).map(([label, hash, chainId]) => txLink(label, hash, chainId)).join(" · ");
  return `| ${t.createdAt.replace("T", " ").slice(0, 19)} | \`${t.id}\` | ${t.state === "done" ? "Done" : "Partial"} | ${sent} | ${received} | ${who} | ${steps} |`;
}

const bridgeSection = bridgeTransfers
  ? `## Todoku Bridge transfers

Transfers through [Todoku Bridge](https://bridge.todokupay.xyz), read from its public API (\`/api/transfers\`). Every step is signed in the person's own wallets; Todoku never holds a transfer. **Partial** means the coins reached QIE's bridge lane but the person hasn't signed the release yet.

| Time (UTC) | Transfer | State | Sent | Received | Wallet | Transactions |
| --- | --- | --- | --- | --- | --- | --- |
${bridgeTransfers.map(bridgeRow).join("\n")}
`
  : previousBridge
    ? `${previousBridge.trimEnd()}\n`
    : "";
const bridgeCount = bridgeTransfers
  ? `- **Todoku Bridge transfers:** ${bridgeTransfers.length} (${bridgeTransfers.filter((t) => t.state === "done").length} done, ${bridgeTransfers.filter((t) => t.state === "partial").length} partial)\n`
  : "";

const counts = rows.reduce((acc, r) => ((acc[r.kind] = (acc[r.kind] ?? 0) + 1), acc), {});
const kindOrder = ["Payment", "Release", "Refund", "Reclaim", "Drop", "Reward", "Bridge", "Rate", "Deploy", "Funding", "Admin", "Escrow", "Transfer", "Other"];
const now = new Date().toISOString().replace("T", " ").slice(0, 16);
const short = (h) => `${h.slice(0, 10)}…${h.slice(-6)}`;

const md = `# Todoku on QIE mainnet

Every QIE mainnet transaction that touches Todoku's contracts and wallets, read from the [QIE explorer](${EXPLORER}).
Generated ${now} UTC by \`pnpm ledger\` ([scripts/mainnet-ledger.mjs](scripts/mainnet-ledger.mjs)); run it again to add new activity.
QIE mainnet is chain 1990.

## Contracts

| Contract | Address | Source |
| --- | --- | --- |
${balances
  .filter((b) => b.kind !== "wallet")
  .map((b) => `| ${b.label} (\`${b.name ?? b.kind}\`) | [\`${b.address}\`](${EXPLORER}/address/${b.address}) | ${b.verified ? "Verified on the explorer" : "Not verified"} |`)
  .join("\n")}

## Wallets

| Role | Address | QIE now |
| --- | --- | --- |
${balances
  .filter((b) => b.kind === "wallet")
  .map((b) => `| ${b.label} | [\`${b.address}\`](${EXPLORER}/address/${b.address}) | ${b.balance.toLocaleString("en-US", { maximumFractionDigits: 4 })} |`)
  .join("\n")}

The operators sign releases, refunds, drop claims and rate updates; they never hold customer money. The bridge's fee cover only ever sends a small network fee to someone who just bridged in (on QIE, BNB Chain or Ethereum); it never holds a transfer. Customer money only ever sits in an escrow, and the escrow can only send it to the treasury after delivery, back to the payer, or back to a drop's funder.

## Summary

${kindOrder.filter((k) => counts[k]).map((k) => `- **${k}:** ${counts[k]}`).join("\n")}
${bridgeCount}- **Network fees paid, all QIE transactions below:** ${fmtQie(rows.reduce((a, r) => a + r.fee, 0))}

${bridgeSection}
## Every transaction

| Time (UTC) | Kind | What happened | Transaction |
| --- | --- | --- | --- |
${rows.map((r) => `| ${r.time.replace("T", " ").slice(0, 19)} | ${r.kind} | ${r.what} | [\`${short(r.hash)}\`](${EXPLORER}/tx/${r.hash}) |`).join("\n")}
`;

writeFileSync(new URL("../MAINNET.md", import.meta.url), md);
console.log(
  `MAINNET.md: ${rows.length} transactions (${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ")}), ${bridgeTransfers ? `${bridgeTransfers.length} bridge transfers` : "bridge transfers kept from the last run"}`,
);
