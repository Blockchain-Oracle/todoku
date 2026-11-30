"use client";

import { ArrowRight, Menu, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { GITHUB_URL, SITE_LINKS } from "@/config/site-links";
import { cn } from "@/lib/utils";

import { GitHubMark } from "./github-mark";
import { Wordmark } from "./wordmark";

/**
 * The public site's navigation: one opaque bar on the page's edges (the shared .wrap), the main action at its end.
 * No wallet code here. On the landing page the hero carries its own nav, so this one waits off-screen until the hero
 * has scrolled away. The phone menu closes on Escape, a tap outside, a link, or growing past the phone width.
 */

const LINKS = SITE_LINKS;

export function SiteNav() {
  const landing = usePathname() === "/";
  const [scrolled, setScrolled] = useState(false);
  const [past, setPast] = useState(false);
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const headerRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const wide = window.matchMedia("(min-width: 768px)");
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !headerRef.current?.contains(e.target)) setOpen(false);
    };
    const onWide = () => wide.matches && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    wide.addEventListener("change", onWide);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
      wide.removeEventListener("change", onWide);
    };
  }, [open]);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
      setPast(window.scrollY > window.innerHeight * 0.82);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const hidden = landing && !past;
  return (
    <header
      ref={headerRef}
      aria-hidden={hidden || undefined}
      inert={hidden || undefined}
      className={cn(
        "top-0 z-40 border-b bg-background pt-[env(safe-area-inset-top)] transition-[opacity,translate,border-color] duration-300",
        landing ? "fixed inset-x-0" : "sticky",
        scrolled || landing ? "border-border" : "border-transparent",
        hidden && "pointer-events-none -translate-y-4 opacity-0",
      )}
    >
      <nav aria-label="Main" className="wrap flex h-16 items-center gap-2">
        <Link href="/" aria-label="Todoku home" className="mr-auto flex min-h-11 items-center">
          <Wordmark />
        </Link>
        <ul className="hidden items-center md:flex">
          {LINKS.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="flex min-h-11 items-center rounded-full px-3 text-[15px] font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <span className="lp-link">{link.label}</span>
              </Link>
            </li>
          ))}
        </ul>
        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noreferrer"
          aria-label="Todoku on GitHub"
          className="hidden size-11 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground md:grid"
        >
          <GitHubMark className="size-5" />
        </a>
        <Link href="/app" className="lp-btn lp-btn-primary px-4 min-[380px]:px-5">
          Pay a bill <ArrowRight className="hidden size-4 min-[380px]:block" />
        </Link>
        <button
          ref={buttonRef}
          type="button"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls={menuId}
          onClick={() => setOpen((o) => !o)}
          className="grid size-11 place-items-center rounded-full border border-border bg-card md:hidden"
        >
          {open ? <X className="size-4" /> : <Menu className="size-4" />}
        </button>
      </nav>
      <AnimatePresence>
        {open ? (
          <motion.ul
            id={menuId}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="wrap mb-3 grid gap-1 rounded-3xl border border-border bg-card p-2 shadow-lg md:hidden"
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
            <li>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noreferrer"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 rounded-2xl px-4 py-3 text-base font-medium hover:bg-muted"
              >
                <GitHubMark className="size-4" /> GitHub
              </a>
            </li>
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </header>
  );
}
