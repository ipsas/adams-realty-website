import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { LimitResult, LimitWindow } from "@/lib/rate-limit-db";

// The burst count runs against Postgres's rate_limits through hitRateLimits; here a stand-in
// keeps its own counts (the statement itself is covered by rate-limit-db.db.test.ts).
const h = vi.hoisted(() => ({
  counts: new Map<string, number>(),
  calls: [] as { subject: string; windows: string[] }[],
  impl: null as null | (() => Promise<LimitResult>),
}));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/rate-limit-db", () => ({
  hitRateLimits: async (_db: unknown, subject: string, windows: LimitWindow[]) => {
    h.calls.push({ subject, windows: windows.map((w) => w.name) });
    if (h.impl) return h.impl();
    let exceeded: string | null = null;
    for (const w of windows) {
      const key = `${w.name}:${subject}`;
      const n = (h.counts.get(key) ?? 0) + 1;
      h.counts.set(key, n);
      if (n > w.limit) exceeded ??= w.name;
    }
    return { ok: !exceeded, retryAfter: exceeded ? 60 : 0, exceeded };
  },
}));

const { POST } = await import("./route");

const TAP = { page_class: "listing", cta_position: "sticky_bar", referrer_class: "google" };
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

let ipCounter = 0;
/** A fresh address per test, so the burst count doesn't carry between them. */
let ip = "";

const post = (body: string, headers: Record<string, string> = {}) =>
  POST(
    new Request("https://adamsrealtyga.com/api/telemetry/tel-click", {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        "user-agent": IPHONE,
        "x-forwarded-for": ip,
        ...headers,
      },
    }),
  );
const tap = (headers: Record<string, string> = {}) => post(JSON.stringify(TAP), headers);

const log = vi.spyOn(console, "info");
beforeEach(() => {
  log.mockReset().mockImplementation(() => {});
  ip = `203.0.113.${++ipCounter}`;
  h.counts.clear();
  h.calls = [];
  h.impl = null;
});
afterAll(() => log.mockRestore());

describe("POST /api/telemetry/tel-click", () => {
  it("answers 204 with no body, and logs one line of the three words", async () => {
    const res = await tap({ "sec-fetch-site": "same-origin" });
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.parse(log.mock.calls[0][0])).toEqual({ event: "tel_click", ...TAP });
  });

  it("logs nothing of the request around it", async () => {
    await post(JSON.stringify(TAP), {
      "x-forwarded-for": "203.0.113.9",
      "user-agent": "Mozilla/5.0 (iPhone)",
      cookie: "session=secret",
      referer: "https://adamsrealtyga.com/homes/1-oak-st",
    });
    expect(log).toHaveBeenCalledOnce();
    expect(String(log.mock.calls[0][0])).not.toMatch(/203\.0\.113|iPhone|secret|oak-st/);
  });

  it.each([
    ["an unknown page class", { ...TAP, page_class: "checkout" }],
    ["an unknown position", { ...TAP, cta_position: "<script>" }],
    ["an unknown referrer class", { ...TAP, referrer_class: "facebook" }],
    ["a missing field", { page_class: "home", cta_position: "hero" }],
    ["an extra field, such as a phone number", { ...TAP, phone: "706-246-0053" }],
    ["a list", [TAP]],
    ["null", null],
  ])("refuses %s, and logs nothing", async (_name, body) => {
    expect((await post(JSON.stringify(body))).status).toBe(400);
    expect(log).not.toHaveBeenCalled();
  });

  it("refuses text that isn't JSON, and an empty body", async () => {
    expect((await post("page_class=home")).status).toBe(400);
    expect((await post("")).status).toBe(400);
    expect(log).not.toHaveBeenCalled();
  });

  it("refuses a body far longer than a valid one", async () => {
    expect((await post(JSON.stringify({ ...TAP, pad: "x".repeat(600) }))).status).toBe(413);
    expect((await post("{}", { "content-length": "100000" })).status).toBe(413);
    expect(log).not.toHaveBeenCalled();
  });

  it("refuses another site's page", async () => {
    for (const from of ["cross-site", "same-site", "none"]) {
      expect((await tap({ "sec-fetch-site": from })).status).toBe(403);
    }
    expect(log).not.toHaveBeenCalled();
  });
});

