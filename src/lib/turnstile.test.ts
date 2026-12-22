import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import {
  TURNSTILE_TIMEOUT_MS,
  TURNSTILE_VERIFY_URL,
  turnstileConfig,
  verifyTurnstile,
} from "./turnstile";

const SECRET = "0x4AAAAAAA-test-secret-do-not-log";
const TOKEN = "XXXX.DUMMY.TOKEN.XXXX";

type Call = { url: string; body: URLSearchParams; signal: AbortSignal | null | undefined };

/** A siteverify stand-in: answers `reply` (or runs it), and keeps what it was sent. */
function cloudflare(reply: object | ((signal: AbortSignal) => Promise<Response>)) {
  const calls: Call[] = [];
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      body: new URLSearchParams(init?.body as URLSearchParams),
      signal: init?.signal,
    });
    if (typeof reply === "function") return reply(init!.signal!);
    return new Response(JSON.stringify(reply), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}

let warn: MockInstance<typeof console.warn>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("turnstileConfig", () => {
  it("is on only with both keys", () => {
    expect(turnstileConfig({ siteKey: "0x4site", secret: SECRET })).toEqual({ secret: SECRET });
    expect(turnstileConfig({ siteKey: " 0x4site ", secret: ` ${SECRET} ` })).toEqual({
      secret: SECRET,
    });
  });

  it("is off when either is unset or blank: nothing is checked", () => {
    for (const keys of [
      { siteKey: undefined, secret: undefined },
      { siteKey: "0x4site", secret: undefined },
      { siteKey: undefined, secret: SECRET },
      { siteKey: "", secret: SECRET },
      { siteKey: "0x4site", secret: "  " },
      { siteKey: null, secret: null },
    ]) {
      expect(turnstileConfig(keys)).toBeNull();
    }
  });
});

