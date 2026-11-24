import { cn } from "@/lib/utils";

/**
 * The Todoku wordmark: the name set in Funnel Display with an orange "live" dot riding the final letter, the one
 * mark the brand repeats wherever something is happening right now.
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span translate="no" className={cn("relative inline-flex items-baseline font-display text-[1.45rem] font-bold leading-none tracking-[-0.045em]", className)}>
      todoku
      <span aria-hidden className="ml-[0.06em] inline-block size-[0.28em] translate-y-[-0.52em] rounded-full bg-live" />
    </span>
  );
}
