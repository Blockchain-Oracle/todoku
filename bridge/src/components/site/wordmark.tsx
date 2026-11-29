import { cn } from "@/lib/utils";

/** The Todoku wordmark (copied from Todoku) with "bridge" in the grey second line beside it. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span translate="no" className={cn("inline-flex items-baseline gap-[0.32em] font-display text-[1.45rem] font-bold leading-none tracking-[-0.045em]", className)}>
      <span className="relative inline-flex items-baseline">
        todoku
        <span aria-hidden className="ml-[0.06em] inline-block size-[0.28em] translate-y-[-0.52em] rounded-full bg-live" />
      </span>
      <span className="font-semibold text-second">bridge</span>
    </span>
  );
}
