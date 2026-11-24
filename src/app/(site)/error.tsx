"use client";

import { ErrorState } from "@/components/site/error-state";

/** Errors on the public pages show inside the site's own frame. */
export default function SiteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorState error={error} reset={reset} />;
}
