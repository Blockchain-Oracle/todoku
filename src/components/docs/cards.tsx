/* eslint-disable @next/next/no-img-element -- pre-sized WebP captures and SVG logos served from public/ */
import type { ReactNode } from "react";

/**
 * Pieces for pages about Todoku's in-chat cards and other single surfaces:
 * - Sheet: one card or dialog captured on its own (no phone, no empty window around it), with its dark twin.
 * - CardSteps / CardStep: a few words beside each capture, sides alternating down the page; on a phone they stack.
 * - TileLogo: an app's real mark on a small white tile, for tables and tab labels.
 * Captures live in /public/docs/shots/card/<name>.webp, with the dark theme's twin at <name>-dark.webp.
 */

const cardSrc = (name: string, dark = false) => `/docs/shots/card/${name}${dark ? "-dark" : ""}.webp`;

/** One capture in the page's own theme: the light file, and its `-dark` twin when the docs are dark. */
export function Themed({ name, alt, className, width }: { name: string; alt: string; className?: string; width?: number }) {
  const style = width ? { width: "100%", maxWidth: width } : undefined;
  return (
    <>
      <img src={cardSrc(name)} alt={alt} loading="lazy" decoding="async" style={style} className={`block h-auto dark:hidden ${className ?? ""}`} />
      <img src={cardSrc(name, true)} alt={alt} loading="lazy" decoding="async" style={style} className={`hidden h-auto dark:block ${className ?? ""}`} />
    </>
  );
}

/** A card or dialog on its own, centred, at the width it really has. */
export function Sheet({ src, alt, caption, width = 440 }: { src: string; alt: string; caption?: ReactNode; width?: number }) {
  return (
    <figure className="not-prose my-8 flex flex-col items-center gap-3">
      <Themed name={src} alt={alt} width={width} className="w-full" />
      {caption ? <figcaption className="max-w-md text-center text-[13px] leading-snug text-fd-muted-foreground">{caption}</figcaption> : null}
    </figure>
  );
}

/** A flow told one screen at a time. */
export function CardSteps({ children }: { children: ReactNode }) {
  return <ol className="not-prose my-10 flex list-none flex-col gap-12 p-0 sm:gap-16">{children}</ol>;
}

export function CardStep({
  eyebrow,
  title,
  src,
  alt,
  children,
}: {
  /** Where this screen sits in the flow: "Step 1", "Then". */
  eyebrow: string;
  title: string;
  /** The capture's name under /docs/shots/card (its dark twin is the same name with -dark). */
  src: string;
  alt: string;
  children: ReactNode;
}) {
  return (
    <li className="grid items-center gap-6 sm:grid-cols-2 sm:gap-10 sm:[&:nth-child(even)>div:first-child]:order-2">
      <div className="max-w-sm">
        <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#c2410c] dark:text-[#ff8a5c]">{eyebrow}</span>
        <h3 className="mt-2 text-xl font-semibold tracking-[-0.02em] text-fd-foreground">{title}</h3>
        <p className="mt-2 text-[15px] leading-relaxed text-fd-muted-foreground">{children}</p>
      </div>
      <div className="w-full max-w-[26rem] justify-self-center">
        <Themed name={src} alt={alt} className="w-full" />
      </div>
    </li>
  );
}

/** The AI apps' marks (public/logos/ai). */
export const APP_LOGOS = {
  claude: "/logos/ai/claude.svg",
  "claude-code": "/logos/ai/claude-code.svg",
  chatgpt: "/logos/ai/chatgpt.svg",
  codex: "/logos/ai/codex.svg",
  cursor: "/logos/ai/cursor.svg",
  vscode: "/logos/ai/vscode.svg",
  copilot: "/logos/ai/copilot.svg",
  "gemini-cli": "/logos/ai/gemini-cli.svg",
  goose: "/logos/ai/goose.svg",
} as const;

/** An app's mark on a white tile, inline with text. */
export function TileLogo({ name, size = 22 }: { name: keyof typeof APP_LOGOS; size?: number }) {
  return (
    <span
      className="not-prose inline-grid shrink-0 place-items-center rounded-md border border-fd-border bg-white align-[-0.3em] text-black"
      style={{ width: size, height: size }}
    >
      <img src={APP_LOGOS[name]} alt="" width={size - 8} height={size - 8} style={{ width: size - 8, height: size - 8 }} />
    </span>
  );
}
