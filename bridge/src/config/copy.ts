/**
 * Every "can't" and every gas answer in one place, worded once: the
 * card, picker, review, steps, /status and the API all read these, so the words agree everywhere (rules 2–3).
 */
export const COPY = {
  contractWallet: "QIE's bridge pays the same address on QIE, so smart-contract wallets can't receive",
  noRoute: (sym: string, chain: string) => `No route from ${sym} on ${chain} right now`,
  belowMin: (min: string, sym: string) => `The smallest amount for this route is ${min} ${sym}`,
  belowMinShort: (min: string) => `Needs at least ${min}`,
  thinPool: (pct: string) => `Pools are thin at this size: about ${pct}% goes to price`,
  tooLarge: (max: string) => `Too large for today's pools (max about ${max})`,
  ethCap: (left: string, t: string) => `QIE's Ethereum bridge has ${left} QIE left today, resets in ${t}`,
  ethPerTx: (max: string) => `QIE's Ethereum bridge takes at most ${max} QIE per transfer`,
  lanePaused: (chain: string) => `QIE's bridge on ${chain} is paused`,
  laneReserve: (max: string) => `QIE's bridge can pay out ${max} QIE right now`,
  bridgeReserve: (max: string, sym: string, chain: string) => `QIE's bridge can pay out ${max} ${sym} on ${chain} right now`,
  routerDown: (router: string) => `${router} isn't answering; showing other routes`,
  quoteExpired: "The price expired before you signed. Nothing was sent: start again for a fresh price.",
  insufficient: (bal: string, sym: string, chain: string) => `You have ${bal} ${sym} on ${chain}`,
  balanceUnread: (sym: string, chain: string) => `${chain} didn't answer with your ${sym} balance. It retries on its own every 30 seconds.`,
  noPool: (sym: string) => `No QIEDEX pool for ${sym} yet`,
  dexCantFill: (why: string) => `QIEDEX can't fill this right now: ${why}`,
  dexTooLarge: (pct: string) => `Too large for QIEDEX's pool: about ${pct}% would go to price`,
  samePair: "Pick two different tokens",
  minimumWhy: "Relay's fees and the gas for the next step come out of it.",
  fromExchange: (sym: string) => `Sending ${sym} from an exchange or another wallet? Use a deposit address`,
  fromExchangeQie: "Have QIE on an exchange? Withdraw it straight to QIE",
  activityUnread: "Todoku Bridge's server didn't answer, so your transfers can't be listed right now. Your money is where each transfer left it.",
  strandedOn: (chain: string) => `waiting on ${chain} · one tap finishes it`,
  otherWallet: (who: string) => `That transfer was sent from ${who}. Connect that wallet to continue it.`,
  vmConnectFailed: (chain: string, wallet: string | null, why: string | undefined) => {
    const who = wallet ?? "Your wallet";
    const reason = why ? ` (${why.trim().replace(/\.$/, "").slice(0, 140)})` : "";
    const metaMask = chain === "Solana" && (!wallet || /metamask/i.test(wallet));
    return metaMask
      ? `${who} didn't connect for Solana${reason}. In MetaMask, only an account made from your recovery phrase has a Solana address; an imported account has none. Switch to such an account in MetaMask, or use Phantom or Solflare, then connect again.`
      : `${who} didn't connect for ${chain}${reason}. Connect again, or pick another wallet.`;
  },
  twoWallets: (vm: string) => `Your ${vm} wallet sends it; your EVM wallet receives it on BNB Chain and signs QIE's release.`,
  destWallet: (vm: string) => `It lands in your ${vm} wallet: connect it so Relay pays that address.`,
  pickerEmpty: (q: string) => `No token matches “${q}”. Todoku moves tokens on Ethereum, BNB Chain, Base, Arbitrum, Optimism, Polygon, Avalanche, Solana, Tron, TON and QIE.`,
  noPair: "No route between these two tokens",

  // Gas, per chain a person signs on (rule 2: answered before Review, never a dead end).
  noSourceGas: (x: string, native: string, chain: string) => `Needs about ${x} ${native} on ${chain} for the network fee`,
  gasHeld: "You already hold enough for this network fee",
  gasKeeps: (x: string, native: string) => `Keeps ${x} ${native} for gas`,
  gasless: "No gas · signature only",
  gasRelay: "Comes with Relay",
  gasCover: "Paid by Todoku",
  gasCoverStep: (native: string) => `Todoku sends a little ${native} for the fee`,
  getGas: (native: string, chain: string) => `Get ${native} on ${chain}`,
  bringQie: "Bring QIE in",
  dripUsed: (chain: string) => `Fee cover already used today on ${chain}`,
  dripEmpty: "Fee cover is unavailable right now",
  coverMin: (usd: number) => `Fee cover is for transfers of $${usd} or more`,
  coverAfterFill: "Fee cover starts once your WQIE has arrived",
  coverAfterBridge: "Fee cover starts once your bridge step has landed",

  // Picks the card adjusted (rule 4: accept the pick, change the other side, say why).
  adjustOneSide: (other: string) => `One side is always on QIE, so the other side is now ${other}`,
  adjustNoPool: (sym: string, home: string) => `${sym} has no QIEDEX pool yet, so it goes home as ${home}`,
  adjustNoPoolIn: (sym: string, home: string) => `${sym} has no QIEDEX pool yet, so it comes in from ${home}`,
  adjustNoPoolSwap: (stuck: string, now: string) => `${stuck} has no QIEDEX pool yet, so the other side is now ${now}`,
  adjustSendHome: (sym: string) => `${sym} has no QIEDEX pool yet: send it home first, then bring it back as anything`,
  adjustSame: "That was on both sides, so pick the other one",
} as const;
