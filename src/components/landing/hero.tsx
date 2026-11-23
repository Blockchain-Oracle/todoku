import { FluxPay, type FluxPayStat } from "@/components/ui/fluxpay";
import { DEMO_LINE } from "@/config/constants";

import { BILLER_COUNT } from "./billers";
import { HeroShowcase } from "./hero-showcase";

/**
 * The landing hero, built on 21st.dev's clevision/fluxpay ("Payments Hero Section"): an ink panel with a living pixel
 * field and a warm glow, its notched nav, and a stats shelf, retuned to Payday Paper. The centre says what this is
 * with things people recognise: the five kinds of bill as icons with their billers' logos, and one of them being
 * paid, step by step (HeroShowcase). Figures are real: today's QIE price, the scorecard's times and record.
 */

export interface HeroFacts {
  /** Naira for one QIE at today's rate (QIEDEX price × the naira rate); null hides the card. */
  nairaPerQie: number | null;
  deliverSeconds: number | null;
  refundSeconds: number | null;
  deliveredRate: number | null;
}

const LINKS = [
  { label: "How it works", href: "/#how" },
  { label: "Scorecard", href: "/scorecard" },
  { label: "For shops", href: "/#shops" },
  { label: "Built on QIE", href: "/#qie" },
];

function seconds(n: number): { value: number; suffix: string } {
  return n < 90 ? { value: Math.round(n), suffix: " s" } : { value: Math.round(n / 60), suffix: " min" };
}

function stats(f: HeroFacts): FluxPayStat[] {
  const out: FluxPayStat[] = [{ value: BILLER_COUNT, label: "billers in Nigeria" }];
  if (f.deliveredRate !== null) out.push({ value: Math.round(f.deliveredRate * 1000) / 10, decimals: 1, suffix: "%", label: "arrived, last 30 days" });
  if (f.refundSeconds !== null) out.push({ ...seconds(f.refundSeconds), label: "median refund" });
  if (out.length < 3) out.push({ value: 1, label: "signature to pay" });
  out.push({ value: 0, prefix: "₦", label: "our fee" });
  return out;
}

export function Hero({ facts }: { facts: HeroFacts }) {
  return (
    <FluxPay
      brandName="todoku"
      logo={<span aria-hidden style={{ display: "block", width: "0.55em", height: "0.55em", margin: "0.35em", borderRadius: 999, background: "#ff5a1f" }} />}
      logoHref="/"
      badge="Nigeria · pay with the QIE coin"
      titleLines={["Buy airtime, data, power and TV with QIE.", "*Delivered, or your money back.*"]}
      titleLinesPhone={["Buy airtime, data,", "power and TV", "with QIE.", "*Delivered, or*", "*your money back.*"]}
      description="Pick the bill, pay from your QIE wallet. The money waits in an escrow on QIE until it arrives, and comes back on its own if it doesn't."
      showcase={<HeroShowcase facts={{ nairaPerQie: facts.nairaPerQie, deliverSeconds: facts.deliverSeconds, refundSeconds: facts.refundSeconds }} />}
      navItems={LINKS}
      signUp={{ label: "Open the app", href: "/app" }}
      primaryAction={{ label: "Pay a bill", href: "/app" }}
      secondaryAction={{ label: `Gift ₦${DEMO_LINE.amountLocal}, watch it land`, href: "/app/try" }}
      locale="en-NG"
      stats={stats(facts)}
      fonts={{
        sans: "var(--font-funnel-display), ui-sans-serif, system-ui, sans-serif",
        serif: "var(--font-instrument-serif), ui-serif, Georgia, serif",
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
      field={{ restOpacity: 0.5 }}
    />
  );
}
