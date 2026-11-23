import { decrypt, encrypt } from "@/server/crypto/pii";
import type { DeliveryVault } from "@/server/providers/vtpass/outcome";

/**
 * The delivery vault at rest: the token, key-change codes and PIN cards as one encrypted JSON value. Bearer
 * secrets (whoever has a token can load it into the meter), so they are only decrypted for the wallet that paid.
 */

export function sealVault(vault: DeliveryVault): string {
  return encrypt(JSON.stringify({ v: 1, ...vault }));
}

export function openVault(secretEnc: string): DeliveryVault {
  const plain = decrypt(secretEnc);
  try {
    const parsed = JSON.parse(plain) as Partial<DeliveryVault> & { v?: number };
    if (parsed && typeof parsed === "object" && parsed.v === 1) {
      return {
        token: parsed.token ?? null,
        kcts: parsed.kcts ?? [],
        resetToken: parsed.resetToken ?? null,
        configureToken: parsed.configureToken ?? null,
        pins: parsed.pins ?? [],
      };
    }
  } catch {
    // Not JSON: a row from before the vault, holding the bare token.
  }
  return { token: plain, kcts: [], resetToken: null, configureToken: null, pins: [] };
}
