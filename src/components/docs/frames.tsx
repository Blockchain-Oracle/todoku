/* eslint-disable @next/next/no-img-element -- pre-sized WebP captures served from public/docs */
import type { ReactNode } from "react";

/**
 * Real captures of Todoku in frames: a phone (ink bezel, 390:844 screen), a row of phones that scrolls sideways on
 * small screens, and a desktop window for the 1920 × 1080 captures.
 */

export function Phone({ src, alt, caption, eager = false }: { src: string; alt: string; caption?: ReactNode; eager?: boolean }) {
  return (
    <figure className="not-prose m-0 flex flex-col items-center gap-3">
      <div className="w-full max-w-[16.5rem] rounded-[2.6rem] bg-[#161617] p-[3.4%] shadow-[0_22px_50px_-22px_rgb(22_22_23/0.55)] ring-1 ring-black/5 dark:ring-white/10">
        <div className="overflow-hidden rounded-[2.2rem] bg-background">
          <img
            src={`/docs/shots/phone/${src}.webp`}
            alt={alt}
            width={780}
            height={1688}
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            className="block aspect-[390/844] w-full object-cover object-top"
          />
        </div>
      </div>
      {caption ? <figcaption className="max-w-[16.5rem] text-center text-[13px] leading-snug text-muted-foreground">{caption}</figcaption> : null}
    </figure>
  );
}

/** Phones side by side; on a phone they scroll sideways instead of shrinking. */
export function Phones({ children }: { children: ReactNode }) {
  return (
    <div className="not-prose -mx-4 my-8 overflow-x-auto px-4 [scrollbar-width:none]">
      <div className="grid min-w-[34rem] auto-cols-fr grid-flow-col gap-5 sm:min-w-0">{children}</div>
    </div>
  );
}

/** A desktop capture (1920 × 1080) in a browser window, with its address. */
export function Shot({ src, alt, caption, url = "todokupay.xyz" }: { src: string; alt: string; caption?: ReactNode; url?: string }) {
  return (
    <figure className="not-prose my-8">
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_18px_44px_-26px_rgb(22_22_23/0.45)]">
        <div className="flex h-8 items-center gap-1.5 border-b border-border bg-muted px-3.5">
          <span className="size-2.5 rounded-full bg-foreground/15" />
          <span className="size-2.5 rounded-full bg-foreground/15" />
          <span className="size-2.5 rounded-full bg-foreground/15" />
          <span className="ms-3 truncate font-mono text-[11px] text-muted-foreground">{url}</span>
        </div>
        <a href={`/docs/shots/wide/${src}.webp`} target="_blank" rel="noreferrer" aria-label={`Open full size: ${alt}`}>
          <img src={`/docs/shots/wide/${src}.webp`} alt={alt} width={1600} height={900} loading="lazy" decoding="async" className="block h-auto w-full" />
        </a>
      </div>
      {caption ? <figcaption className="mt-3 text-center text-[13px] text-muted-foreground">{caption}</figcaption> : null}
    </figure>
  );
}

/** A cropped capture (the AI card, a printed receipt) on a soft panel. */
export function Crop({ src, alt, caption, width, height }: { src: string; alt: string; caption?: ReactNode; width: number; height: number }) {
  return (
    <figure className="not-prose my-8">
      <div className="flex justify-center rounded-2xl bg-muted p-5 sm:p-8">
        <img src={`/docs/shots/${src}.webp`} alt={alt} width={width} height={height} loading="lazy" decoding="async" className="block h-auto w-full max-w-[34rem] rounded-xl" />
      </div>
      {caption ? <figcaption className="mt-3 text-center text-[13px] text-muted-foreground">{caption}</figcaption> : null}
    </figure>
  );
}
