import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `next build` loads robots.ts and every sitemap module and calls
// generateSitemaps. None of that may need a database: make any import of the
// database client (or the pg driver) throw, then load them all. The same setup
// shows what the sitemaps answer when the database can't be reached.
vi.mock("@/db", () => {
  throw new Error("the database client was imported");
});
vi.mock("pg", () => {
  throw new Error("the pg driver was imported");
});

/** What notFound() throws: Next's route wrapper turns it into an HTTP 404. */
const NOT_FOUND = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };

// (This test lives outside src/app so Next never mistakes it for a route file.)
const robots = await import("@/app/robots");
const homes = await import("@/app/homes/sitemap");
const index = await import("@/app/sitemap.xml/route");
const files = await import("@/app/sitemaps/[file]/route");
const areas = await import("@/app/(site)/areas/sitemap");
const { CORRIDOR_SLUGS } = await import("@/config/corridor");

const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const file = (name: string) =>
  files.GET(new Request(`${base}/sitemaps/${name}`), { params: Promise.resolve({ file: name }) });
const chunk = (id: string) => homes.default({ id: Promise.resolve(id) });
const paths = (xml: string) =>
  [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => new URL(m[1]).pathname);

const error = vi.spyOn(console, "error").mockImplementation(() => {});
beforeEach(() => {
  error.mockClear();
  vi.stubEnv("DEMO_DATA_MODE", "off");
  vi.stubEnv("PREVIEW_PASSWORD", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("sitemaps and robots load without a database", () => {
  it("generateSitemaps returns a fixed set of listing chunks", async () => {
    expect(await homes.generateSitemaps()).toEqual(Array.from({ length: 12 }, (_, id) => ({ id })));
  });

  it("every one renders per request, never at build", () => {
    for (const m of [robots, homes, index, files, areas]) expect(m.dynamic).toBe("force-dynamic");
  });

  it("a chunk id outside the fixed set is a 404, not a query", async () => {
    await expect(chunk("12")).rejects.toMatchObject(NOT_FOUND);
    await expect(chunk("x")).rejects.toMatchObject(NOT_FOUND);
    expect(error).not.toHaveBeenCalled();
  });
});

describe("with the database unreachable", () => {
  it("/sitemap.xml lists every class file and no listing chunk, uncached", async () => {
    const res = await index.GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(paths(await res.text())).toEqual([
      "/sitemaps/pages.xml",
      "/sitemaps/areas.xml",
      "/sitemaps/facets.xml",
      "/sitemaps/schools.xml",
      "/sitemaps/sell.xml",
      "/sitemaps/guides.xml",
    ]);
    expect(error).toHaveBeenCalled();
  });

  it("/sitemaps/areas.xml still has the nine hubs, dated by their copy", async () => {
    const res = await file("areas.xml");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const xml = await res.text();
    expect(paths(xml)).toEqual(["/areas", ...CORRIDOR_SLUGS.map((s) => `/areas/${s}`)]);
    expect(xml.match(/<lastmod>/g)).toHaveLength(10);
  });

  it("/sitemaps/sell.xml still has /sell, uncached", async () => {
    const res = await file("sell.xml");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(paths(await res.text())).toEqual(["/sell"]);
    expect(error).toHaveBeenCalled();
  });

  it("/sitemaps/guides.xml has every guide, cached: it needs no database", async () => {
    const res = await file("guides.xml");
    expect(res.headers.get("cache-control")).toContain("s-maxage=900");
    expect(paths(await res.text())).toHaveLength(7);
    expect(error).not.toHaveBeenCalled();
  });

  it.each(["facets.xml", "schools.xml"])("/sitemaps/%s is empty, uncached", async (name) => {
    const res = await file(name);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(paths(await res.text())).toEqual([]);
    expect(error).toHaveBeenCalled();
  });

  it("/sitemaps/pages.xml still has the firm's pages", async () => {
    const res = await file("pages.xml");
    expect(res.status).toBe(200);
    expect(paths(await res.text())).toEqual(expect.arrayContaining(["/", "/homes", "/agents"]));
  });

  it("a listing chunk is a 404", async () => {
    await expect(chunk("0")).rejects.toMatchObject(NOT_FOUND);
    expect(error).toHaveBeenCalled();
  });
});

describe("LISTINGS_INDEXING=none offers crawlers no listings (src/lib/listings/indexing.ts)", () => {
  it("every listing chunk is a 404, without touching the database", async () => {
    vi.stubEnv("LISTINGS_INDEXING", "none");
    await expect(chunk("0")).rejects.toMatchObject(NOT_FOUND);
    expect(error).not.toHaveBeenCalled();
  });
});

describe("demo-data mode keeps crawlers off the sample data (src/lib/demo-mode.ts)", () => {
  it("the sitemaps hold only the firm's own pages, without touching the database", async () => {
    vi.stubEnv("DEMO_DATA_MODE", "on");
    await expect(chunk("0")).rejects.toMatchObject(NOT_FOUND);
    expect(await areas.default()).toEqual([]);
    for (const name of ["areas.xml", "facets.xml", "schools.xml"]) {
      expect(paths(await (await file(name)).text()), name).toEqual([]);
    }
    expect(paths(await (await index.GET()).text())).toEqual([
      "/sitemaps/pages.xml",
      "/sitemaps/sell.xml",
      "/sitemaps/guides.xml",
    ]);
    expect(paths(await (await file("sell.xml")).text())).toEqual(["/sell"]);
    const firm = paths(await (await file("pages.xml")).text());
    expect(firm).toEqual(expect.arrayContaining(["/", "/about", "/contact"]));
    for (const p of firm) expect(p, p).not.toMatch(/^\/(homes|areas|places|agents)(\/|$)/);
    // Any query would have thrown here, and been logged.
    expect(error).not.toHaveBeenCalled();
  });
});
