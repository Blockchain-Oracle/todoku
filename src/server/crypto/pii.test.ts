import { randomBytes } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.DATABASE_URL ??= "postgres://unused";
  process.env.PII_ENC_KEY = randomBytes(32).toString("base64");
});

describe("PII encryption", async () => {
  const { decrypt, encrypt, identifierHash, last4, maskName } = await import("./pii");

  it("round-trips and never stores plaintext", () => {
    const stored = encrypt("08031234567");
    expect(stored).not.toContain("08031234567");
    expect(decrypt(stored)).toBe("08031234567");
  });

  it("uses a fresh IV every time", () => {
    expect(encrypt("x")).not.toBe(encrypt("x"));
  });

  it("rejects tampered ciphertext", () => {
    const stored = encrypt("1111111111111");
    const parts = stored.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decrypt(parts.join("."))).toThrow();
  });

  it("hashes identifiers the same regardless of formatting", () => {
    expect(identifierHash("0803 123 4567")).toBe(identifierHash("08031234567"));
    expect(identifierHash("08031234567")).not.toBe(identifierHash("08031234568"));
  });

  it("masks names and numbers", () => {
    expect(maskName("ADAEZE OKONKWO")).toBe("Adaeze O.");
    expect(maskName("TESTMETER1")).toBe("Testmeter1");
    expect(maskName("")).toBeNull();
    expect(last4("08031234567")).toBe("4567");
  });
});
