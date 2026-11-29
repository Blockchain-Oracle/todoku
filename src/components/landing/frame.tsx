import type { CSSProperties, ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The landing page's section box (landing.css): one or two screens (`screens`), a phone count of its own
 * (`phoneScreens`), the shared .wrap, and an optional dealt moment on the section itself.
 */
export function Section({
  id,
  label,
  screens = 1,
  phoneScreens,
  ground,
  moment,
  momentOpts,
  className,
  bare = false,
  children,
}: {
  id?: string;
  /** For a section without a visible h2 (the statement's h2 is its own text). */
  label?: string;
  screens?: 1 | 2;
  phoneScreens?: 1 | 2 | 3;
  ground?: "surface" | "ink";
  moment?: "letters-assemble" | "line-carries-colour";
  momentOpts?: Record<string, unknown>;
  className?: string;
  /** Inside another section (a tab panel): no section box, no screen height, just the content. */
  bare?: boolean;
  children: ReactNode;
}) {
  if (bare) {
    return (
      <div id={id} aria-label={label} className={cn("lp-panel", className)}>
        {children}
      </div>
    );
  }
  const style = { "--h": screens, ...(phoneScreens ? { "--hm": phoneScreens } : {}) } as CSSProperties;
  return (
    <section
      id={id}
      aria-label={label}
      data-moment={moment}
      data-moment-opts={momentOpts ? JSON.stringify(momentOpts) : undefined}
      className={cn("lp-section", ground === "surface" && "lp-ground-surface", ground === "ink" && "lp-ground-ink", className)}
      style={style}
    >
      <div className="wrap">{children}</div>
    </section>
  );
}

/** A section's head: the h2 on the left line, the grey lead (and its one link) on the split line. */
export function Head({ title, children, id }: { title: ReactNode; children?: ReactNode; id?: string }) {
  return (
    <div className="lp-head">
      <h2 id={id} className="lp-h2">
        {title}
      </h2>
      {children ? <div className="lp-lead space-y-3">{children}</div> : null}
    </div>
  );
}
