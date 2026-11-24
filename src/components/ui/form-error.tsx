import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * A form's error, read out as soon as it appears (role="alert"), with an icon so it never relies on colour alone.
 * Say what went wrong and how to fix it. Give it an id and point the field at it with aria-describedby.
 */
export function FormError({ id, children, className }: { id?: string; children: ReactNode; className?: string }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className={cn("flex items-start gap-1.5 text-sm text-destructive", className)}>
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
