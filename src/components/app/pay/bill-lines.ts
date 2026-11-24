import { formatNgPhone } from "@/lib/phone";
import { validityLabel } from "@/lib/plans";

import type { ReviewRequest } from "./review-sheet";

/** Who and what a bill is for, in the two lines the review sheet, the ask sheet and a pay link all show. */
export function billLines(request: ReviewRequest): { title: string; subtitle: string } {
  const { service, phone, plan, demoLine, who } = request;
  return {
    title: who?.title ?? (demoLine ? "Todoku demo line" : formatNgPhone(phone ?? "")),
    subtitle:
      who?.subtitle ??
      (plan
        ? `${service.shortName} data · ${[plan.size, validityLabel(plan.validityDays)].filter(Boolean).join(", ") || plan.name}`
        : demoLine
          ? `${service.name} airtime gift · •••• ${demoLine.last4}`
          : `${service.name} airtime`),
  };
}
