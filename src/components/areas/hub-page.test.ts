import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { areas } from "@/config/areas";
import { CORRIDOR_SLUGS, isCorridorSlug } from "@/config/corridor";
import { hubCopy } from "@/config/hub-copy";
import { type AreaStats, emptyStats } from "@/lib/areas/stats";
import { cardFixture } from "@/lib/listings/card-fixture";

// /areas/{place} with its data stubbed: the server-rendered HTML of the nine corridor hubs.

const h = vi.hoisted(() => ({
  stats: {} as object,
  homes: [] as unknown[],
  features: [] as { href: string; label: string }[],
  schools: [] as { href: string; label: string }[],
  sales: vi.fn(),
}));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/listings/cached", () => ({
  getCachedAreaGuide: async (slug: string) => {
    const area = areas.find((a) => a.slug === slug);
    return area ? { area, stats: h.stats } : null;
  },
}));
vi.mock("@/lib/areas/queries", () => ({
  getAreaAgents: async () => [],
  getAreaFeaturedListing: async () => h.homes[0] ?? null,
  getAreaListingCount: async () => h.homes.length,
  getAreaListings: async () => h.homes,
  getAreaRecentSales: h.sales,
}));
vi.mock("@/lib/facets/pages", () => ({
  getGuideLinks: async () => ({ features: h.features, schools: h.schools }),
}));
vi.mock("@/lib/mls/last-updated", () => ({
  gamlsLastSyncedAt: async () => new Date("2026-12-19T19:45:00Z"),
}));
vi.mock("@/components/listings/save-button", () => ({ SaveButton: () => null }));

const page = await import("@/app/(site)/areas/[slug]/page");
const props = (slug: string) => ({
  params: Promise.resolve({ slug }),
  searchParams: Promise.resolve({}),
});
const render = async (slug: string) => renderToStaticMarkup(await page.default(props(slug)));
const stats = (over: Partial<AreaStats> = {}): AreaStats => ({
  ...emptyStats(),
  forSale: 3,
  underContract: 4,
  medianListPrice: 425_000,
  minListPrice: 300_000,
  maxListPrice: 900_000,
  recentSales: 15,
  medianSoldPrice: 390_000,
  medianSaleToList: 0.98,
  ...over,
});
/** Wording about past home sales, anywhere on the page. (Buford's history has "goods sold".) */
const PAST_SALES =
  /(?<!goods )\bsold\b|closed sales|sales, last|recent[^<.]*\bsales\b|sales cover|under contract/i;
const h1Of = (html: string) => /<h1[^>]*>([^<]*)<\/h1>/.exec(html)![1];

beforeEach(() => {
  h.stats = stats();
  h.homes = [cardFixture(1), cardFixture(2), cardFixture(3)];
  h.features = [
    { href: "/areas/hall-county/no-hoa", label: "No HOA homes" },
    { href: "/areas/hall-county/1-acre-plus", label: "Homes on 1+ acre" },
    { href: "/areas/hall-county/10-acres-plus", label: "Homes on 10+ acres" },
  ];
  h.schools = [
    { href: "/schools/johnson-high-school", label: "Johnson High School attendance zone" },
  ];
  h.sales.mockReset().mockResolvedValue([]);
});

