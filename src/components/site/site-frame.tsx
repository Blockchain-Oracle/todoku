import { type ReactNode, Suspense } from "react";

import { ClosingFooter } from "./closing-footer";
import { SiteNav } from "./site-nav";

/**
 * The frame for public pages (landing, scorecard): the nav, the page, and the close with the footer in one screen,
 * straight inside <body> (which is the flex column). Pages own their own sections on the shared .wrap. No wallet code.
 */
export function SiteFrame({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense fallback={null}>
        <SiteNav />
      </Suspense>
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <ClosingFooter />
    </>
  );
}
