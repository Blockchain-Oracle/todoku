import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * Gifts & links (S5): the two ways to pay for someone else, in one place with two tabs. A group gift (a drop people
 * claim with their own number) and a link asking someone to pay one bill. Each was only reachable from Home before.
 * The page uses the whole panel: the tab's own content, and beside it how that kind of payment works.
 */
export function GiftsTabs({ active }: { active: "gifts" | "links" }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={cn(
        "flex h-10 items-center rounded-full px-4 text-sm font-semibold transition-colors",
        on ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Gifts and links" className="inline-flex gap-1 rounded-full bg-wash p-1">
      {tab("/app/drops", "Group gifts", active === "gifts")}
      {tab("/app/ask", "Ask someone to pay", active === "links")}
    </nav>
  );
}

const HOW = {
  gifts: {
    title: "How a group gift works",
    steps: [
      ["Fund it once", "Pick airtime or data and how many people. One payment in QIE fills the pot."],
      ["Share one link", "Post it in the group chat. Anyone with the link can claim once."],
      ["Each claims with their number", "A signature, no QIE needed. Todoku delivers to their phone."],
      ["The rest comes back", "Whatever nobody claims before it ends returns to your wallet."],
    ],
    other: { href: "/app/ask", label: "Paying one bill for someone?", cta: "Ask someone to pay" },
  },
  links: {
    title: "How a pay link works",
    steps: [
      ["Make the bill", "Pick the bill and the number. Todoku checks the price with the provider."],
      ["Send the link", "WhatsApp, Telegram, anywhere. It opens a pay page with the bill already filled in."],
      ["They pay with QIE", "From any wallet, a phone wallet by QR, or by sending QIE to the bill’s own address."],
      ["Delivered, or back to them", "The escrow releases on delivery; if it fails, it returns to whoever paid."],
    ],
    other: { href: "/app/drops", label: "Gifting a whole group?", cta: "Start a group gift" },
  },
} as const;

export function GiftsLayout({ active, children }: { active: "gifts" | "links"; children: React.ReactNode }) {
  const how = HOW[active];
  return (
    <div data-wide className="space-y-6 pb-6 pt-1">
      <GiftsTabs active={active} />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
        <div className="min-w-0 space-y-5">{children}</div>
        <aside className="space-y-4 lg:sticky lg:top-8">
          <section className="rounded-[28px] bg-ink p-5 text-ink-foreground">
            <h2 className="font-semibold">{how.title}</h2>
            <ol className="mt-4 space-y-4">
              {how.steps.map(([title, body], i) => (
                <li key={title} className="flex gap-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 font-mono text-xs font-semibold">{i + 1}</span>
                  <span>
                    <span className="block text-sm font-semibold">{title}</span>
                    <span className="block text-[13px] text-ink-foreground/65">{body}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
          <Link
            href={how.other.href}
            className="group flex items-center justify-between gap-3 rounded-[28px] border border-border bg-card p-5 transition-colors hover:bg-wash"
          >
            <span>
              <span className="block text-sm text-muted-foreground">{how.other.label}</span>
              <span className="block font-semibold">{how.other.cta}</span>
            </span>
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </aside>
      </div>
    </div>
  );
}