describe("robots' taps", () => {
  it.each([
    ["HeadlessChrome", "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/131.0.0.0 Safari/537.36"],
    ["Playwright", "Mozilla/5.0 Playwright/1.49.0"],
    ["Puppeteer", "Mozilla/5.0 Puppeteer/23.10.0"],
    ["Selenium", "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0.0.0 Selenium"],
    ["PhantomJS", "Mozilla/5.0 (Unknown; Linux x86_64) PhantomJS/2.1.1 Safari/538.1"],
    ["a crawler", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"],
    ["an HTTP library", "python-requests/2.32.3"],
  ])("from %s: the usual 204, nothing logged or counted", async (_name, ua) => {
    const res = await tap({ "user-agent": ua });
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(log).not.toHaveBeenCalled();
    expect(h.calls).toEqual([]);
  });

  it("with no user agent, or an empty one: the same", async () => {
    const req = new Request("https://adamsrealtyga.com/api/telemetry/tel-click", {
      method: "POST",
      body: JSON.stringify(TAP),
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
    });
    // A Request built without one sends none.
    expect(req.headers.get("user-agent")).toBeNull();
    expect((await POST(req)).status).toBe(204);
    expect((await tap({ "user-agent": "" })).status).toBe(204);
    expect((await tap({ "user-agent": "   " })).status).toBe(204);
    expect(log).not.toHaveBeenCalled();
  });
});

describe("the burst limit", () => {
  it("counts each tap against its address's minute and hour", async () => {
    await tap();
    expect(h.calls).toEqual([{ subject: ip, windows: ["tel-click-ip:1m", "tel-click-ip:1h"] }]);
  });

  it("logs 15 taps a minute from one address, then answers 204 without logging", async () => {
    for (let i = 0; i < 15; i++) expect((await tap()).status).toBe(204);
    expect(log).toHaveBeenCalledTimes(15);
    for (let i = 0; i < 3; i++) {
      const res = await tap();
      expect(res.status).toBe(204);
      expect(await res.text()).toBe("");
    }
    expect(log).toHaveBeenCalledTimes(15);
    // Another address is counted on its own.
    ip = "198.51.100.20";
    await tap();
    expect(log).toHaveBeenCalledTimes(16);
  });

  it("logs 60 taps an hour from one address", async () => {
    // Every 15 taps a new minute: its window restarts, the hour's carries on.
    const nextMinute = () => {
      for (const k of [...h.counts.keys()]) if (k.startsWith("tel-click-ip:1m:")) h.counts.delete(k);
    };
    for (let i = 0; i < 60; i++) {
      if (i % 15 === 0) nextMinute();
      await tap();
    }
    expect(log).toHaveBeenCalledTimes(60);
    nextMinute();
    expect((await tap()).status).toBe(204);
    expect(log).toHaveBeenCalledTimes(60);
  });

  it("counts an IPv6 client by its /64", async () => {
    ip = "2001:db8:77:5:aaaa:bbbb:cccc:1";
    for (let i = 0; i < 15; i++) {
      await tap({ "x-forwarded-for": `2001:db8:77:5:aaaa:bbbb:cccc:${(i + 1).toString(16)}` });
    }
    expect(h.calls.every((c) => c.subject === "2001:db8:77:5::/64")).toBe(true);
    expect(log).toHaveBeenCalledTimes(15);
    await tap({ "x-forwarded-for": "2001:db8:77:5:1:2:3:4" });
    expect(log).toHaveBeenCalledTimes(15);
    // The next /64 over is someone else.
    await tap({ "x-forwarded-for": "2001:db8:77:6::1" });
    expect(log).toHaveBeenCalledTimes(16);
  });

  it("doesn't count a request with no address, or loopback outside production", async () => {
    await tap({ "x-forwarded-for": "" });
    await tap({ "x-forwarded-for": "127.0.0.1" });
    await tap({ "x-forwarded-for": "::1" });
    expect(h.calls).toEqual([]);
    expect(log).toHaveBeenCalledTimes(3);
  });

  it("fails open: with the database down, the tap is logged as before", async () => {
    h.impl = () => Promise.reject(new Error("connect ECONNREFUSED 127.0.0.1:5432"));
    const res = await tap();
    expect(res.status).toBe(204);
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.parse(log.mock.calls[0][0])).toEqual({ event: "tel_click", ...TAP });
  });

  it("fails open: with the database hanging, the tap is logged without waiting for it", async () => {
    vi.useFakeTimers();
    try {
      h.impl = () => new Promise<LimitResult>(() => {});
      const pending = tap();
      await vi.advanceTimersByTimeAsync(1_500);
      expect((await pending).status).toBe(204);
      expect(log).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});
