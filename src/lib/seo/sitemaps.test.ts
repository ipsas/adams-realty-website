import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CORRIDOR_SLUGS, corridorAreas } from "@/config/corridor";
import { COPY_UPDATED } from "@/config/facet-copy";
import { facetAt, featureFacets, schoolFacets } from "@/config/facets";
import { emptyStats, type AreaSummary } from "@/lib/areas/stats";

// Spies, not a factory: sitemapIndex() imports sitemap-query twice at once, and Vitest gives
// one of two such imports the real module when its mock is a factory. No query runs: every
// function used is given a result below.
vi.mock("@/lib/listings/cached", { spy: true });
vi.mock("@/lib/listings/sitemap-query", { spy: true });
vi.mock("@/lib/facets/pages", { spy: true });
const q = {
  summaries: vi.mocked((await import("@/lib/listings/cached")).getCachedCorridorSummaries),
  agents: vi.mocked((await import("@/lib/listings/sitemap-query")).getSitemapAgents),
  chunks: vi.mocked((await import("@/lib/listings/sitemap-query")).getListingSitemapChunks),
  facets: vi.mocked((await import("@/lib/facets/pages")).getIndexedFacets),
};
const { AREAS_HUB_UPDATED, isSitemapClass, sitemapFile, sitemapIndex } = await import("./sitemaps");
const { GET } = await import("@/app/sitemaps/[file]/route");

const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const DAY = 24 * 60 * 60 * 1000;
const path = (url: string) => new URL(url).pathname;
const pathsOf = async (name: Parameters<typeof sitemapFile>[0]) =>
  (await sitemapFile(name)).entries.map((e) => path(e.url));
const indexed = (path: string, lastModified: Date | null = null) => ({
  facet: facetAt(path)!,
  lastModified,
  places: [],
});
const summary = (area: AreaSummary["area"], lastUpdated: Date | null = null): AreaSummary => ({
  area,
  stats: { ...emptyStats(), lastUpdated },
});

