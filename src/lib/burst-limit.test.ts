import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Executor } from "@/db";
import type { LimitResult, LimitWindow } from "@/lib/rate-limit-db";

const h = vi.hoisted(() => ({
  calls: [] as { subject: string; windows: string[] }[],
  answer: null as null | (() => Promise<LimitResult>),
}));
vi.mock("@/lib/rate-limit-db", () => ({
  hitRateLimits: async (_db: unknown, subject: string, windows: LimitWindow[]) => {
    h.calls.push({ subject, windows: windows.map((w) => w.name) });
    return h.answer ? h.answer() : { ok: true, retryAfter: 0, exceeded: null };
  },
}));

const { withinBurst } = await import("./burst-limit");

const db = {} as Executor;
const WINDOWS: LimitWindow[] = [
  { name: "x:1m", limit: 2, ms: 60_000 },
  { name: "x:1d", limit: 9, ms: 86_400_000 },
];
const over: LimitResult = { ok: false, retryAfter: 30, exceeded: "x:1m" };

beforeEach(() => {
  h.calls = [];
  h.answer = null;
});

describe("withinBurst", () => {
  it("counts an IPv4 address as it is, and says whether it is over", async () => {
    expect(await withinBurst(db, "203.0.113.9", WINDOWS, { production: true })).toBe(true);
    expect(h.calls).toEqual([{ subject: "203.0.113.9", windows: ["x:1m", "x:1d"] }]);
    h.answer = async () => over;
    expect(await withinBurst(db, "203.0.113.9", WINDOWS, { production: true })).toBe(false);
  });

  it("counts an IPv6 client by its /64 (its /48 for a day), like the form limits", async () => {
    await withinBurst(db, "2001:db8:77:5:aaaa::1", WINDOWS, { production: true });
    expect(h.calls).toEqual([
      { subject: "2001:db8:77:5::/64", windows: ["x:1m"] },
      { subject: "2001:db8:77::/48", windows: ["x:1d"] },
    ]);
  });

  it("counts nothing without an address, or for loopback outside production", async () => {
    expect(await withinBurst(db, null, WINDOWS, { production: true })).toBe(true);
    expect(await withinBurst(db, "127.0.0.1", WINDOWS, { production: false })).toBe(true);
    expect(await withinBurst(db, "::1", WINDOWS, { production: false })).toBe(true);
    expect(h.calls).toEqual([]);
    await withinBurst(db, "127.0.0.1", WINDOWS, { production: true });
    expect(h.calls).toHaveLength(1);
  });

  it("fails open when the database fails", async () => {
    h.answer = () => Promise.reject(new Error("connect ECONNREFUSED"));
    expect(await withinBurst(db, "203.0.113.9", WINDOWS, { production: true })).toBe(true);
  });

  it("fails open when the database is slow, without waiting for it", async () => {
    h.answer = () => new Promise<LimitResult>(() => {});
    const started = Date.now();
    expect(
      await withinBurst(db, "203.0.113.9", WINDOWS, { production: true, waitMs: 30 }),
    ).toBe(true);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});