describe("a corridor hub", () => {
  it.each(CORRIDOR_SLUGS)("%s: stable title and description, its own canonical", async (slug) => {
    const meta = await page.generateMetadata(props(slug));
    const copy = hubCopy(slug);
    expect(meta.title).toEqual({ absolute: copy.title });
    expect(meta.description).toBe(copy.description);
    expect(`${copy.title} ${copy.description}`).not.toMatch(/\$|425/);
    expect(meta.alternates?.canonical).toBe(`/areas/${slug}`);
    expect(meta.robots).toBeUndefined();
  });

  it("has the live count in its H1: one home in the singular, 0 and 2 in the plural", async () => {
    for (const [forSale, h1] of [
      [0, "0 Homes for Sale in Gainesville, GA"],
      [1, "1 Home for Sale in Gainesville, GA"],
      [2, "2 Homes for Sale in Gainesville, GA"],
      [1288, "1,288 Homes for Sale in Gainesville, GA"],
    ] as const) {
      h.stats = stats({ forSale });
      const html = await render("gainesville");
      expect(h1Of(html)).toBe(h1);
      expect(html.match(/<h1/g)).toHaveLength(1);
    }
    h.stats = stats({ forSale: 1 });
    expect(h1Of(await render("lake-lanier"))).toBe("1 Home for Sale on Lake Lanier");
  });

  it("leads with the H1, the answer and the call button, then the kept guide text", async () => {
    const html = await render("gainesville");
    const order = [
      ">3 Homes for Sale in Gainesville, GA</h1>",
      "Adams Realty shows 3 active homes for sale in Gainesville, GA, updated Dec 19, 2026, and you can call ",
      'data-cta-position="hero"',
      "The Gainesville market today",
      "Around Gainesville",
      "Homes for sale in Gainesville</h2>",
      "Gainesville homes by feature",
      "Gainesville homes by high school",
      "Find out what your home is worth.",
      "Nearby along I-985 and I-85",
    ].map((text) => html.indexOf(text));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it.each(CORRIDOR_SLUGS)("%s: shows no past sales, and asks for none", async (slug) => {
    const html = await render(slug);
    expect(html).not.toMatch(PAST_SALES);
    expect(html).not.toContain("recently-sold");
    h.stats = stats({ forSale: 0, medianListPrice: null });
    h.homes = [];
    expect(await render(slug)).not.toMatch(PAST_SALES);
    expect(h.sales).not.toHaveBeenCalled();
  });

  it.each(CORRIDOR_SLUGS)(
    "%s: links its neighbors, no guide outside the corridor",
    async (slug) => {
      const html = await render(slug);
      const nearby = html.slice(html.indexOf("Nearby along I-985 and I-85"));
      for (const { href, label } of hubCopy(slug).nearby) {
        expect(nearby).toMatch(new RegExp(`href="${href}"[^>]*>${label}</a>`));
      }
      expect(html).not.toContain("More in ");
      expect(html).not.toContain("Nearby town guides");
      for (const [, linked] of html.matchAll(/href="\/areas\/([a-z-]+)"/g)) {
        expect(isCorridorSlug(linked), linked).toBe(true);
      }
    },
  );

  it.each(CORRIDOR_SLUGS)("%s: sends owners to its seller page and the office", async (slug) => {
    const html = await render(slug);
    const from = html.indexOf("Find out what your home is worth.");
    const worth = html.slice(from, html.indexOf("Shopping here?"));
    expect(worth).toContain('href="tel:+17062460053"');
    expect(worth).toContain(`href="/sell/${slug}"`);
    expect(html).not.toContain("/sell#valuation");
    expect(html).not.toContain("<form");
  });

  it("gives only the office number, always with its position, and one sticky bar", async () => {
    const html = await render("buford");
    expect(new Set(html.match(/tel:[^"]+/g))).toEqual(new Set(["tel:+17062460053"]));
    const positions = [...html.matchAll(/data-cta-position="([a-z_]+)"/g)].map((m) => m[1]);
    expect(html.match(/<a [^>]*href="tel:/g)).toHaveLength(positions.length);
    expect(positions.at(-1)).toBe("sticky_bar");
    expect(html.match(/data-call-bar/g)).toHaveLength(1);
  });

  it("keeps the listing firm on every card", async () => {
    const cards = (await render("dacula")).match(/<article[\s\S]*?<\/article>/g)!;
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) expect(card).toContain("Lakeside Realty Group");
  });

  it("has its notes: the lake's, Braselton's, and the school zones' under the schools", async () => {
    const LAKE = "This Lake Lanier list is built from listings the MLS marks on Lake Lanier";
    const BRASELTON = "Braselton listings here include homes the MLS places in Braselton or";
    const ZONES = "School attendance zones come from the high school field";
    for (const slug of CORRIDOR_SLUGS) {
      const html = await render(slug);
      expect(html.includes(LAKE), slug).toBe(slug === "lake-lanier");
      expect(html.includes(BRASELTON), slug).toBe(slug === "braselton");
      expect(html, slug).toContain(ZONES);
    }
    h.schools = [];
    expect(await render("buford")).not.toContain(ZONES);
  });

  it("names no Royston or Franklin County", async () => {
    for (const slug of CORRIDOR_SLUGS) {
      expect(await render(slug), slug).not.toMatch(/royston|franklin/i);
    }
  });
});

describe("Hall County's own sections", () => {
  it("link its cities, its acreage pages and its schools", async () => {
    const html = await render("hall-county");
    for (const text of [
      "Market snapshot figures on this page cover active listings for sale now",
      ">Hall County cities and towns</h2>",
      ">Hall County homes by high school attendance zone</h2>",
    ]) {
      expect(html).toContain(text);
    }
    const land = html.slice(html.indexOf(">Hall County homes with land</h2>"));
    const list = land.slice(0, land.indexOf("</ul>"));
    expect([...list.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual([
      "/areas/hall-county/1-acre-plus",
      "/areas/hall-county/10-acres-plus",
    ]);
  });

  it("are on no other hub", async () => {
    for (const slug of CORRIDOR_SLUGS.filter((s) => s !== "hall-county")) {
      const html = await render(slug);
      expect(html, slug).not.toContain("Hall County cities and towns");
      expect(html, slug).not.toContain("Hall County homes with land");
    }
  });
});

describe("a guide outside the corridor", () => {
  it("keeps its name as the H1, its sales and its guide links", async () => {
    const html = await render("jefferson");
    expect(h1Of(html)).toBe("Jefferson");
    expect(html).toContain("Recently sold");
    expect(html).toContain("Sales, last 6 months");
    expect(html).toContain("Nearby town guides");
    expect(html).toContain('href="/sell#valuation"');
    expect(html).not.toContain("data-call-bar");
    expect(h.sales).toHaveBeenCalledTimes(1);
  });
});
