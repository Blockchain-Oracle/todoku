/* eslint-disable @next/next/no-img-element -- a local capture with its size given */
import { ArrowRight, ArrowUpRight, Play } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { GitHubMark } from "@/components/site/github-mark";
import { explorerTxUrl } from "@/config/chain";
import { DEMO_COVER, FILM, RECEIPTS, clock, filmEmbedUrl, filmSeconds, filmWatchUrl, shortHash } from "@/config/demo";
import { GITHUB_URL } from "@/config/site-links";
import { BRIDGE_URL } from "@/lib/bridge";
import { cn } from "@/lib/utils";
import { filmPlayable } from "@/server/demo-film";

/**
 * /demo, the address judges were given for the demo video: the film first (YouTube's no-cookie player, chapters as
 * links to /demo?t=<seconds>#watch that the server checks, so a moment can be shared), or the cover marked "coming
 * soon" while there is none (src/config/demo.ts). Then the real QIE mainnet transactions behind it, and where to try
 * each part.
 */

const DESCRIPTION =
  "Todoku's demo: a Nigerian bill paid with QIE, held in an escrow on QIE mainnet until it arrives, and the real transactions behind it to open yourself.";

export const metadata: Metadata = {
  title: "Demo",
  description: DESCRIPTION,
  alternates: { canonical: "/demo" },
  // The image is the cover (opengraph-image.jpg beside this page).
  openGraph: { title: "Todoku · the demo", description: DESCRIPTION, url: "/demo", type: "website" },
};

const EYEBROW = "font-mono text-[12px] uppercase tracking-[0.1em] text-muted-foreground";

export default function DemoPage({ searchParams }: PageProps<"/demo">) {
  return (
    <div className="wrap pb-20 pt-6 md:pt-10">
      <header className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-end lg:gap-12">
        <div>
          <p className={EYEBROW}>/ The demo · QIE mainnet</p>
          <h1 className="mt-4 font-display text-[2.75rem] font-semibold leading-[0.95] tracking-[-0.05em] sm:text-[4rem] lg:text-[4.5rem]">
            Watch Todoku <span className="text-second">work.</span>
          </h1>
        </div>
        <div className="space-y-5 lg:pb-1.5">
          <p className="max-w-[48ch] text-lg leading-relaxed text-body">
            Todoku pays Nigerian bills with QIE: the money waits in an escrow on QIE mainnet until the bill arrives, or
            comes back. Todoku Bridge brings coins from ten chains into QIE.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/app" className="lp-btn lp-btn-primary">
              Try it free <ArrowRight className="size-4" />
            </Link>
            <Link href="/docs" className="lp-btn lp-btn-quiet">
              Docs
            </Link>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="lp-btn lp-btn-quiet">
              <GitHubMark className="size-4" /> Code
            </a>
          </div>
        </div>
      </header>

      {/* The stage is dark in both themes: its ground follows the page (ink on paper, a step lighter on charcoal). */}
      <section id="watch" aria-label="Demo video" className="mt-10 scroll-mt-24 rounded-[28px] bg-[var(--hero-night)] md:mt-14">
        <div className="dark relative isolate overflow-hidden rounded-[28px] border border-white/10 p-3 text-foreground sm:p-5">
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-48 left-1/2 -z-10 h-96 w-[130%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(255_106_51/0.3),rgb(255_138_87/0.1)_55%,transparent)] blur-2xl"
          />
          <Suspense fallback={<StageHolder />}>
            <Stage searchParams={searchParams} />
          </Suspense>
        </div>
      </section>

      <Receipts />
      <YourTurn />
    </div>
  );
}

/**
 * The player, or the cover while there is nothing to play. With no film the cover is part of the static page; with
 * one, the asked moment (`t`) and YouTube's answer are read per request.
 */
