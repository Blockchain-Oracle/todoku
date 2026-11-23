"use client";

import { ArrowRight, Menu, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

import { Wordmark } from "./wordmark";

/**
 * The public site's navigation: a full-width bar at the top that tightens into a floating pill once you scroll
 * (Nubo's pill, Payrun's links). The app is one tap away at every scroll position. No wallet code here.
 */

const LINKS = [
  { href: "/#how", label: "How it works" },
  { href: "/scorecard", label: "Scorecard" },
  { href: "/#shops", label: "For shops" },
  { href: "/#qie", label: "Built on QIE" },
] as const;

export function SiteNav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="sticky top-0 z-40 px-3 pt-[max(env(safe-area-inset-top),0.6rem)]">
      <nav
        aria-label="Main"
        className={cn(
          "mx-auto flex items-center gap-2 transition-[max-width,background-color,box-shadow,padding] duration-300",
          scrolled
            ? "max-w-3xl rounded-full border border-border bg-card/90 py-1.5 pl-4 pr-1.5 shadow-[0_10px_30px_-12px_rgb(22_22_23/0.25)] backdrop-blur-md"
            : "max-w-6xl py-2.5 pl-1 pr-0",
        )}
      >
        <Link href="/" aria-label="Todoku home" className="mr-auto">
          <Wordmark />
        </Link>
        <ul className="hidden items-center md:flex">
          {LINKS.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="rounded-full px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
        <Link
          href="/app"
          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary pl-4 pr-3 text-sm font-semibold text-primary-foreground transition-transform hover:scale-[1.02] active:scale-[0.98]"
        >
          Open the app <ArrowRight className="size-4" />
        </Link>
        <button
          type="button"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="grid size-10 place-items-center rounded-full border border-border bg-card md:hidden"
        >
          {open ? <X className="size-4" /> : <Menu className="size-4" />}
        </button>
      </nav>
      <AnimatePresence>
        {open ? (
          <motion.ul
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="mx-auto mt-2 grid max-w-3xl gap-1 rounded-3xl border border-border bg-card p-2 shadow-lg md:hidden"
          >
            {LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-2xl px-4 py-3 text-base font-medium hover:bg-muted"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </header>
  );
}
