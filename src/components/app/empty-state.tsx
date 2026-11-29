import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Every empty place, designed (Abu, 29 Nov: "if anything is empty, design it well"): faint rows of what will be here,
 * and over them an icon, one line saying what's missing, one line on how it fills, and the action that fills it.
 * `framed` draws its own card; inside an existing card pass framed={false}.
 */
export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
  framed = true,
  className,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  action?: ReactNode;
  framed?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("relative min-h-[232px] overflow-hidden", framed && "rounded-[28px] border border-border bg-card", className)}>
      <div aria-hidden className="space-y-3 p-5 opacity-60">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3" style={{ opacity: 1 - i * 0.3 }}>
            <span className="size-9 rounded-full bg-wash" />
            <span className="flex-1 space-y-1.5">
              <span className="block h-3 w-1/2 rounded-full bg-wash" />
              <span className="block h-2.5 w-1/3 rounded-full bg-wash" />
            </span>
            <span className="h-3 w-14 rounded-full bg-wash" />
          </div>
        ))}
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-card/30 via-card/85 to-card px-6 text-center">
        <span className="grid size-11 place-items-center rounded-full bg-foreground text-background shadow-[0_8px_20px_-10px_rgb(22_22_23/0.5)]">
          <Icon className="size-5" />
        </span>
        <p className="font-semibold">{title}</p>
        <p className="max-w-sm text-sm text-muted-foreground">{body}</p>
        {action ? <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div> : null}
      </div>
    </div>
  );
}