describe("verifyTurnstile", () => {
  it("passes a good token, asking Cloudflare with the secret, the token and the address", async () => {
    const cf = cloudflare({ success: true, "error-codes": [], hostname: "adamsrealtyga.com" });
    expect(await verifyTurnstile(TOKEN, "203.0.113.7", { secret: SECRET, fetch: cf.fetch })).toBe(
      null,
    );
    expect(cf.calls).toHaveLength(1);
    expect(cf.calls[0].url).toBe(TURNSTILE_VERIFY_URL);
    expect(cf.calls[0].url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(Object.fromEntries(cf.calls[0].body)).toEqual({
      secret: SECRET,
      response: TOKEN,
      remoteip: "203.0.113.7",
      idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it("leaves the address out when there is none", async () => {
    const cf = cloudflare({ success: true });
    await verifyTurnstile(TOKEN, null, { secret: SECRET, fetch: cf.fetch });
    expect(cf.calls[0].body.has("remoteip")).toBe(false);
  });

  it("calls a missing token missing, without asking Cloudflare", async () => {
    const cf = cloudflare({ success: true });
    for (const token of [undefined, null, "", "   "]) {
      expect(await verifyTurnstile(token, "203.0.113.7", { secret: SECRET, fetch: cf.fetch })).toBe(
        "turnstile-missing",
      );
    }
    expect(cf.calls).toHaveLength(0);
  });

  it("calls a token Cloudflare refuses failed", async () => {
    for (const codes of [["invalid-input-response"], ["timeout-or-duplicate"], []]) {
      const cf = cloudflare({ success: false, "error-codes": codes });
      expect(await verifyTurnstile(TOKEN, null, { secret: SECRET, fetch: cf.fetch })).toBe(
        "turnstile-failed",
      );
    }
    // A token far longer than any Cloudflare issues isn't worth asking about.
    const cf = cloudflare({ success: true });
    expect(
      await verifyTurnstile("x".repeat(5_000), null, { secret: SECRET, fetch: cf.fetch }),
    ).toBe("turnstile-failed");
    expect(cf.calls).toHaveLength(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it("calls our or Cloudflare's own trouble an error, and logs why without the secret", async () => {
    for (const codes of [["invalid-input-secret"], ["missing-input-secret"], ["internal-error"]]) {
      const cf = cloudflare({ success: false, "error-codes": codes });
      expect(await verifyTurnstile(TOKEN, "203.0.113.7", { secret: SECRET, fetch: cf.fetch })).toBe(
        "turnstile-error",
      );
    }
    const http = cloudflare(async () => new Response("Bad gateway", { status: 502 }));
    expect(await verifyTurnstile(TOKEN, null, { secret: SECRET, fetch: http.fetch })).toBe(
      "turnstile-error",
    );
    expect(http.calls).toHaveLength(2);
    const junk = cloudflare(async () => new Response("<html>", { status: 200 }));
    expect(await verifyTurnstile(TOKEN, null, { secret: SECRET, fetch: junk.fetch })).toBe(
      "turnstile-error",
    );
    const offline = cloudflare(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await verifyTurnstile(TOKEN, null, { secret: SECRET, fetch: offline.fetch })).toBe(
      "turnstile-error",
    );
    expect(offline.calls).toHaveLength(2);
    const logged = warn.mock.calls.map((c) => String(c[0])).join("\n");
    expect(warn).toHaveBeenCalledTimes(6);
    expect(logged).toContain("invalid-input-secret");
    expect(logged).not.toContain(SECRET);
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain("203.0.113.7");
  });

  it("asks once more after a dropped connection or a 5xx, with the same idempotency key", async () => {
    for (const glitch of [
      async () => new Response("Service unavailable", { status: 503 }),
      async () => {
        throw new TypeError("fetch failed");
      },
    ]) {
      let n = 0;
      const cf = cloudflare(async () =>
        n++ ? new Response(JSON.stringify({ success: true }), { status: 200 }) : glitch(),
      );
      expect(await verifyTurnstile(TOKEN, null, { secret: SECRET, fetch: cf.fetch })).toBeNull();
      expect(cf.calls).toHaveLength(2);
      expect(cf.calls[1].body.get("idempotency_key")).toBe(cf.calls[0].body.get("idempotency_key"));
    }
    // Each check has its own key.
    const a = cloudflare({ success: true });
    const b = cloudflare({ success: true });
    await verifyTurnstile(TOKEN, null, { secret: SECRET, fetch: a.fetch });
    await verifyTurnstile(TOKEN, null, { secret: SECRET, fetch: b.fetch });
    expect(a.calls[0].body.get("idempotency_key")).not.toBe(b.calls[0].body.get("idempotency_key"));
    expect(warn).not.toHaveBeenCalled();
  });

  it("doesn't ask again about a 4xx or a refused token", async () => {
    const bad = cloudflare(async () => new Response("Bad request", { status: 400 }));
    expect(await verifyTurnstile(TOKEN, null, { secret: SECRET, fetch: bad.fetch })).toBe(
      "turnstile-error",
    );
    expect(bad.calls).toHaveLength(1);
    const refused = cloudflare({ success: false, "error-codes": ["timeout-or-duplicate"] });
    await verifyTurnstile(TOKEN, null, { secret: SECRET, fetch: refused.fetch });
    expect(refused.calls).toHaveLength(1);
  });

  it("gives up on a slow Cloudflare after the timeout: an error, never a throw", async () => {
    // Answers only when the request is cancelled, as fetch does.
    const hang = cloudflare(
      (signal) =>
        new Promise<Response>((_resolve, reject) => {
          signal.addEventListener("abort", () =>
            reject(new DOMException("This operation was aborted", "AbortError")),
          );
        }),
    );
    const started = Date.now();
    await expect(
      verifyTurnstile(TOKEN, null, { secret: SECRET, fetch: hang.fetch, timeoutMs: 50 }),
    ).resolves.toBe("turnstile-error");
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(hang.calls[0].signal?.aborted).toBe(true);
    // No second try once the time is up.
    expect(hang.calls).toHaveLength(1);
    expect(String(warn.mock.calls[0][0])).toContain("timeout");
  });

  it("waits about 3.5 seconds by default", async () => {
    expect(TURNSTILE_TIMEOUT_MS).toBe(3_500);
    vi.useFakeTimers();
    try {
      const hang = cloudflare(
        (signal) =>
          new Promise<Response>((_resolve, reject) => {
            signal.addEventListener("abort", () => reject(new Error("aborted")));
          }),
      );
      let outcome: string | null | undefined;
      void verifyTurnstile(TOKEN, null, { secret: SECRET, fetch: hang.fetch }).then(
        (r) => (outcome = r),
      );
      await vi.advanceTimersByTimeAsync(3_400);
      expect(outcome).toBeUndefined();
      await vi.advanceTimersByTimeAsync(200);
      expect(outcome).toBe("turnstile-error");
    } finally {
      vi.useRealTimers();
    }
  });
});
