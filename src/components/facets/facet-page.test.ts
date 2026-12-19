import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { facetAt, facets } from "@/config/facets";
import type { ListingCardData } from "@/lib/listings/card";

// The two facet routes with their data stubbed: who may index what, and the server-rendered HTML.

const h = vi.hoisted(() => ({
  count: 0,
  homes: [] as unknown[],
  updated: new Date("2026-12-19T19:45:00Z") as Date | null,
  /** Stored state by path; null: the table is missing. */
  states: null as Map<string, unknown> | null,
  links: { features: [], guides: [], schools: [] } as Record<string, unknown[]>,
}));
vi.mock("@/db", () => ({ db: {} }));
// React's `cache` only dedupes inside a server render.
vi.mock("@/lib/facets/queries", () => ({
  getFacetHomes: async () => ({ count: h.count, homes: h.homes }),
}));
vi.mock("@/lib/facets/state", async () => {
  const { nextIndexState } = await import("@/lib/facets/hysteresis");
  return {
    isFacetIndexable: async (path: string, count: number) =>
      nextIndexState((h.states?.get(path) as never) ?? null, count, new Date()).indexable,
  };
});
vi.mock("@/lib/facets/pages", () => ({ getFacetLinks: async () => h.links }));
vi.mock("@/lib/mls/last-updated", () => ({ gamlsLastSyncedAt: async () => h.updated }));
vi.mock("@/components/listings/save-button", () => ({ SaveButton: () => null }));

const feature = await import("@/app/(site)/areas/[slug]/[feature]/page");
const school = await import("@/app/(site)/schools/[slug]/page");

type Query = Record<string, string | string[] | undefined>;
/** The route's module and props for a path, as Next would call it. */
function route(path: string, query: Query = {}) {
  const [, section, slug, name] = path.split("/");
  const searchParams = Promise.resolve(query);
  return section === "schools"
    ? {
        metadata: () =>
          school.generateMetadata({ params: Promise.resolve({ slug }), searchParams }),
        page: () => school.default({ params: Promise.resolve({ slug }), searchParams }),
      }
    : {
        metadata: () =>
          feature.generateMetadata({
            params: Promise.resolve({ slug, feature: name }),
            searchParams,
          }),
        page: () =>
          feature.default({ params: Promise.resolve({ slug, feature: name }), searchParams }),
      };
}
const home = (i: number, over: Partial<ListingCardData> = {}) =>
  ({
    id: `id-${i}`,
    slug: `${i}-oak-st-gainesville-ga`,
    status: "active",
    transactionType: "sale",
    propertyType: "single_family",
    listPrice: 400_000 + i,
    originalListPrice: null,
    closePrice: null,
    closeDate: null,
    listDate: "2026-12-01",
    bedrooms: 3,
    bathrooms: 2,
    livingAreaSqft: 2000,
    lotSizeSqft: 50_000,
    addressLine1: `${i} Oak St`,
    unitNumber: null,
    city: "Gainesville",
    state: "GA",
    postalCode: "30501",
    neighborhood: null,
    hideAddress: false,
    latitude: null,
    longitude: null,
    primaryPhotoUrl: null,
    photoCount: 0,
    isCompanyListing: false,
    isFeatured: false,
    listOfficeName: "Lakeside Realty Group",
    listOfficeMlsId: "LAKE01",
    officeLookupName: null,
    attributionPhone: null,
    attributionEmail: null,
    listAgentId: null,
    listAgentMlsId: null,
    taxAnnualAmount: null,
    hoaFee: null,
    hoaFrequency: null,
    hasVirtualTour: false,
    removedAt: null,
    fromFeed: true,
    idxHidden: false,
    nextOpenHouse: null,
    photos: [],
    ...over,
  }) as ListingCardData;

/** FacetPage is an async server component: resolve it, then render what it returns. */
async function render(path: string): Promise<string> {
  const element = (await route(path).page()) as {
    type: (props: unknown) => Promise<React.ReactNode>;
    props: unknown;
  };
  return renderToStaticMarkup(await element.type(element.props));
}

const NOINDEX = { index: false, follow: true };
const NOT_FOUND = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };
const GAINESVILLE = "/areas/gainesville/no-hoa";
const JOHNSON = "/schools/johnson-high-school";

beforeEach(() => {
  h.count = 3;
  h.homes = [home(1), home(2), home(3)];
  h.states = null;
  h.updated = new Date("2026-12-19T19:45:00Z");
  h.links = { features: [], guides: [], schools: [] };
});