async function Stage({ searchParams }: { searchParams: PageProps<"/demo">["searchParams"] }) {
  const id = FILM.videoId;
  if (!id) return <Cover />;
  const [asked, playable] = await Promise.all([searchParams, filmPlayable(id)]);
  if (!playable) return <Cover />;

  const start = startAt(asked.t);
  const playing = start === null ? undefined : FILM.chapters.findLast((c) => c.at <= start);
  const chapters = FILM.chapters.length > 0;

  return (
    <div className={cn("grid gap-5", chapters && "lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-6")}>
      <figure className="flex min-w-0 flex-col gap-3">
        {/* YouTube refuses an embed that arrives without a referrer; the site sends its origin. */}
        <iframe
          key={start ?? "top"}
          src={filmEmbedUrl(id, start)}
          title={`Todoku: ${FILM.title}`}
          className="aspect-video w-full rounded-[20px] bg-black"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          loading="lazy"
          allowFullScreen
        />
        <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-sm text-muted-foreground">
          <span>{FILM.blurb}</span>
          <a
            href={filmWatchUrl(id)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center gap-1 font-semibold text-foreground"
          >
            <span className="lp-link">Watch on YouTube</span> <ArrowUpRight className="size-4" />
          </a>
        </figcaption>
      </figure>

      {chapters ? (
        <nav aria-label="Chapters" className="flex min-w-0 flex-col">
          <span className="px-2 pb-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
            Chapters{FILM.length ? ` · ${FILM.length}` : ""}
          </span>
          <ol className="flex flex-col">
            {FILM.chapters.map((c) => {
              const on = c === playing;
              return (
                <li key={c.at}>
                  <Link
                    href={`/demo?t=${c.at}#watch`}
                    scroll={false}
                    replace
                    aria-current={on ? "true" : undefined}
                    className={cn(
                      "flex min-h-10 items-baseline gap-3 rounded-xl px-2 py-2 text-[15px] leading-snug transition-colors",
                      on ? "bg-white/12 text-foreground" : "text-foreground/75 hover:bg-white/8 hover:text-foreground",
                    )}
                  >
                    <span className="inline-flex w-11 shrink-0 items-center gap-1 font-mono text-xs tabular-nums text-live">
                      {on ? <Play className="size-3 fill-current" aria-hidden /> : null}
                      {clock(c.at)}
                    </span>
                    <span>{c.title}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </nav>
      ) : null}
    </div>
  );
}

/** A shared moment (`?t=78`) plays only if it is a whole second inside the film; anything else opens it at the top. */
function startAt(t: string | string[] | undefined): number | null {
  const raw = Array.isArray(t) ? t[0] : t;
  if (raw === undefined || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  const end = filmSeconds(FILM.length);
  return Number.isSafeInteger(n) && (end === null || n < end) ? n : null;
}

function Cover() {
  return (
    <figure className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-[20px] bg-black ring-1 ring-white/10">
        <img
          src={DEMO_COVER.src}
          width={DEMO_COVER.width}
          height={DEMO_COVER.height}
          alt={DEMO_COVER.alt}
          fetchPriority="high"
          className="h-auto w-full"
        />
        <span className="absolute left-3 top-3 inline-flex items-center gap-2 rounded-full bg-black/80 px-3 py-1 text-xs font-semibold text-white ring-1 ring-white/15 backdrop-blur sm:left-5 sm:top-5 sm:px-3.5 sm:py-1.5 sm:text-sm">
          <span aria-hidden className="size-1.5 rounded-full bg-live" />
          Demo video · coming soon
        </span>
      </div>
      <figcaption className="px-1 text-sm leading-relaxed text-muted-foreground">
        Everything the video will show is live now on QIE mainnet:{" "}
        <Link href="/app" className="lp-link font-semibold text-foreground">
          your first bill, free
        </Link>
        ,{" "}
        <a href="#receipts" className="lp-link font-semibold text-foreground">
          the transactions behind it
        </a>{" "}
        and{" "}
        <a href={BRIDGE_URL} className="lp-link font-semibold text-foreground">
          Todoku Bridge
        </a>
        .
      </figcaption>
    </figure>
  );
}

/** While the player's moment is read: the player's own frame, so nothing moves when it arrives. */
function StageHolder() {
  return (
    <div className="flex flex-col gap-3" aria-hidden>
      <div className="aspect-video w-full rounded-[20px] bg-black" />
      <div className="h-10" />
    </div>
  );
}

const time = (iso: string) => iso.slice(11, 19);

function Receipts() {
  return (
    <section id="receipts" aria-labelledby="receipts-title" className="scroll-mt-24 pt-20 md:pt-28">
      <p className={EYEBROW}>01 / On QIE mainnet</p>
      <div className="mt-4 grid gap-4 lg:grid-cols-[1.1fr_0.9fr] lg:items-end lg:gap-12">
        <h2 id="receipts-title" className="lp-h2">
          {FILM.videoId ? "Don’t trust the video. Open the receipts." : "No video yet. The receipts are already here."}
        </h2>
        <p className="max-w-[48ch] text-base leading-relaxed text-body lg:pb-1">
          Real transactions on QIE mainnet, each opening on the QIE explorer. Times are UTC.
        </p>
      </div>

      <div className="mt-10 space-y-10">
        {RECEIPTS.map((group) => (
          <div key={group.title}>
            <h3 className="lp-label">{group.title}</h3>
            <ul className="mt-2 border-b border-border">
              {group.receipts.map((r) => (
                <li key={r.hash}>
                  <a
                    href={explorerTxUrl("mainnet", r.hash)}
                    target="_blank"
                    rel="noreferrer"
                    className="group grid gap-1.5 border-t border-border py-4 transition-colors hover:bg-card sm:grid-cols-[5.5rem_minmax(0,1fr)_auto] sm:items-baseline sm:gap-5 sm:px-3"
                  >
                    <time dateTime={r.at} className="font-mono text-[13px] tabular-nums text-muted-foreground">
                      {time(r.at)}
                    </time>
                    <span className="text-base leading-snug">{r.what}</span>
                    <span className="inline-flex items-center gap-1 font-mono text-[13px] text-foreground/80 group-hover:text-foreground">
                      {shortHash(r.hash)}
                      <ArrowUpRight className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <p className="mt-6 flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
        <a
          href={`${GITHUB_URL}/blob/main/MAINNET.md`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-10 items-center gap-1 font-semibold"
        >
          <span className="lp-link">Every transaction, contract and wallet: MAINNET.md</span> <ArrowUpRight className="size-4" />
        </a>
        <Link href="/scorecard" className="inline-flex min-h-10 items-center gap-1 font-semibold">
          <span className="lp-link">Every order, counted: the scorecard</span> <ArrowRight className="size-4" />
        </Link>
      </p>
    </section>
  );
}

const CARDS: { href: string; kicker: string; title: string; body: string; external?: boolean }[] = [
  {
    href: "/app",
    kicker: "In the app",
    title: "Try it free",
    body: "Pick Try it now, no passkey, then Send my free ₦100. It goes Paid, Held, Delivered, with both QIE mainnet transactions on the receipt.",
  },
  {
    href: BRIDGE_URL,
    kicker: "From ten chains",
    title: "Todoku Bridge",
    body: "USDC, USDT, ETH, BNB, SOL, TRX or TON from Ethereum, Base, BNB Chain, Solana, Tron, TON and more, landed as native QIE in your wallet.",
    external: true,
  },
  {
    href: "/docs/guide/ai-apps",
    kicker: "In Claude, ChatGPT and more",
    title: "Ask your AI",
    body: "Add Todoku to Claude, ChatGPT, Claude Code or Codex. Ask for ₦500 of airtime and pay it from the card in the chat.",
  },
];

function YourTurn() {
  return (
    <section aria-labelledby="your-turn" className="pt-20 md:pt-28">
      <p className={EYEBROW}>02 / Your turn</p>
      <h2 id="your-turn" className="lp-h2 mt-4">
        Try each part yourself.
      </h2>
      <div className="mt-8 grid gap-3 md:grid-cols-3">
        {CARDS.map((card) => {
          const Arrow = card.external ? ArrowUpRight : ArrowRight;
          const body = (
            <>
              <span className="lp-label">{card.kicker}</span>
              <span className="flex items-center gap-1.5 font-display text-xl font-semibold tracking-[-0.02em]">
                {card.title}
                <Arrow className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </span>
              <span className="text-[15px] leading-relaxed text-body">{card.body}</span>
            </>
          );
          const className = "lp-lift group flex flex-col gap-2 rounded-[24px] border border-border bg-card p-5 sm:p-6";
          return card.external ? (
            <a key={card.title} href={card.href} className={className}>
              {body}
            </a>
          ) : (
            <Link key={card.title} href={card.href} className={className}>
              {body}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
