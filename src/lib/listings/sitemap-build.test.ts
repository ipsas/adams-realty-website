import { afterEach, describe, expect, it, vi } from "vitest";
import type { AreaSummary } from "@/lib/areas/stats";

// `next build` loads robots.ts and every sitemap module and calls
// generateSitemaps. None of that may need a database: make any import of the
// database client (or the pg driver) throw, then load them all.
vi.mock("@/db", () => {
  throw new Error("the database client was imported");
});
vi.mock("pg", () => {
  throw new Error("the pg driver was imported");
});
// The cached queries need the database: /areas/sitemap.xml gets its summaries from here.
const { getCachedAreaSummaries } = vi.hoisted(() => ({
  getCachedAreaSummaries: vi.fn<() => Promise<AreaSummary[]>>(),
}));
vi.mock("@/lib/listings/cached", () => ({ getCachedAreaSummaries }));

/** What notFound() throws: Next's route wrapper turns it into an HTTP 404. */
const NOT_FOUND = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };

// (This test lives outside src/app so Next never mistakes it for a route file.)
const { areas: areaConfig } = await import("@/config/areas");
const { emptyStats } = await import("@/lib/areas/stats");
const robots = (await import("@/app/robots")).default;
const homes = await import("@/app/homes/sitemap");
const root = await import("@/app/sitemap");
const areas = await import("@/app/(site)/areas/sitemap");

