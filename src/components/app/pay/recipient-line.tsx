"use client";

import type { ServiceEntry } from "@/config/services";
import { formatNgPhone } from "@/lib/phone";

import { OperatorLogo } from "./operator-logo";

/**
 * Who the order is for, with a way back to change it (Wise's "Review details" sections with a Change link).
 * A phone number by default; meters, smartcards and PINs pass their own title and subtitle.
 */
export function RecipientLine({
  service,
  phone,
  title,
  subtitle,
  onChange,
}: {
  service: ServiceEntry;
  phone?: string;
  title?: string;
  subtitle?: string;
  onChange?: () => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-[20px] border border-border bg-card px-3 py-2.5">
      <OperatorLogo name={service.shortName} logo={service.logo} className="size-9" />
      <div className="min-w-0 flex-1">
        <p className="amount truncate font-semibold">{title ?? formatNgPhone(phone ?? "")}</p>
        <p className="truncate text-xs text-muted-foreground">{subtitle ?? service.name}</p>
      </div>
      {onChange ? (
        <button
          type="button"
          onClick={onChange}
          className="min-h-11 rounded-full border border-border px-4 text-sm font-semibold transition-colors hover:bg-muted sm:min-h-9 sm:pointer-coarse:min-h-11"
        >
          Change
        </button>
      ) : null}
    </div>
  );
}
