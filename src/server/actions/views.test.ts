import { beforeEach, describe, expect, it, vi } from "vitest";

// Counting a listing view (Georgia MLS traffic statistics): people's views count; robots',
// and views past a burst from one address, don't. The database is stood in for.

const LISTING = "7a0e8f4e-4c8b-4a55-9a51-0d6f3f6b9a11";
const BROWSER =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const h = vi.hoisted(() => ({
  headers: {} as Record<string, string>,
  listing: [] as unknown[],
  within: true,
  recorded: [] as string[],
  burst: [] as (string | null)[],
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(h.headers) }));
vi.mock("@/db", () => {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "from", "where", "limit"]) q[m] = () => q;
  q.then = (resolve: (v: unknown) => unknown) => Promise.resolve(h.listing).then(resolve);
  return { db: q };
});
vi.mock("@/lib/burst-limit", () => ({
  withinBurst: async (_db: unknown, ip: string | null) => (h.burst.push(ip), h.within),
}));
vi.mock("@/lib/listings/views", () => ({
  recordListingView: async (_db: unknown, id: string) => void h.recorded.push(id),
}));

const { countListingView } = await import("./views");

beforeEach(() => {
  h.headers = { "user-agent": BROWSER, "x-forwarded-for": "203.0.113.9" };
  h.listing = [{ fromFeed: true, status: "active", removedAt: null }];
  h.within = true;
  h.recorded = [];
  h.burst = [];
});

describe("countListingView", () => {
  it("counts a person's view, against their address's burst", async () => {
    await countListingView(LISTING);
    expect(h.recorded).toEqual([LISTING]);
    expect(h.burst).toEqual(["203.0.113.9"]);
  });

  it("doesn't count headless or automated browsers, crawlers, or no user agent", async () => {
    for (const ua of [
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
      "Mozilla/5.0 Playwright/1.49.0",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "",
    ]) {
      h.headers = { "user-agent": ua, "x-forwarded-for": "203.0.113.9" };
      await countListingView(LISTING);
    }
    expect(h.recorded).toEqual([]);
    expect(h.burst).toEqual([]);
  });

  it("doesn't count past the burst from one address", async () => {
    h.within = false;
    await countListingView(LISTING);
    expect(h.recorded).toEqual([]);
  });

  it("doesn't count a listing that's gone, hidden, or not an id", async () => {
    h.listing = [];
    await countListingView(LISTING);
    h.listing = [{ fromFeed: true, status: "closed", removedAt: new Date() }];
    await countListingView(LISTING);
    await countListingView("not-a-uuid");
    expect(h.recorded).toEqual([]);
  });
});
