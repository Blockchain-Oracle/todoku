import type { ReactNode } from "react";

import { GitHubMark } from "@/components/site/github-mark";
import { Wordmark } from "@/components/site/wordmark";
import { GITHUB_URL, SITE_LINKS } from "@/config/site-links";
import { BRIDGE_URL } from "@/lib/bridge";
import { PayHero, PayHeroStats, type PayHeroStat } from "@/components/ui/pay-hero";

/**
 * The landing hero: an ink panel with a pixel field
 * that ripples on load and answers the pointer, its notched nav, and a stats shelf, retuned to Payday Paper. The words
 * and buttons are in the HTML at once; the live parts (today's price, the bills that just finished, the scorecard's
 * figures) stream into their slots as the database answers.
 */

const LINKS = SITE_LINKS.map((l) => ({ label: l.label, href: l.href }));

/** The phone keeps the headline to three lines; the promise opens the line under it instead. */
const HERO_LINK = "font-semibold underline decoration-current/40 underline-offset-4 transition-colors hover:decoration-current";
const DESCRIPTION = (
  <>
    Airtime, data, power and TV, held in an escrow on QIE until they arrive, or your money comes back.{" "}
    <a href={BRIDGE_URL} className={HERO_LINK}>
      Todoku Bridge
    </a>{" "}
    brings coins from Ethereum, Base, BNB Chain, Solana, Tron, TON and more into QIE, and back out. Or just{" "}
    <a href="#ai" className={HERO_LINK}>
      ask your AI
    </a>
    .
  </>
);

export function heroStats(f: { billers: number; deliveredRate: number | null; refundSeconds: number | null; windowDays: number | null }): PayHeroStat[] {
  const out: PayHeroStat[] = [{ value: f.billers, label: "billers in Nigeria" }];
  out.push(
    f.deliveredRate !== null
      ? { value: Math.round(f.deliveredRate * 1000) / 10, decimals: 1, suffix: "%", label: `arrived, ${f.windowDays ?? 30} days` }
      : { value: 0, prefix: "₦", label: "Todoku fee" },
  );
  if (f.refundSeconds !== null) {
    const s = f.refundSeconds;
    out.push(
      s < 90
        ? { value: Math.round(s), suffix: " s", label: "median refund" }
        : { value: Math.round(s / 60), suffix: " min", label: "median refund" },
    );
  } else out.push({ value: 1, label: "signature to pay" });
  return out;
}

/** While the figures load: the same three slots, the count of billers already known. */
export function HeroStatsFallback({ billers }: { billers: number }) {
  return (
    <PayHeroStats
      busy
      stats={[
        { value: billers, label: "billers in Nigeria" },
        { value: 0, text: "–", label: "arrived, 30 days" },
        { value: 0, text: "–", label: "median refund" },
      ]}
    />
  );
}

export function Hero({ badge, showcase, shelf }: { badge: ReactNode; showcase: ReactNode; shelf: ReactNode }) {
  return (
    <PayHero
      className="hero"
      data-enter=""
      logo={<Wordmark className="text-[1.3em]" />}
      logoLabel="Todoku home"
      logoHref="/"
      badge={badge}
      titleLines={["Pay Nigerian bills with QIE,", "*and bridge to QIE from ten chains.*"]}
      titleLinesPhone={["Pay Nigerian bills", "with QIE, and bridge", "to QIE from ten chains."]}
      description={DESCRIPTION}
      showcase={showcase}
      shelf={shelf}
      navItems={LINKS}
      headerExtra={
        <a href={GITHUB_URL} target="_blank" rel="noreferrer" aria-label="Todoku on GitHub" className="fxp-icon-btn">
          <GitHubMark className="size-5" />
        </a>
      }
      // S3: a stranger's first click gets a real bill delivered free (passkey account, no QIE); holders open the app.
      signUp={{ label: "Open the app", href: "/app" }}
      primaryAction={{ label: "Try it free", href: "/app/try" }}
      secondaryAction={{ label: "Open the bridge", href: BRIDGE_URL }}
      locale="en-NG"
      fonts={{
        sans: "var(--font-funnel-display), ui-sans-serif, system-ui, sans-serif",
        mono: "var(--font-geist-mono), ui-monospace, monospace",
      }}
      palette={{
        night: "var(--hero-night)",
        ink: "#f6efe6",
        restColor: "#4a4039",
        litColor: "#ff8a57",
        paleColor: "#f3d7c2",
        rippleColor: "#ff6a33",
        rippleWhite: "#fff3ea",
        glowCore: "#ffe3d2",
        glowMid: "#ff8a57",
        glowWash: "#c2410c",
      }}
      glow={{ strength: 0.62 }}
      clear={{ width: 64, height: 50, y: 40, strength: 0.97 }}
      field={{ restOpacity: 0.5 }}
      ripple={{ rounds: 2 }}
    />
  );
}
