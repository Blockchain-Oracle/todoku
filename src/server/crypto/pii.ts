import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

import { serverEnv } from "@/config/env";

/**
 * Recipients (phone, meter, smartcard) and tokens/PINs are stored encrypted (binding rule 8).
 * AES-256-GCM with a random 96-bit IV; the stored form is `v1.<iv>.<tag>.<ciphertext>` in base64url.
 * Duplicate and cap checks use an HMAC of the normalised value, so they never need to decrypt.
 */

const VERSION = "v1";

function key(): Buffer {
  const raw = serverEnv().PII_ENC_KEY;
  if (!raw) throw new Error("PII_ENC_KEY is not configured");
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== 32) throw new Error("PII_ENC_KEY must be 32 bytes, base64-encoded");
  return buf;
}

export function encrypt(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decrypt(stored: string): string {
  const [version, iv, tag, ciphertext] = stored.split(".");
  if (version !== VERSION || !iv || !tag || !ciphertext) throw new Error("Unrecognised ciphertext format");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

/** Keyed hash of a normalised identifier (digits only), for equality checks. */
export function identifierHash(value: string): string {
  const normalised = value.replace(/\D/g, "") || value.trim().toLowerCase();
  return createHmac("sha256", key()).update(normalised).digest("base64url");
}

export function last4(value: string): string {
  const digits = value.replace(/\D/g, "");
  return (digits || value).slice(-4);
}

/** "ADAEZE OKONKWO" → "Adaeze O." (a public receipt never shows a full name). */
export function maskName(full: string | null | undefined): string | null {
  if (!full) return null;
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  const first = cap(parts[0]);
  return parts.length > 1 ? `${first} ${parts[parts.length - 1].charAt(0).toUpperCase()}.` : first;
}
