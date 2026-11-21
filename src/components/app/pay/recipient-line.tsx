"use client";

import type { ServiceEntry } from "@/config/services";
import { formatNgPhone } from "@/lib/phone";

import { OperatorLogo } from "./operator-logo";

/** Who the order is for, with a way back to change it (Wise's "Review details" sections with a Change link). */
export function RecipientLine({
  service,
  phone,
  onChange,
}: {
  service: ServiceEntry;
  phone: string;
  onChange?: () => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-wash px-3 py-2.5">
      <OperatorLogo name={service.shortName} logo={service.logo} className="size-9" />
      <div className="min-w-0 flex-1">
        <p className="amount truncate font-semibold">{formatNgPhone(phone)}</p>
        <p className="truncate text-xs text-muted-foreground">{service.name}</p>
      </div>
      {onChange ? (
        <button type="button" onClick={onChange} className="text-sm font-semibold underline-offset-4 hover:underline">
          Change
        </button>
      ) : null}
    </div>
  );
}
