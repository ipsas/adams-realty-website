import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { areas, townGuide } from "@/config/areas";
import { env } from "@/lib/env";
import { hitRateLimits } from "@/lib/rate-limit-db";
import { proxy } from "@/proxy";
import { parseGoneSlug } from "./gone-slug";
import { GONE_TOKEN_HEADER, goneToken } from "./gone-token";
import { isListingGone } from "./queries";

// The proxy's database work.
vi.mock("@/lib/rate-limit-db", () => ({
  hitRateLimits: vi.fn(async () => ({ ok: true, retryAfter: 0, exceeded: null })),
}));
vi.mock("./queries", () => ({ isListingGone: vi.fn(async () => true) }));

beforeEach(() => vi.clearAllMocks());

describe("parseGoneSlug", () => {
  // Real gone URLs: the town in each, and whether that town has a guide.
  it.each([
    ["4221-fern-river-trail-unit-1-norcross-ga-30093-1hyjuze", "norcross", false],
    ["4926-elberton-highway-hartwell-ga-30643-0h62kuh", "hartwell", true],
    ["751-leila-lane-lawrenceville-ga-30046-1yxul02", "lawrenceville", false],
    ["4807-clarkstone-drive-flowery-branch-ga-30542-1gtdydn", "flowery-branch", true],
    // A section of the Braselton guide, with no page of its own.
    ["161-high-point-drive-hoschton-ga-30548-0axicow", "hoschton", false],
    ["395-s-elm-street-commerce-ga-30529-0wiehjh", "commerce", true],
    ["853-scales-road-suwanee-ga-30024-02pv1sc", "suwanee", false],
    ["1504-magnolia-ct-canon-ga-30520-17c6dgn", "canon", true],
    ["2345-willow-oak-dr-lavonia-ga-30553-16i7kdq", "lavonia", true],
    ["1491-ben-park-way-grayson-ga-30017-16ya9l3", "grayson", false],
  ])("%s", (slug, town, hasGuide) => {
    expect(areas.some((a) => a.slug === town)).toBe(hasGuide);
    expect(parseGoneSlug(slug)).toEqual({ town: hasGuide ? town : null });
  });

  it("finds every town's guide, by its slug, and no lake's", () => {
    const found = areas.flatMap((a) => {
      const town = parseGoneSlug(`12-oak-st-${a.slug}-ga-30662-a1b2c3d`)?.town;
      return town === a.slug ? [a.slug] : [];
    });
    expect(found).toEqual(areas.filter((a) => townGuide(a.name)).map((a) => a.slug));
    expect(found).toContain("franklin-springs");
    expect(found).not.toContain("lake-hartwell");
  });

  it("reads a unit number as part of the street, and a hidden address as no street", () => {
    expect(parseGoneSlug("88-main-st-unit-4b-sugar-hill-ga-30518-0abc123")?.town).toBe(
      "sugar-hill",
    );
    expect(parseGoneSlug("royston-ga-30662-0abc123")?.town).toBe("royston");
  });

  it("goes by the town, not the street or the county's other towns", () => {
    expect(parseGoneSlug("69-mill-street-royston-ga-30662-0abc123")?.town).toBe("royston");
    // Franklin County, on roads named for Royston.
    expect(parseGoneSlug("510-royston-road-canon-ga-30520-0abc123")?.town).toBe("canon");
    expect(parseGoneSlug("510-old-royston-carnesville-ga-30521-0abc123")?.town).toBe("carnesville");
    // A street ending in a guide's town, in a town with no guide.
    expect(parseGoneSlug("77-old-royston-bowman-ga-30624-0abc123")).toEqual({ town: null });
    expect(parseGoneSlug("9-flowery-branch-athens-ga-30601-0abc123")).toEqual({ town: null });
    expect(parseGoneSlug("20-e-commerce-athens-ga-30601-0abc123")).toEqual({ town: null });
  });

  it("never gives a lake's name, or another state's town of the same name, a guide", () => {
    expect(parseGoneSlug("5-cove-rd-lake-lanier-ga-30506-0abc123")).toEqual({ town: null });
    expect(parseGoneSlug("100-main-st-commerce-tx-75428-0abc123")).toEqual({ town: null });
  });

  it("is null for anything not shaped like a listing's slug", () => {
    for (const slug of [
      "",
      "asdf",
      "1504-magnolia-ct-canon",
      "1504-magnolia-ct-canon-ga-30520",
      "ga-30520-17c6dgn",
      "-ga-30520-17c6dgn",
      "1504-magnolia-ct-canon-ga-3052-17c6dgn",
      "1504-magnolia-ct-canon-geo-30520-17c6dgn",
      "1504-magnolia-ct-canon-ga-30520-17c",
      "1504-magnolia-ct-canon-ga-30520-17c6dgn17c6",
      "1504-magnolia-ct-canon-ga-30520-17c6dgn/photos",
      "1504-MAGNOLIA-CT-CANON-GA-30520-17C6DGN",
    ]) {
      expect(parseGoneSlug(slug), slug).toBeNull();
    }
  });
});

