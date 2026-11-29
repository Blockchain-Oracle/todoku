import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * Gifts & links (S5): the two ways to pay for someone else, in one place with two tabs. A group gift (a drop people
 * claim with their own number) and a link asking someone to pay one bill. Each was only reachable from Home before.
 */
export function GiftsTabs({ active }: { active: "gifts" | "links" }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={cn("flex h-10 items-center rounded-full px-4 text-sm font-semibold transition-colors", on ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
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
