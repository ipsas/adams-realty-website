import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CORRIDOR_SLUGS, corridorAreas } from "@/config/corridor";
import { facetAt, facets } from "@/config/facets";
import { guides } from "@/config/guides";
import { emptyStats } from "@/lib/areas/stats";

// /llms.txt and /llms-full.txt, through their routes, with the live data stubbed.

const h = vi.hoisted(() => ({ facets: vi.fn(), summaries: vi.fn(), synced: vi.fn() }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/facets/pages", () => ({ getIndexedFacets: h.facets }));
vi.mock("@/lib/listings/cached", () => ({ getCachedCorridorSummaries: h.summaries }));
vi.mock("@/lib/mls/last-updated", () => ({ gamlsLastSyncedAt: h.synced }));

const short = await import("@/app/llms.txt/route");
const full = await import("@/app/llms-full.txt/route");
const { sitemapFile } = await import("./sitemaps");

const FILES = [
  ["/llms.txt", short],
  ["/llms-full.txt", full],
] as const;
const summaries = (counts: Record<string, number> = {}) =>
  corridorAreas.map((area) => {
    const forSale = counts[area.slug] ?? 12;
    return { area, stats: { ...emptyStats(), forSale, medianListPrice: forSale ? 425_000 : null } };
  });
const indexed = (path: string) => ({ facet: facetAt(path)!, lastModified: null, places: [] });
/** Every page the file links, as paths. */
const pathsIn = (text: string) =>
  new Set([...text.matchAll(/https:\/\/adamsrealtyga\.com(\/[a-z0-9/.-]+)/g)].map((m) => m[1]));

beforeEach(() => {
  vi.stubEnv("DEMO_DATA_MODE", "off");
  vi.stubEnv("PREVIEW_PASSWORD", "");
  h.facets.mockReset().mockResolvedValue(facets.map((f) => indexed(f.path)));
  h.summaries.mockReset().mockResolvedValue(summaries());
  h.synced.mockReset().mockResolvedValue(new Date("2026-12-19T19:45:00Z"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe.each(FILES)("%s", (_, route) => {
  const read = async () => {
    const res = await route.GET();
    return { res, text: await res.text() };
  };

  it("is cached plain text, rendered per request", async () => {
    const { res } = await read();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=900");
    expect(route.dynamic).toBe("force-dynamic");
  });

  it("names the firm, the office's number and the service area", async () => {
    const { text } = await read();
    expect(text).toMatch(/^# Adams Realty\n/);
    expect(text).toContain("(706) 246-0053");
    expect(text).toContain("Hall County and northern Gwinnett County");
    expect(text).toContain("I-985 and I-85");
    for (const { name } of corridorAreas) expect(text).toContain(name);
    expect(text).not.toContain("572-3287");
  });

  it("links every hub, facet, school, seller page and guide, as in the sitemaps", async () => {
    const paths = pathsIn((await read()).text);
    for (const name of ["areas", "facets", "schools", "sell", "guides"] as const) {
      const { entries } = await sitemapFile(name);
      expect(entries.length, name).toBeGreaterThan(5);
      for (const e of entries) expect(paths, e.url).toContain(new URL(e.url).pathname);
    }
    for (const p of paths) expect(p).not.toMatch(/\/$/);
  });

  it("never says Royston or Franklin", async () => {
    expect((await read()).text).not.toMatch(/royston|franklin/i);
  });

  it("leaves out facet pages and seller pages that may not be indexed now", async () => {
    h.facets.mockResolvedValue([indexed("/areas/buford/no-hoa")]);
    h.summaries.mockResolvedValue(summaries({ oakwood: 0 }));
    const paths = pathsIn((await read()).text);
    expect(paths).toContain("/areas/buford/no-hoa");
    expect(paths).not.toContain("/areas/gainesville/no-hoa");
    expect([...paths].filter((p) => p.startsWith("/schools/"))).toEqual([]);
    expect(paths).toContain("/sell/buford");
    expect(paths).not.toContain("/sell/oakwood");
    expect(paths).toContain("/areas/oakwood");
  });

  it("without the database: the hubs, guides and /sell, uncached, not an error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const query of Object.values(h)) query.mockRejectedValue(new Error("no database"));
    const { res, text } = await read();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const paths = pathsIn(text);
    for (const s of CORRIDOR_SLUGS) expect(paths).toContain(`/areas/${s}`);
    for (const g of guides) expect(paths).toContain(`/guides/${g.slug}`);
    expect(paths).toContain("/sell");
    expect([...paths].filter((p) => /^\/(sell|schools)\//.test(p))).toEqual([]);
    expect(text).not.toMatch(/royston|franklin|\b(undefined|null|NaN)\b/i);
  });

  it("on demo data: no page that shows sample listings, and no query", async () => {
    vi.stubEnv("DEMO_DATA_MODE", "on");
    const { text } = await read();
    const paths = [...pathsIn(text)];
    expect(paths.filter((p) => /^\/(homes|areas|agents|schools|sell\/)/.test(p))).toEqual([]);
    expect(paths).toEqual(expect.arrayContaining(["/sell", "/guides"]));
    for (const query of Object.values(h)) expect(query).not.toHaveBeenCalled();
  });

  it("is never cached behind the preview gate", async () => {
    vi.stubEnv("PREVIEW_PASSWORD", "a-long-enough-password");
    expect((await read()).res.headers.get("cache-control")).toBe("private, no-store");
  });
});

it("/llms-full.txt has the direct answers, with the live count", async () => {
  const text = await (await full.GET()).text();
  expect(text).toContain(
    "Adams Realty shows 12 active homes for sale in Gainesville, GA, updated Dec 19, 2026, and you can call (706) 246-0053",
  );
  expect(text).toContain("with a median list price of $425,000");
  for (const g of guides) expect(text).toContain(g.answer);
  expect(text.length).toBeGreaterThan((await (await short.GET()).text()).length);
});
