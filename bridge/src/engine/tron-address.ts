import { bytesToHex, hexToBytes, sha256 } from "viem";

/**
 * Tron addresses: base58check of 0x41 + the 20-byte key hash, the same key hash as an EVM address (so one secp256k1
 * key has both). Used by the fee-cover wallet on Tron and to check typed Tron addresses.
 */

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58Decode(text: string): Uint8Array {
  let n = 0n;
  for (const c of text) {
    const i = ALPHABET.indexOf(c);
    if (i < 0) throw new Error("Not a base58 address");
    n = n * 58n + BigInt(i);
  }
  const hex = n.toString(16).padStart(50, "0");
  return hexToBytes(`0x${hex}`);
}

export function base58Encode(bytes: Uint8Array): string {
  let n = BigInt(bytesToHex(bytes));
  let out = "";
  while (n > 0n) {
    out = ALPHABET[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = `1${out}`;
  }
  return out;
}

/** A Tron address ("T…", base58check) as the full node's hex ("41…"), checksum verified. */
export function tronHex(address: string): string {
  const bytes = base58Decode(address);
  const body = bytes.slice(0, 21);
  const check = hexToBytes(sha256(sha256(body)));
  if (bytesToHex(check.slice(0, 4)) !== bytesToHex(bytes.slice(21, 25))) throw new Error("Bad Tron address checksum");
  return bytesToHex(body).slice(2);
}

/** The Tron address of an EVM address's key. */
export function tronFromEvm(evm: string): string {
  const body = hexToBytes(`0x41${evm.slice(2).toLowerCase()}`);
  const check = hexToBytes(sha256(sha256(body))).slice(0, 4);
  return base58Encode(new Uint8Array([...body, ...check]));
}

