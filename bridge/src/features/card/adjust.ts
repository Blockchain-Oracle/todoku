import { COPY } from "@/config/copy";
import { QIE_CONTRACTS } from "@/config/qie";
import { findChain } from "@/engine/chains";
import type { Fix } from "@/engine/graph";
import { FAR, hasDexPool, isQieSide, QIE_SIDE } from "@/engine/pairs";
import { type Token, tokenKey } from "@/engine/tokens";

/**
 * Accept-and-adjust (rule 4, Hashi's picker): a token the person reaches for is never greyed out. The pick is kept,
 * the other side changes to the nearest pair that works, and a notice on the card says why (with a fix when one
 * helps). Pure, so every case is testable.
 */

export interface Notice {
  text: string;
  fix?: Fix;
}

export interface Pair {
  from: Token | null;
  to: Token | null;
  notice: Notice | null;
}

const QIE = QIE_SIDE[0];
const WQIE = QIE_SIDE[1];

/** Where a QIE-side token with no QIEDEX pool goes home (and comes in from). */
function home(t: Token): Token | null {
  const a = t.address.toLowerCase();
  if (a === QIE_CONTRACTS.wbnb.toLowerCase()) return FAR.bnb;
  if (a === QIE_CONTRACTS.wethBridged.toLowerCase()) return FAR.eth;
  return null;
}

const where = (t: Token) => `${t.symbol} on ${findChain(t.chainId)?.name ?? ""}`;
/** A QIE-side partner for a QIE-side token: QIE, or WQIE when the token is QIE itself. */
const partner = (t: Token) => (tokenKey(t) === tokenKey(QIE) ? WQIE : QIE);

export function adjustPick(side: "from" | "to", token: Token, current: { from: Token | null; to: Token | null }): Pair {
  const other = side === "from" ? current.to : current.from;
  const set = (mine: Token | null, theirs: Token | null, notice: Notice | null): Pair =>
    side === "from" ? { from: mine, to: theirs, notice } : { from: theirs, to: mine, notice };

  if (!other) return set(token, null, null);
  if (tokenKey(other) === tokenKey(token)) return set(token, null, { text: COPY.adjustSame });

  // Neither side on QIE: one side always is.
  if (!isQieSide(token) && !isQieSide(other)) return set(token, QIE, { text: COPY.adjustOneSide("QIE") });

  // Both on QIE: a swap there, which needs a QIEDEX pool on both sides (QIE ↔ WQIE is a wrap, always fine).
  if (isQieSide(token) && isQieSide(other) && (!hasDexPool(token) || !hasDexPool(other))) {
    const pickedHome = home(token);
    if (pickedHome) {
      // The picked token has no pool: it goes home (send), or comes in from home (get).
      const text = side === "from" ? COPY.adjustNoPool(token.symbol, where(pickedHome)) : COPY.adjustNoPoolIn(token.symbol, where(pickedHome));
      return set(token, pickedHome, { text });
    }
    const stuck = other;
    const stuckHome = home(stuck);
    if (side === "to" && stuckHome) {
      // They hold a token with no pool and want something on QIE: it goes home first.
      return set(token, null, { text: COPY.adjustSendHome(stuck.symbol), fix: { kind: "pair", label: `Send ${stuck.symbol} home`, from: stuck, to: stuckHome } });
    }
    const next = partner(token);
    return set(token, next, { text: COPY.adjustNoPoolSwap(stuck.symbol, next.symbol) });
  }
  return set(token, other, null);
}
