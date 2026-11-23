/**
 * Data plans as people read them: size first, then how long it lasts. VTpass names mix price, size and validity in
 * free text that differs per network ("N1000 1.5GB - 30 days", "Airtel Data Bundle - 1,000 Naira - 1.5GB - 30 Days",
 * "9mobile 1GB + 100MB (1 day) - 300 Naira"), so the parts are read out of the name; the price always comes from
 * `variation_amount`, never from the text.
 */

export interface PlanView {
  code: string;
  amount: number;
  /** "1.5GB", or null when the name has no size. */
  size: string | null;
  /** Days the plan lasts, or null when the name doesn't say. */
  validityDays: number | null;
  /** What's left of the name after size, validity, price and network words: "Binge", "7GB + 4GB Night". */
  detail: string | null;
  /** The provider's full name, for search and as a fallback title. */
  name: string;
}

export type ValidityBucket = "day" | "week" | "month" | "long";

export const VALIDITY_BUCKETS: readonly { id: ValidityBucket; label: string }[] = [
  { id: "day", label: "Daily" },
  { id: "week", label: "Weekly" },
  { id: "month", label: "Monthly" },
  { id: "long", label: "Longer" },
];

const SIZE = /(\d+(?:\.\d+)?)\s*(TB|GB|MB)\b/i;
const HOURS = /(\d+)\s*(?:hrs?|hours?)\b/i;
const DAYS = /(\d+)\s*-?\s*days?\b/i;
const WEEKS = /(\d+)\s*-?\s*weeks?\b/i;
const MONTHS = /(\d+)\s*-?\s*months?\b/i;
const YEARS = /(\d+)\s*-?\s*years?\b/i;
const WORDS: [RegExp, number][] = [
  [/\bdaily\b/i, 1],
  [/\bweekly\b/i, 7],
  [/\bmonthly\b/i, 30],
];

function validityDays(name: string): number | null {
  const hours = name.match(HOURS);
  if (hours) return Math.max(1, Math.round(Number(hours[1]) / 24));
  const days = name.match(DAYS);
  if (days) return Number(days[1]);
  const weeks = name.match(WEEKS);
  if (weeks) return Number(weeks[1]) * 7;
  const months = name.match(MONTHS);
  if (months) return Number(months[1]) * 30;
  const years = name.match(YEARS);
  if (years) return Number(years[1]) * 365;
  for (const [pattern, value] of WORDS) if (pattern.test(name)) return value;
  return null;
}

const NOISE = [
  /\b(?:airtel|mtn|glo|9mobile|etisalat|t2)\b/gi,
  /\bdata(?:\s+bundle|\s+plan)?\b/gi,
  /\bN\s?[\d,]+(?:\.\d+)?\b/g,
  /\b[\d,]+(?:\.\d+)?\s*naira\b/gi,
  /₦\s?[\d,]+/g,
  /\bplan\b/gi,
  /\bone-?off\b/gi,
];

function detailOf(name: string, size: string | null): string | null {
  let rest = name;
  if (size) rest = rest.replace(SIZE, "");
  for (const pattern of [HOURS, DAYS, WEEKS, MONTHS, YEARS, ...WORDS.map(([p]) => p)]) rest = rest.replace(pattern, "");
  for (const pattern of NOISE) rest = rest.replace(pattern, "");
  rest = rest
    .replace(/\(\s*\)/g, "")
    .replace(/^[\s\-–,()]+|[\s\-–,(+]+$/g, "")
    .replace(/\s*-\s*-\s*/g, " - ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return rest.length > 2 ? rest : null;
}

export function describePlan(plan: { code: string; name: string; amount: number }): PlanView {
  const sizeMatch = plan.name.match(SIZE);
  const size = sizeMatch ? `${sizeMatch[1]}${sizeMatch[2].toUpperCase()}` : null;
  return {
    code: plan.code,
    amount: plan.amount,
    size,
    validityDays: validityDays(plan.name),
    detail: detailOf(plan.name, size),
    name: plan.name.trim(),
  };
}

export function validityBucket(days: number | null): ValidityBucket | null {
  if (days === null) return null;
  if (days <= 2) return "day";
  if (days <= 14) return "week";
  if (days <= 31) return "month";
  return "long";
}

export function validityLabel(days: number | null): string | null {
  if (days === null) return null;
  if (days === 1) return "1 day";
  if (days % 365 === 0) return days === 365 ? "1 year" : `${days / 365} years`;
  return `${days} days`;
}

/**
 * TV bouquet names without the price VTpass writes into them: "DStv Padi N1,850" → "DStv Padi",
 * "Nova - 900 Naira - 1 Month" → "Nova · 1 Month", "Full - 6 months - 14,700" → "Full · 6 months".
 * The price shown is always `variation_amount`.
 */
export function bouquetLabel(name: string): string {
  return name
    .replace(/\s*[-–]?\s*N\s?[\d,]+(?:\.\d+)?\b/g, "")
    .replace(/\s*-\s*[\d,]+\s*Naira\b/gi, "")
    .replace(/\s*-\s*[\d,]{4,}\s*$/, "")
    .replace(/\s+-\s+/g, " · ")
    .replace(/\s{2,}/g, " ")
    .trim();
}
