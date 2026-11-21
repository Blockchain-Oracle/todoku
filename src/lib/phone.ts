import { PAY } from "@/config/constants";

/**
 * Nigerian mobile numbers in the local form people type and read: 11 digits starting 070/080/081/090/091.
 * A pasted international number (+234 803…) is turned into the local form.
 */

export function normalizeNgPhone(input: string): string {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("234") && digits.length > 3) digits = `0${digits.slice(3)}`;
  else if (digits.length > 0 && !digits.startsWith("0") && /^[789]/.test(digits)) digits = `0${digits}`;
  return digits.slice(0, PAY.ngPhoneDigits);
}

/** "08031234567" → "0803 123 4567" (partial input formats as it grows). */
export function formatNgPhone(local: string): string {
  const parts = [local.slice(0, 4), local.slice(4, 7), local.slice(7, 11)].filter(Boolean);
  return parts.join(" ");
}

export function isValidNgPhone(local: string): boolean {
  return /^0[789][01]\d{8}$/.test(local);
}

/** "0803 •••• 4567"-style masking for screens that must not show the whole number. */
export function maskedPhoneTail(last4: string): string {
  return `•••• ${last4}`;
}
