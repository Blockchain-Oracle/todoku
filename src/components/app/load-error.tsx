import { RotateCcw } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * What a list or card shows when its data didn't load: what is missing, in plain words, and Try again. Never an empty
 * space or a skeleton that waits for ever.
 */
export function LoadError({ children, onRetry, retrying = false, className }: { children: ReactNode; onRetry: () => void; retrying?: boolean; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-border bg-card p-4 text-sm", className)}>
      <p className="text-body">{children}</p>
      <Button variant="outline" size="sm" onClick={onRetry} loading={retrying}>
        <RotateCcw className="size-3.5" /> Try again
      </Button>
    </div>
  );
}