beforeEach(() => {
  vi.stubEnv("DEMO_DATA_MODE", "off");
  vi.stubEnv("LISTINGS_INDEXING", "area");
  vi.stubEnv("PREVIEW_PASSWORD", "");
  q.summaries.mockResolvedValue(corridorAreas.map((area) => summary(area)));
  q.agents.mockResolvedValue([{ slug: "jane-doe", updatedAt: new Date("2026-11-20T00:00:00Z") }]);
  q.chunks.mockResolvedValue([
    { id: 0, lastModified: new Date("2026-12-18T09:00:00Z") },
    { id: 1, lastModified: null },
  ]);
  q.facets.mockResolvedValue(
    [...featureFacets, ...schoolFacets].map((facet) => indexed(facet.path)),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("/sitemap.xml", () => {
  it("lists a file per class of page, then the listing chunks that hold listings", async () => {
    const { entries, complete } = await sitemapIndex();
    expect(complete).toBe(true);
    expect(entries.map((e) => e.url)).toEqual([
      `${base}/sitemaps/pages.xml`,
      `${base}/sitemaps/areas.xml`,
      `${base}/sitemaps/facets.xml`,
      `${base}/sitemaps/schools.xml`,
      `${base}/sitemaps/sell.xml`,
      `${base}/sitemaps/guides.xml`,
      `${base}/homes/sitemap/0.xml`,
      `${base}/homes/sitemap/1.xml`,
    ]);
  });

  it("dates each file by its newest entry, and leaves out a date it doesn't have", async () => {
    const { entries } = await sitemapIndex();
    const byPath = new Map(entries.map((e) => [path(e.url), e.lastModified]));
    expect(byPath.get("/sitemaps/pages.xml")).toEqual(new Date("2026-11-20T00:00:00Z"));
    expect(byPath.get("/sitemaps/sell.xml")).toBe("2026-12-03");
    expect(byPath.get("/sitemaps/facets.xml")).toBe(COPY_UPDATED);
    expect(byPath.get("/homes/sitemap/0.xml")).toEqual(new Date("2026-12-18T09:00:00Z"));
    for (const p of ["/sitemaps/guides.xml", "/homes/sitemap/1.xml"]) {
      expect(byPath.get(p), p).toBeUndefined();
    }
  });

  it("lists no listing chunk, and asks for none, when no listing is indexed", async () => {
    vi.stubEnv("LISTINGS_INDEXING", "none");
    const { entries, complete } = await sitemapIndex();
    expect(entries.some((e) => e.url.includes("/homes/"))).toBe(false);
    expect(complete).toBe(true);
    expect(q.chunks).not.toHaveBeenCalled();
  });

  it("is incomplete, not an error, when the listings can't be counted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    q.chunks.mockRejectedValue(new Error("no database"));
    const { entries, complete } = await sitemapIndex();
    expect(entries).toHaveLength(6);
    expect(complete).toBe(false);
  });
});

describe("the class files", () => {
  it("pages: the firm's pages, /homes and the agents; not /places, a guide or /sell", async () => {
    expect(await pathsOf("pages")).toEqual([
      "/",
      "/about",
      "/contact",
      "/fair-housing",
      "/accessibility",
      "/listing-corrections",
      "/privacy",
      "/terms",
      "/homes",
      "/agents",
      "/agents/jane-doe",
    ]);
  });

  it("areas: /areas and the nine corridor hubs, nothing else", async () => {
    expect(await pathsOf("areas")).toEqual([
      "/areas",
      ...CORRIDOR_SLUGS.map((slug) => `/areas/${slug}`),
    ]);
  });

  it("sell: /sell, dated by its markup change", async () => {
    expect((await sitemapFile("sell")).entries).toEqual([
      {
        url: `${base}/sell`,
        lastModified: "2026-12-03",
        changeFrequency: "monthly",
        priority: 0.6,
      },
    ]);
  });

  it("facets and schools: the 36 and 23 pages when all may be indexed", async () => {
    expect(await pathsOf("facets")).toEqual(featureFacets.map((f) => f.path));
    expect(await pathsOf("schools")).toEqual(schoolFacets.map((f) => f.path));
  });

  it("facets and schools: only the pages that may be indexed now", async () => {
    q.facets.mockResolvedValue([
      indexed("/areas/buford/no-hoa"),
      indexed("/schools/dawson-high-school"),
    ]);
    expect(await pathsOf("facets")).toEqual(["/areas/buford/no-hoa"]);
    expect(await pathsOf("schools")).toEqual(["/schools/dawson-high-school"]);
  });

  it("facets and schools: dated by the later of the copy and the feed's own last change", async () => {
    const newer = new Date(Date.parse(COPY_UPDATED) + DAY);
    q.facets.mockResolvedValue([
      indexed("/areas/buford/no-hoa", newer),
      indexed("/areas/dacula/no-hoa", new Date(Date.parse(COPY_UPDATED) - DAY)),
      indexed("/areas/oakwood/no-hoa"),
    ]);
    const { entries } = await sitemapFile("facets");
    expect(entries.map((e) => e.lastModified)).toEqual([newer, COPY_UPDATED, COPY_UPDATED]);
  });

  it("facets and schools: empty and incomplete, not an error, without the database", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    q.facets.mockRejectedValue(new Error("no database"));
    for (const name of ["facets", "schools"] as const) {
      expect(await sitemapFile(name), name).toEqual({ entries: [], complete: false });
    }
  });

  it("facets and schools: empty on demo data, without asking the database", async () => {
    vi.stubEnv("DEMO_DATA_MODE", "on");
    for (const name of ["facets", "schools"] as const) {
      expect(await sitemapFile(name), name).toEqual({ entries: [], complete: true });
    }
    expect(q.facets).not.toHaveBeenCalled();
  });

  it("guides: empty until those pages exist", async () => {
    expect(await sitemapFile("guides")).toEqual({ entries: [], complete: true });
  });

  it("never have a trailing slash, Royston, Franklin County or another noindex page", async () => {
    for (const name of ["pages", "areas", "facets", "schools", "sell"] as const) {
      for (const { url } of (await sitemapFile(name)).entries) {
        expect(url).not.toMatch(/\/$/);
        expect(url).not.toMatch(/royston|franklin|canon|lavonia|carnesville|hartwell|places/);
      }
    }
  });
});

describe("areas.xml dates each guide by the later of its copy and its listings", () => {
  it("takes the later of copy and listing dates, and the latest guide for /areas", async () => {
    const [fresh, stale] = corridorAreas;
    const latestCopy = Math.max(
      Date.parse(AREAS_HUB_UPDATED),
      ...corridorAreas.map((a) => Date.parse(a.updated)),
    );
    // Listings changed after every copy date in one area, and before its copy date in another.
    const freshDate = new Date(latestCopy + DAY);
    const listingDates: Record<string, Date> = {
      [fresh.slug]: freshDate,
      [stale.slug]: new Date(Date.parse(stale.updated) - 365 * DAY),
    };
    q.summaries.mockResolvedValue(
      corridorAreas.map((area) => summary(area, listingDates[area.slug] ?? null)),
    );
    const { entries } = await sitemapFile("areas");
    const byPath = new Map(entries.map((e) => [path(e.url), e]));
    expect(byPath.get("/areas")).toEqual({
      url: `${base}/areas`,
      lastModified: freshDate,
      changeFrequency: "daily",
      priority: 0.7,
    });
    for (const a of corridorAreas) {
      expect(byPath.get(`/areas/${a.slug}`)?.lastModified, a.slug).toEqual(
        a === fresh ? freshDate : a.updated,
      );
    }
  });

  it("dates /areas no earlier than its own last change, leaving each guide's own date", async () => {
    const older = "2026-11-01";
    q.summaries.mockResolvedValue(corridorAreas.map((a) => summary({ ...a, updated: older })));
    const { entries } = await sitemapFile("areas");
    expect(entries[0].lastModified).toBe(AREAS_HUB_UPDATED);
    for (const e of entries.slice(1)) expect(e.lastModified, e.url).toBe(older);
  });
});

describe("GET /sitemaps/<file>", () => {
  const get = (file: string) =>
    GET(new Request(`${base}/sitemaps/${file}`), { params: Promise.resolve({ file }) });

  it("serves each class as cached XML", async () => {
    const res = await get("guides.xml");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/xml; charset=utf-8");
    expect(res.headers.get("cache-control")).toContain("s-maxage=900");
    expect(await res.text()).toContain("<urlset");
  });

  it("is never cached behind the preview gate", async () => {
    vi.stubEnv("PREVIEW_PASSWORD", "a-long-enough-password");
    expect((await get("sell.xml")).headers.get("cache-control")).toBe("private, no-store");
  });

  it("is a 404 for any other name", async () => {
    for (const name of ["places.xml", "pages", "pages.txt", "constructor.xml", "Pages.xml"]) {
      expect((await get(name)).status, name).toBe(404);
    }
    expect(isSitemapClass("toString")).toBe(false);
  });
});