describe("sitemaps and robots load without a database", () => {
  it("generateSitemaps returns a fixed set of listing chunks", async () => {
    expect(await homes.generateSitemaps()).toEqual(Array.from({ length: 12 }, (_, id) => ({ id })));
  });

  it("robots.txt still loads without a database, listing no listing chunk (never all of them)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { sitemap } = await robots();
    const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
    expect(sitemap).toEqual([`${base}/sitemap.xml`, `${base}/areas/sitemap.xml`]);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("every sitemap renders per request, never at build", () => {
    for (const m of [homes, root, areas]) expect(m.dynamic).toBe("force-dynamic");
  });

  it("a chunk id outside the fixed set is a 404, not a query", async () => {
    await expect(homes.default({ id: Promise.resolve("12") })).rejects.toMatchObject(NOT_FOUND);
    await expect(homes.default({ id: Promise.resolve("x") })).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("/areas/sitemap.xml dates each guide by the later of its copy and its listings", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    getCachedAreaSummaries.mockReset();
  });
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const DAY = 24 * 60 * 60 * 1000;
  /** AREAS_HUB_UPDATED in the areas sitemap: the hub's lastmod is never earlier. */
  const HUB_MARKUP_UPDATED = "2026-12-03";

  it("takes the later of copy and listing dates, and the latest guide for /areas", async () => {
    vi.stubEnv("DEMO_DATA_MODE", "off");
    const [fresh, stale] = areaConfig;
    const latestCopy = Math.max(
      Date.parse(HUB_MARKUP_UPDATED),
      ...areaConfig.map((a) => Date.parse(a.updated)),
    );
    // Listings changed after every copy date in one area, and before its copy date in another.
    const freshDate = new Date(latestCopy + DAY);
    const staleDate = new Date(Date.parse(stale.updated) - 365 * DAY);
    getCachedAreaSummaries.mockResolvedValue(
      areaConfig.map((area) => ({
        area,
        stats: {
          ...emptyStats(),
          lastUpdated: area === fresh ? freshDate : area === stale ? staleDate : null,
        },
      })),
    );
    const entries = await areas.default();
    const byPath = new Map(entries.map((e) => [new URL(e.url).pathname, e]));
    expect(entries).toHaveLength(areaConfig.length + 1);
    expect(byPath.get("/areas")).toEqual({
      url: `${base}/areas`,
      lastModified: freshDate,
      changeFrequency: "daily",
      priority: 0.7,
    });
    for (const a of areaConfig) {
      expect(byPath.get(`/areas/${a.slug}`), a.slug).toEqual({
        url: `${base}/areas/${a.slug}`,
        lastModified: a === fresh ? freshDate : a.updated,
        changeFrequency: "daily",
        priority: 0.7,
      });
    }
  });

  it("dates /areas no earlier than its markup change, leaving each guide's own date", async () => {
    vi.stubEnv("DEMO_DATA_MODE", "off");
    // Every guide dated before the hub's markup change (fixed, so later copy bumps can't break this).
    const older = "2026-11-01";
    getCachedAreaSummaries.mockResolvedValue(
      areaConfig.map((area) => ({
        area: { ...area, updated: older },
        stats: { ...emptyStats(), lastUpdated: null },
      })),
    );
    const entries = await areas.default();
    const byPath = new Map(entries.map((e) => [new URL(e.url).pathname, e]));
    expect(byPath.get("/areas")?.lastModified).toBe(HUB_MARKUP_UPDATED);
    for (const a of areaConfig) {
      expect(byPath.get(`/areas/${a.slug}`)?.lastModified, a.slug).toBe(older);
    }
  });
});

describe("/sitemap.xml dates /sell by its markup change, and no other firm page", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("gives /sell its lastmod and leaves the other firm pages undated", async () => {
    // Demo mode returns just the firm pages, without the database.
    vi.stubEnv("DEMO_DATA_MODE", "on");
    const entries = await root.default();
    const byPath = new Map(entries.map((e) => [new URL(e.url).pathname, e]));
    expect(byPath.get("/sell")?.lastModified).toBe("2026-12-03");
    for (const [path, e] of byPath) {
      if (path !== "/sell") expect(e.lastModified, path).toBeUndefined();
    }
  });
});

describe("LISTINGS_INDEXING=none offers crawlers no listings (src/lib/listings/indexing.ts)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("every listing chunk is a 404, without touching the database", async () => {
    vi.stubEnv("DEMO_DATA_MODE", "off");
    vi.stubEnv("LISTINGS_INDEXING", "none");
    await expect(homes.default({ id: Promise.resolve("0") })).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("demo-data mode keeps crawlers off the sample data (src/lib/demo-mode.ts)", () => {
  afterEach(() => vi.unstubAllEnvs());
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

  it("robots.txt disallows listings, search, guides, places and agents, and lists only the main sitemap", async () => {
    vi.stubEnv("SEED_DEMO_DATA", "1");
    const r = await robots();
    const rules = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    expect(rules.disallow).toEqual(
      expect.arrayContaining(["/homes", "/areas", "/places", "/agents", "/dashboard", "/api/"]),
    );
    expect(r.sitemap).toEqual([`${base}/sitemap.xml`]);
    // Launch day: switched off, everything is listed again (no listing chunks here:
    // "none" mode skips the count, which would need the database).
    vi.stubEnv("DEMO_DATA_MODE", "off");
    vi.stubEnv("LISTINGS_INDEXING", "none");
    const live = await robots();
    const liveRules = Array.isArray(live.rules) ? live.rules[0] : live.rules;
    expect(liveRules.disallow).not.toContain("/homes");
    expect(live.sitemap).toEqual([`${base}/sitemap.xml`, `${base}/areas/sitemap.xml`]);
  });

  it("the sitemaps leave the sample pages out, without touching the database", async () => {
    vi.stubEnv("DEMO_DATA_MODE", "on");
    // Each of these would query (and so throw here) if demo mode didn't stop it first.
    await expect(homes.default({ id: Promise.resolve("0") })).rejects.toMatchObject(NOT_FOUND);
    await expect(areas.default()).resolves.toEqual([]);
    expect(getCachedAreaSummaries).not.toHaveBeenCalled();
    const paths = (await root.default()).map((e) => new URL(e.url).pathname);
    expect(paths).toContain("/");
    expect(paths).toContain("/contact");
    for (const p of paths) {
      expect(p, p).not.toMatch(/^\/(homes|areas|places|agents)(\/|$)/);
    }
  });
});
