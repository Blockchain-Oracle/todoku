/**
 * Exchanges that list QIE (context/bridge/03 §4, read from their public APIs 2026-11-29). XT and LBank confirm native
 * QIE withdrawals on the QIE network itself, so QIE (and its gas) arrives in one step. MEXC and BingX list QIE but
 * their withdrawal network can't be read without an account: shown, and said plainly.
 */
export interface Exchange {
  id: string;
  name: string;
  logo: string;
  /** Where to buy QIE there. */
  url: string;
  /** null = not verified (check it says QIE before withdrawing). */
  network: { name: string; feeQie: number; minQie: number; minutes: number | null } | null;
}

export const EXCHANGES: readonly Exchange[] = [
  { id: "lbank", name: "LBank", logo: "/exchanges/lbank.png", url: "https://www.lbank.com/trade/qie_usdt", network: { name: "QIE", feeQie: 1, minQie: 1, minutes: null } },
  { id: "xt", name: "XT.COM", logo: "/exchanges/xt.png", url: "https://www.xt.com/en/trade/qie_usdt", network: { name: "QIE", feeQie: 6.3, minQie: 62.5, minutes: 7 } },
  { id: "mexc", name: "MEXC", logo: "/exchanges/mexc.png", url: "https://www.mexc.com/exchange/QIE_USDT", network: null },
  { id: "bingx", name: "BingX", logo: "/exchanges/bingx.png", url: "https://bingx.com/en/spot/QIEUSDT", network: null },
];
