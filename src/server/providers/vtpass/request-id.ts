import { randomBytes } from "node:crypto";

/**
 * VTpass request ids (rails-integration.md §1.3): 12+ characters, the first 12 numeric `YYYYMMDDHHmm` in
 * Africa/Lagos time and dated today, then any alphanumeric suffix. A reused id returns `014`; an id with a past
 * date returns `085`. The id is the only idempotency key VTpass has, so it is generated once per order and stored
 * before the first `pay` call.
 */

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const SUFFIX_LENGTH = 12;

const lagosFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Lagos",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** `YYYYMMDDHHmm` in Africa/Lagos time. */
export function lagosStamp(at: Date = new Date()): string {
  const parts = Object.fromEntries(lagosFormatter.formatToParts(at).map((p) => [p.type, p.value]));
  return `${parts.year}${parts.month}${parts.day}${parts.hour}${parts.minute}`;
}

/** `YYYYMMDD` in Africa/Lagos time (the "date" part of a request id). */
export function lagosDate(at: Date = new Date()): string {
  return lagosStamp(at).slice(0, 8);
}

function randomSuffix(length: number): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

export function buildRequestId(at: Date = new Date()): string {
  return `${lagosStamp(at)}${randomSuffix(SUFFIX_LENGTH)}`;
}

/** True once the Lagos date of the request id is before today's Lagos date. */
export function isRequestIdFromPastDay(requestId: string, now: Date = new Date()): boolean {
  return requestId.slice(0, 8) < lagosDate(now);
}
