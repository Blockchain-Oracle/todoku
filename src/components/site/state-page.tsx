import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The one layout for a page that can't show what was asked for (not found, an error): an icon, a plain heading that
 * says what happened, a line on what it means for the visitor's money, and the next steps as buttons. Never a dead end.
 */
export function StatePage({
  icon: Icon,
  title,
  children,
  actions,
  note,
  className,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  actions: ReactNode;
  note?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto flex w-full max-w-lg flex-col items-center px-6 py-20 text-center sm:py-28", className)}>
      <span className="grid size-14 place-items-center rounded-full bg-card ring-1 ring-border">
        <Icon aria-hidden className="size-6" />
      </span>
      <h1 className="mt-6 font-display text-[2rem] font-semibold leading-tight tracking-[-0.04em] text-balance sm:text-[2.5rem]">{title}</h1>
      <div className="mt-3 text-base leading-relaxed text-body text-pretty">{children}</div>
      <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">{actions}</div>
      {note ? <div className="mt-6 text-[13px] text-muted-foreground">{note}</div> : null}
    </div>
  );
}