describe("canonical and robots", () => {
  it("every clean URL is its own canonical, indexable with three homes", async () => {
    for (const { path } of facets) {
      const meta = await route(path).metadata();
      expect(meta.robots, path).toBeUndefined();
      expect(meta.alternates?.canonical, path).toBe(path);
      expect(meta.openGraph?.url, path).toBe(path);
      expect(meta.title, path).toMatchObject({ absolute: expect.stringMatching(/Adams Realty$/) });
    }
  });

  it.each([GAINESVILLE, JOHNSON])(
    "%s with any query string: canonical to the clean URL, noindex, follow",
    async (path) => {
      for (const query of [
        { sort: "price" },
        { page: "2" },
        { utm_source: "x" },
        { beds: ["2", "3"] },
        { empty: "" },
      ]) {
        const meta = await route(path, query).metadata();
        expect(meta.robots, JSON.stringify(query)).toEqual(NOINDEX);
        expect(meta.alternates?.canonical).toBe(path);
      }
    },
  );

  it.each([GAINESVILLE, JOHNSON])(
    "%s below three homes: noindex, follow, and still its own canonical",
    async (path) => {
      for (const count of [0, 1, 2]) {
        h.count = count;
        const meta = await route(path).metadata();
        expect(meta.robots, String(count)).toEqual(NOINDEX);
        expect(meta.alternates?.canonical).toBe(path);
      }
    },
  );

  it("below three homes for under 14 days: still indexable, unless it has a query string", async () => {
    h.count = 1;
    const since = (days: number) => new Date(Date.now() - days * 86_400_000);
    h.states = new Map([[GAINESVILLE, { indexable: true, belowSince: since(13), lastCount: 1 }]]);
    expect((await route(GAINESVILLE).metadata()).robots).toBeUndefined();
    expect((await route(GAINESVILLE, { page: "2" }).metadata()).robots).toEqual(NOINDEX);
    h.states = new Map([[GAINESVILLE, { indexable: true, belowSince: since(14), lastCount: 1 }]]);
    expect((await route(GAINESVILLE).metadata()).robots).toEqual(NOINDEX);
  });

  it("a page that isn't on the allowlist is a 404", async () => {
    for (const path of [
      "/areas/jefferson/no-hoa",
      "/areas/royston/no-hoa",
      "/areas/sugar-hill/5-acres-plus",
      "/areas/buford/10-acres-plus",
      "/areas/buford/waterfront",
      "/schools/franklin-county-high-school",
      "/schools/jackson-high-school",
      "/schools/other",
    ]) {
      await expect(route(path).page(), path).rejects.toMatchObject(NOT_FOUND);
      expect((await route(path).metadata()).alternates, path).toBeUndefined();
    }
  });
});

describe("the HTML, with no script run", () => {
  it("leads with the H1, the answer, its notes and the call button, then the cards", async () => {
    h.count = 1288;
    const html = await render(GAINESVILLE);
    const order = [
      ">1,288 No HOA Homes for Sale in Gainesville, GA</h1>",
      "Adams Realty shows 1,288 active homes for sale in Gainesville, GA listed as having no HOA, updated Dec 19, 2026, and you can call ",
      "HOA information comes from the listing as entered in Georgia MLS.",
      'class="lucide lucide-phone"',
      "showing 3 of 1,288",
      'href="/homes/1-oak-st-gainesville-ga"',
      'href="/homes/2-oak-st-gainesville-ga"',
      'href="/homes/3-oak-st-gainesville-ga"',
      "About homes listed as having no HOA</h2>",
    ].map((text) => html.indexOf(text));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it("names the listing firm on every card, and gives only the office number", async () => {
    const html = await render(JOHNSON);
    expect(html.match(/Lakeside Realty Group/g)?.length).toBeGreaterThanOrEqual(3);
    expect(html).toContain('href="tel:+17062460053"');
    expect(new Set(html.match(/tel:[^"]+/g))).toEqual(new Set(["tel:+17062460053"]));
    expect(html).not.toContain("572-3287");
    expect(html).not.toMatch(/royston|franklin/i);
  });

  it("says one home in the singular, and none without a card", async () => {
    h.count = 1;
    h.homes = [home(1)];
    expect(await render(GAINESVILLE)).toContain(">1 No HOA Home for Sale in Gainesville, GA</h1>");
    h.count = 0;
    h.homes = [];
    const html = await render(JOHNSON);
    expect(html).toContain(">0 Homes for Sale Zoned for Johnson High School</h1>");
    expect(html).toContain("Nothing for sale here right now.");
  });

  it("links the map search with the same filter", async () => {
    const mapOf = async (path: string) =>
      (await render(path)).match(/href="(\/homes\?[^"]+)"/)?.[1].replaceAll("&amp;", "&");
    expect(await mapOf(GAINESVILLE)).toBe("/homes?q=Gainesville&hoa=no");
    expect(await mapOf("/areas/lake-lanier/5-acres-plus")).toBe("/homes?q=Lake+Lanier&minAcres=5");
    const school = new URLSearchParams((await mapOf(JOHNSON))!.split("?")[1]);
    expect(Object.fromEntries(school)).toEqual({ counties: "Hall", high: "Johnson" });
  });

  it("shows the links it is given, and no empty list", async () => {
    expect(await render(JOHNSON)).not.toContain("More high schools");
    h.links = {
      features: [],
      guides: [{ href: "/areas/gainesville", label: "Gainesville" }],
      schools: [{ href: "/schools/east-hall-high-school", label: "East Hall zone" }],
    };
    const html = await render(JOHNSON);
    expect(html).toMatch(/<a [^>]*href="\/areas\/gainesville"[^>]*>Gainesville<\/a>/);
    expect(html).toContain('href="/schools/east-hall-high-school"');
  });

  it("describes exactly the cards it shows in JSON-LD", async () => {
    h.count = 40;
    const html = await render(GAINESVILLE);
    const json = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)![1];
    const [page, crumbs] = JSON.parse(json)["@graph"];
    const cards = [...new Set(html.match(/href="\/homes\/[^"?]+"/g))].map((m) => m.slice(6, -1));
    expect(page["@type"]).toBe("CollectionPage");
    expect(page.mainEntity.numberOfItems).toBe(3);
    expect(
      page.mainEntity.itemListElement.map((i: { url: string }) => new URL(i.url).pathname),
    ).toEqual(cards);
    expect(crumbs["@type"]).toBe("BreadcrumbList");
    expect(facetAt(new URL(page.url).pathname)).toBeDefined();
  });
});
