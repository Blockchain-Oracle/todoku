"use client";

import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useState } from "react";

import { cn } from "@/lib/utils";

/**
 * More ways to pay, as tabs with one open (was four full screens: shops, group gifts, pay links and Telegram, QIE
 * back). Each panel is that section's own content, rendered on the server and handed in; the tabs only choose which
 * one shows. On phones the tab row scrolls sideways.
 */
export function WaysTabs({ tabs }: { tabs: { id: string; label: string; content: ReactNode }[] }) {
  const [open, setOpen] = useState(tabs[0]?.id);
  const current = tabs.find((t) => t.id === open) ?? tabs[0];
  return (
    <div className="mt-8 space-y-8 lg:mt-10">
      <div className="-mx-5 overflow-x-auto px-5 [scrollbar-width:none]">
        <div role="tablist" aria-label="More ways to pay" className="inline-flex gap-1 rounded-full bg-background/70 p-1 ring-1 ring-border">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`way-${t.id}`}
              aria-selected={t.id === current?.id}
              aria-controls={`way-panel-${t.id}`}
              onClick={() => setOpen(t.id)}
              className={cn(
                "relative h-11 shrink-0 rounded-full px-5 text-[15px] font-semibold transition-colors",
                t.id === current?.id ? "text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.id === current?.id ? (
                <motion.span layoutId="way-pill" transition={{ type: "spring", stiffness: 500, damping: 38 }} className="absolute inset-0 rounded-full bg-foreground" />
              ) : null}
              <span className="relative">{t.label}</span>
            </button>
          ))}
        </div>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={current?.id}
          role="tabpanel"
          id={`way-panel-${current?.id}`}
          aria-labelledby={`way-${current?.id}`}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.22 }}
        >
          {current?.content}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
