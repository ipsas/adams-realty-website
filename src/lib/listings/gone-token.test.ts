import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { goneToken, validGoneToken } from "./gone-token";

const SECRET = "test-secret-test-secret-test-secret-0123";
const SLUG = "1504-magnolia-ct-canon-ga-30520-17c6dgn";

describe("goneToken", () => {
  it("is the hex HMAC-SHA256 of the slug, keyed by the secret", () => {
    const token = goneToken(SLUG, SECRET);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(token).toBe(goneToken(SLUG, SECRET));
    expect(token).toBe(
      createHmac("sha256", SECRET).update(`listing-gone-v1:${SLUG}`).digest("hex"),
    );
  });

  it("differs by slug and by secret", () => {
    const token = goneToken(SLUG, SECRET);
    expect(goneToken(`${SLUG}x`, SECRET)).not.toBe(token);
    expect(goneToken(SLUG, `${SECRET}x`)).not.toBe(token);
  });
});

describe("validGoneToken", () => {
  const token = goneToken(SLUG, SECRET);

  it("accepts the slug's own token", () => {
    expect(validGoneToken(SLUG, token, SECRET)).toBe(true);
  });

  it("refuses another slug's token, or one made with another secret", () => {
    expect(validGoneToken(SLUG, goneToken("royston-ga-30662-0abc123", SECRET), SECRET)).toBe(false);
    expect(validGoneToken(SLUG, goneToken(SLUG, "another-secret"), SECRET)).toBe(false);
    expect(validGoneToken(`${SLUG}x`, token, SECRET)).toBe(false);
  });

  it("refuses no token, and anything not shaped like one", () => {
    for (const bad of [
      null,
      undefined,
      "",
      token.slice(0, 63),
      `${token}0`,
      token.toUpperCase(),
      ` ${token.slice(1)}`,
      "z".repeat(64),
      SLUG,
    ]) {
      expect(validGoneToken(SLUG, bad, SECRET), String(bad)).toBe(false);
    }
  });
});
