/**
 * Every "can't" in one place, worded once (context/bridge/fidelity/capability-graph.yaml): the card, review, steps,
 * /status and the API all read these, so the words agree everywhere (rule 2).
 */
export const COPY = {
  connectEvm: "Connect an EVM wallet to receive QIE",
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
  routerDown: (router: string) => `${router} isn't answering; showing other routes`,
  qieRpcDown: "QIE isn't answering right now",
  priceMoved: (next: string, prev: string) => `The price moved: you'd get ${next} instead of ${prev}`,
  quoteExpired: "The price expired before you signed. Nothing was sent: start again for a fresh price.",
  insufficient: (bal: string, sym: string, chain: string) => `You have ${bal} ${sym} on ${chain}`,
  balanceUnread: (sym: string, chain: string) => `${chain} didn't answer with your ${sym} balance. It retries on its own every 30 seconds.`,
  noSourceGas: (x: string, native: string, chain: string) => `Needs about ${x} ${native} on ${chain} for the network fee`,
  dripUsed: (chain: string) => `Fee cover already used today on ${chain}`,
  dripEmpty: "Fee cover is unavailable right now",
} as const;