describe("the proxy on a listing's URL", () => {
  const SLUG = "1504-magnolia-ct-canon-ga-30520-17c6dgn";
  const CHROME = { "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36" };
  const visit = (path: string, init: { method?: string; headers?: Record<string, string> } = {}) =>
    proxy(
      new NextRequest(`http://localhost${path}`, {
        ...init,
        headers: { ...CHROME, ...init.headers },
      }),
    );

  it("sends a gone listing to the 410 handler, with noindex", async () => {
    for (const method of ["GET", "HEAD"]) {
      const res = await visit(`/homes/${SLUG}?utm_source=x`, { method });
      // The handler sets the 410: on Vercel a rewrite's own 410 is a platform error page.
      expect(res.status).toBe(200);
      expect(res.headers.get("x-robots-tag")).toBe("noindex");
      expect(res.headers.get("x-middleware-rewrite")).toBe(`http://localhost/listing-gone/${SLUG}`);
    }
    expect(isListingGone).toHaveBeenCalledWith(SLUG);
  });

  it("leaves a listing that still has a page alone", async () => {
    vi.mocked(isListingGone).mockResolvedValueOnce(false);
    const res = await visit(`/homes/${SLUG}`);
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.headers.get("x-robots-tag")).toBeNull();
  });

  it("lets the request through when the database can't be reached", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(isListingGone).mockRejectedValueOnce(new Error("down"));
    expect((await visit(`/homes/${SLUG}`)).headers.get("x-middleware-next")).toBe("1");
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("checks nothing else: search, malformed slugs, deeper paths, encoded slugs, form posts", async () => {
    for (const [path, init] of [
      ["/homes", {}],
      ["/homes/asdf", {}],
      [`/homes/${SLUG.toUpperCase()}`, {}],
      [`/homes/${SLUG}/photos`, {}],
      [`/homes/${SLUG.replace("-", "%2D")}`, {}],
      [`/homes/${SLUG}`, { method: "POST" }],
    ] as const) {
      expect((await visit(path, init)).headers.get("x-middleware-next"), path).toBe("1");
    }
    expect(isListingGone).not.toHaveBeenCalled();
  });

  it("keeps the rate limit and the scraper block first", async () => {
    vi.mocked(hitRateLimits).mockResolvedValueOnce({ ok: false, retryAfter: 60, exceeded: null });
    const busy = await visit(`/homes/${SLUG}`, { headers: { "x-forwarded-for": "203.0.113.9" } });
    expect(busy.status).toBe(429);
    const scraper = await visit(`/homes/${SLUG}`, { headers: { "user-agent": "curl/8.0" } });
    expect(scraper.status).toBe(403);
    expect(isListingGone).not.toHaveBeenCalled();
  });

  const tokenFor = (slug: string) => ({
    [GONE_TOKEN_HEADER]: goneToken(slug, env.BETTER_AUTH_SECRET),
  });
  const TOKEN = tokenFor(SLUG);
  const ENCODED = SLUG.replace("-", "%2D");

  it("signs the rewrite with the slug's token, whatever token the visitor sent", async () => {
    const res = await visit(`/homes/${SLUG}`, { headers: { [GONE_TOKEN_HEADER]: "0".repeat(64) } });
    expect(res.headers.get("x-middleware-override-headers")).toContain(GONE_TOKEN_HEADER);
    expect(res.headers.get(`x-middleware-request-${GONE_TOKEN_HEADER}`)).toBe(
      TOKEN[GONE_TOKEN_HEADER],
    );
    expect(res.headers.get("x-middleware-request-user-agent")).toBe(CHROME["user-agent"]);
  });

  it("lets only that rewrite through to the 410 handler when the proxy runs on it again", async () => {
    const ok = await visit(`/listing-gone/${SLUG}`, { headers: TOKEN });
    expect(ok.headers.get("x-middleware-next")).toBe("1");

    for (const [path, headers] of [
      [`/listing-gone/${SLUG}`, {}],
      [`/listing-gone/${SLUG}`, { [GONE_TOKEN_HEADER]: "0".repeat(64) }],
      [`/listing-gone/${SLUG}`, { [GONE_TOKEN_HEADER]: goneToken(SLUG, "another-secret") }],
      ["/listing-gone/royston-ga-30662-0abc123", TOKEN],
      [`/listing-gone/${SLUG}/x`, TOKEN],
      [`/listing-gone/${SLUG}/x`, tokenFor(`${SLUG}/x`)],
      [`/listing-gone/${ENCODED}`, tokenFor(ENCODED)],
      ["/listing-gone", TOKEN],
      ["/listing-gone/x?_rsc=1", {}],
      [`/listing-gonex/${SLUG}`, TOKEN],
    ] as const) {
      const res = await visit(path, { headers });
      expect(res.status, path).toBe(404);
      expect(res.headers.get("x-middleware-next"), path).toBeNull();
    }
    expect(isListingGone).not.toHaveBeenCalled();
  });

  it("serves the gone page only to the handler's fetch, with the slug's token", async () => {
    const ok = await visit(`/listing-gone-view/${SLUG}`, { headers: TOKEN });
    expect(ok.headers.get("x-middleware-next")).toBe("1");

    for (const [path, headers] of [
      [`/listing-gone-view/${SLUG}`, {}],
      [`/listing-gone-view/${SLUG}`, { [GONE_TOKEN_HEADER]: "" }],
      [`/listing-gone-view/${SLUG}`, { [GONE_TOKEN_HEADER]: "0".repeat(64) }],
      [`/listing-gone-view/${SLUG}`, { [GONE_TOKEN_HEADER]: goneToken(SLUG, "another-secret") }],
      [`/listing-gone-view/royston-ga-30662-0abc123`, TOKEN],
      [`/listing-gone-view/${SLUG}/x`, TOKEN],
      ["/listing-gone-view", TOKEN],
      ["/listing-gone-view/", TOKEN],
      [`/listing-gone-viewx/${SLUG}`, TOKEN],
    ] as const) {
      const res = await visit(path, { headers });
      expect(res.status, path).toBe(404);
      expect(res.headers.get("x-middleware-next"), path).toBeNull();
    }
    expect(isListingGone).not.toHaveBeenCalled();
  });
});
