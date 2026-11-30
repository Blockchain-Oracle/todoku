/**
 * What /demo shows: the demo film (played from YouTube once it is published) and the QIE mainnet transactions anyone
 * can open to check it. Times are seconds into the film.
 */

export interface DemoFilm {
  /** The YouTube id (the part after `youtu.be/` or `watch?v=`). Null until the video is published. */
  videoId: string | null;
  title: string;
  /** "2:58": shown over the chapters, and the end a shared `?t=` must fall before. Empty while unknown. */
  length: string;
  /** One line under the player. */
  blurb: string;
  /** Moments to jump to (/demo?t=<at>#watch), in seconds from the start. Empty: the player takes the full width. */
  chapters: readonly { at: number; title: string }[];
}

/**
 * The demo film. Paste its YouTube id into `videoId` once it is published (with its length, and chapters if you
 * have them): /demo then plays it. Until then, and whenever YouTube says it can't be embedded (private, removed,
 * embedding off), /demo shows the cover marked "Demo video · coming soon".
 */
export const FILM: DemoFilm = {
  // https://youtu.be/ibc-3TZ_pL8 (public, 4:24). Should YouTube ever refuse the embed (made private, embedding off),
  // /demo shows the cover instead, within five minutes (the oEmbed check in src/server/demo-film.ts).
  videoId: "ibc-3TZ_pL8",
  title: "Todoku: pay Nigerian bills with QIE, bridge to QIE from 10 chains",
  length: "4:24",
  blurb: "A Nigerian bill paid with QIE and held in the escrow until it arrives, and coins bridged into QIE from another chain.",
  chapters: [],
};

/** Shown while there is no film to play: a capture of the Todoku app on QIE mainnet. */
export const DEMO_COVER = {
  src: "/demo/cover.webp",
  width: 2560,
  height: 1600,
  alt: "The Todoku app on QIE mainnet: Your first bill is on us with Send my free ₦100, the wallet's total on QIE, and Receive with its QR code",
} as const;

/** Played through YouTube's no-cookie player, so nothing is stored until Play. `start` jumps there and plays. */
export const filmEmbedUrl = (id: string, start: number | null) =>
  `https://www.youtube-nocookie.com/embed/${id}?rel=0${start === null ? "" : `&start=${start}&autoplay=1`}`;
export const filmWatchUrl = (id: string) => `https://youtu.be/${id}`;

/** YouTube's oEmbed answers 200 only for a video anyone with the link can play in an embed. */
export const filmOembedUrl = (id: string) =>
  `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;

export const FILM_CHECK = {
  /** How long one availability answer is reused: a visibility change on YouTube reaches /demo within this time. */
  ttlSeconds: 300,
  timeoutMs: 3_000,
  /**
   * oEmbed's answers for a video that won't play in an embed: 401 private or embedding off, 403 forbidden, 404
   * removed, and 400 for an id that was never a video (a typo). Anything else (429, 5xx) is not a verdict.
   */
  unavailable: new Set([400, 401, 403, 404]) as ReadonlySet<number>,
} as const;

/** "2:58" → 178; null for an empty or malformed length. */
export function filmSeconds(length: string): number | null {
  const match = /^(\d+):([0-5]\d)$/.exec(length.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** 65 → "1:05". */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export interface Receipt {
  /** When it was mined, in UTC (ISO 8601). */
  at: string;
  what: string;
  hash: `0x${string}`;
}

/**
 * Real QIE mainnet transactions, from MAINNET.md (`pnpm ledger`): the contracts going live, then one wallet's evening
 * on 30 Nov, bridged in from Base, its free first bill held and released, and its cashback.
 */
export const RECEIPTS: readonly { title: string; receipts: readonly Receipt[] }[] = [
  {
    title: "The contracts go live · 25 Nov 2026",
    receipts: [
      {
        at: "2026-11-25T11:29:39Z",
        what: "The escrow is deployed. Every bill’s money waits in this contract until the bill arrives, or goes back to the payer.",
        hash: "0xeb7ea2f686b78da92fb6d8c6bc2775995d1be0abd508022217c6fec541252583",
      },
      {
        at: "2026-11-25T11:34:25Z",
        what: "The naira rate feed’s first round: ₦1,424.50 per US dollar, published on QIE for Todoku’s prices and any other app.",
        hash: "0xed5325a23b0ad6d818270a41096a81de1effaabbdb7aee6c4db8070d54f534ce",
      },
    ],
  },
  {
    title: "One wallet’s first bill · 30 Nov 2026",
    receipts: [
      {
        at: "2026-11-30T21:10:16Z",
        what: "Todoku Bridge: 1 USDC sent from Base lands in the wallet as 5.38302 QIE.",
        hash: "0xd17f84ac8a44f504d9b488b49f706fe68a82b7a5265879d10eac9179a22971d7",
      },
      {
        at: "2026-11-30T22:18:19Z",
        what: "Its first bill is on us: Todoku pays ₦100 of airtime with 0.4236 QIE, swapped on QIEDEX to 0.070192 QUSDC and held in the escrow.",
        hash: "0x6e82acc36692c0edbe051fcfaf83f1890f480b90a42239497cb25c5fee69a050",
      },
      {
        at: "2026-11-30T22:18:30Z",
        what: "The airtime arrived, so the escrow released the 0.070192 QUSDC to Todoku’s treasury, 11 seconds after payment.",
        hash: "0x5ec15f23ba21d6fe79fdfc2f014899a8a1dcba5f464874b3a34890a5ba96cc44",
      },
      {
        at: "2026-11-30T22:18:34Z",
        what: "Cashback for the bill: 0.003115 QIE to the same wallet.",
        hash: "0x558cce648184af57b50c87669706570583d0247ad0002807b2293a3d463584fd",
      },
    ],
  },
];

/** "0x6e82acc3…69a050", as MAINNET.md writes it. */
export const shortHash = (hash: string) => `${hash.slice(0, 10)}…${hash.slice(-6)}`;
