"use client";

import { usePathname } from "next/navigation";

/** The link that found no lane, as the 404's ticket shows it. */
export function LostPath({ className }: { className?: string }) {
  const path = usePathname();
  return <span className={className}>{path || "/"}</span>;
}
