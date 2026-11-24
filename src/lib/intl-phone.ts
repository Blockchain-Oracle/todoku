/**
 * Mobile numbers for airtime abroad (S14), shared by the screen and the server so both read a number the same way.
 * Fonbnk takes the international form without "+": 254712345678.
 */

export const ABROAD_COUNTRIES = {
  KE: { dial: "254", currency: "KES", name: "Kenya", people: "Kenyan", flag: "🇰🇪", localDigits: 9, firstDigit: /^[17]/, example: "0712 345 678", presets: [50, 100, 200, 500, 1000] },
  GH: { dial: "233", currency: "GHS", name: "Ghana", people: "Ghanaian", flag: "🇬🇭", localDigits: 9, firstDigit: /^[25]/, example: "024 123 4567", presets: [5, 10, 20, 50, 100] },
} as const;

export type AbroadCountryCode = keyof typeof ABROAD_COUNTRIES;

export function isAbroadCountry(country: string): country is AbroadCountryCode {
  return country in ABROAD_COUNTRIES;
}

/** "0712 345 678", "+254712345678", "712345678" → "254712345678"; null when it isn't a mobile number there. */
export function normalizeIntlPhone(country: AbroadCountryCode, input: string): string | null {
  const { dial, localDigits, firstDigit } = ABROAD_COUNTRIES[country];
  const digits = input.replace(/\D/g, "");
  let local: string | null = null;
  if (digits.startsWith(dial) && digits.length === dial.length + localDigits) local = digits.slice(dial.length);
  else if (digits.startsWith("0") && digits.length === localDigits + 1) local = digits.slice(1);
  else if (digits.length === localDigits) local = digits;
  if (!local || !firstDigit.test(local)) return null;
  return `${dial}${local}`;
}

/** "254712345678" → "+254 712 345 678". */
export function formatIntlPhone(full: string): string {
  const dial = Object.values(ABROAD_COUNTRIES).find((c) => full.startsWith(c.dial))?.dial;
  if (!dial) return full;
  const local = full.slice(dial.length);
  return `+${dial} ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`.trim();
}
