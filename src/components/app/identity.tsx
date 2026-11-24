"use client";

import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Gem } from "lucide-react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { shortAddress } from "@/lib/format";
import { identityQuery } from "@/lib/query-keys";

/** A wallet's display name (its `.qie` name when it has one) and the QIE ID badges it has earned. */

export function useIdentity(address: string | undefined) {
  return useQuery(identityQuery(address));
}

export function IdentityName({ address, className }: { address: string; className?: string }) {
  const { data } = useIdentity(address);
  return (
    <span translate="no" className={className}>
      {data?.qieName ?? shortAddress(address)}
    </span>
  );
}

export function IdentityBadges({ address, size = "sm" }: { address: string; size?: "sm" | "md" }) {
  const { data } = useIdentity(address);
  if (!data) return null;
  const icon = size === "sm" ? "size-4" : "size-5";
  return (
    <span className="inline-flex items-center gap-1">
      {data.verified ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <BadgeCheck role="img" aria-label="Verified on QIE ID" className={`${icon} text-success-ink`} />
          </TooltipTrigger>
          <TooltipContent>Verified on QIE ID</TooltipContent>
        </Tooltip>
      ) : null}
      {data.isPaidId ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Gem role="img" aria-label="Paid .qie name" className={`${icon} text-success-ink`} />
          </TooltipTrigger>
          <TooltipContent>Paid .qie name</TooltipContent>
        </Tooltip>
      ) : null}
    </span>
  );
}

/** A round avatar made from the address, so every wallet looks different without an image. */
export function AddressAvatar({ address, className = "size-8" }: { address: string; className?: string }) {
  const hue = Number.parseInt(address.slice(2, 8), 16) % 360;
  const hue2 = (hue + 60) % 360;
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 rounded-full ${className}`}
      style={{ background: `linear-gradient(135deg, hsl(${hue} 70% 55%), hsl(${hue2} 70% 45%))` }}
    />
  );
}
