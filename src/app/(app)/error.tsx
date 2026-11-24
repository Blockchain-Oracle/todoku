"use client";

import { ErrorState } from "@/components/site/error-state";

/** Errors in the app show inside the app's frame, with the tabs still there. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorState error={error} reset={reset} home="/app" />;
}
