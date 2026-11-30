"use client";

import { usePathname } from "next/navigation";

/** The address that didn't arrive, as the 404's receipt shows it. */
export function LostPath({ className }: { className?: string }) {
  const path = usePathname();
  return <span className={className}>{path || "/"}</span>;
}
