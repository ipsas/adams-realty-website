import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CORRIDOR_SLUGS, corridorAreas } from "@/config/corridor";
import { SELL_CTA, SELL_STEPS, sellCopy } from "@/config/sell-copy";
import { emptyStats } from "@/lib/areas/stats";
import { cardFixture } from "@/lib/listings/card-fixture";

// /sell/{place} with its data stubbed: who may index it, and the server-rendered HTML.

const h = vi.hoisted(() => ({
  forSale: 0,
  median: null as number | null,
  homes: [] as unknown[],
  updated: null as Date | null,
}));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/listings/cached", () => ({
  getCachedCorridorSummaries: async () =>
    corridorAreas.map((area) => ({
      area,
      stats: {
        ...emptyStats(),
        forSale: h.forSale,
        medianListPrice: h.median,
        recentSales: 15,
        medianSoldPrice: 390_000,
      },
    })),
}));
vi.mock("@/lib/areas/queries", () => ({ getAreaListings: async () => h.homes }));
vi.mock("@/lib/mls/last-updated", () => ({ gamlsLastSyncedAt: async () => h.updated }));
vi.mock("@/components/listings/save-button", () => ({ SaveButton: () => null }));

const page = await import("@/app/(site)/sell/[slug]/page");
const props = (slug: string) => ({
  params: Promise.resolve({ slug }),
  searchParams: Promise.resolve({}),
});
const render = async (slug: string) => renderToStaticMarkup(await page.default(props(slug)));
const graphOf = (html: string) => {
  const scripts = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)];
  expect(scripts).toHaveLength(1);
  return JSON.parse(scripts[0][1])["@graph"];
};
const NOINDEX = { index: false, follow: true };

beforeEach(() => {
  h.forSale = 1288;
  h.median = 425_000;
  h.homes = [cardFixture(1), cardFixture(2)];
  h.updated = new Date("2026-12-19T19:45:00Z");
});

describe("/sell/{place}", () => {
  it.each(CORRIDOR_SLUGS)("%s: its title, canonical and H1, indexable with homes", async (slug) => {
    const meta = await page.generateMetadata(props(slug));
    const copy = sellCopy(slug);
    expect(meta.title).toEqual({ absolute: copy.title });
    expect(meta.description).toBe(copy.description);
    expect(meta.alternates?.canonical).toBe(`/sell/${slug}`);
    expect(meta.openGraph?.url).toBe(`/sell/${slug}`);
    expect(meta.robots).toBeUndefined();
    const html = await render(slug);
    expect(html).toContain(`>${copy.h1}</h1>`);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).not.toMatch(/royston|franklin/i);
  });

  it("is a 404 for any other slug", async () => {
    for (const slug of ["royston", "jefferson", "Gainesville", "valuation", "constructor"]) {
      await expect(page.default(props(slug)), slug).rejects.toMatchObject({
        digest: "NEXT_HTTP_ERROR_FALLBACK;404",
      });
      expect((await page.generateMetadata(props(slug))).alternates, slug).toBeUndefined();
    }
  });

  it("goes in the approved order", async () => {
    const html = await render("gainesville");
    const order = [
      ">Sell Your Home in Gainesville, GA</h1>",
      "there are 1,288 active homes for sale there with a median list price of $425,000, updated Dec 19, 2026, and you can call ",
      'data-cta-position="hero"',
      "Active homes for sale</dt>",
      "Median list price</dt>",
      ">Newest listings in Gainesville, GA</h2>",
      'href="/homes/1-oak-st-gainesville-ga"',
      ">What is my home worth in Gainesville, GA?</h2>",
      `>${SELL_STEPS.heading}</h2>`,
      "Every sale is different",
      "Still shopping? See",
      "Selling in a nearby area?",
      "data-call-bar",
    ].map((text) => html.indexOf(text));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it.each(["lake-lanier", "braselton"] as const)(
    "%s: its note is below the call button",
    async (slug) => {
      const html = await render(slug);
      const [note] = sellCopy(slug).notes;
      const order = [
        'data-cta-position="hero"',
        note.text.slice(0, 40),
        "Active homes for sale</dt>",
      ].map((text) => html.indexOf(text));
      expect(order).not.toContain(-1);
      expect(order).toEqual([...order].sort((a, b) => a - b));
    },
  );

  it("has one call to action, the office's number, above and below, and no form", async () => {
    const html = await render("lake-lanier");
    expect(html.split(SELL_CTA)).toHaveLength(3);
    expect(html).not.toContain("<form");
    expect(html).not.toContain("mailto:");
    expect(new Set(html.match(/tel:[^"]+/g))).toEqual(new Set(["tel:+17062460053"]));
    const positions = [...html.matchAll(/data-cta-position="([a-z_]+)"/g)].map((m) => m[1]);
    expect(html.match(/<a [^>]*href="tel:/g)).toHaveLength(positions.length);
    expect(positions.filter((p) => p === "hero")).toHaveLength(1);
    expect(positions.at(-1)).toBe("sticky_bar");
  });

  it("names the listing firm on every card, and shows no sold homes", async () => {
    const html = await render("buford");
    const cards = html.match(/<article[\s\S]*?<\/article>/g)!;
    expect(cards).toHaveLength(2);
    for (const card of cards) expect(card).toContain("Lakeside Realty Group");
    expect(html).not.toMatch(/recently sold|closed sales|sales, last|390,000/i);
  });

  it("links its hub and its neighbors' seller pages", async () => {
    const copy = sellCopy("oakwood");
    const html = await render("oakwood");
    for (const { href, label } of [copy.hub, ...copy.nearby]) {
      expect(html).toMatch(new RegExp(`href="${href}"[^>]*>${label}</a>`));
    }
  });

  it("describes the page in JSON-LD, with the breadcrumbs it shows and no live figure", async () => {
    const html = await render("gainesville");
    const [webPage, crumbs, service] = graphOf(html);
    expect(webPage["@type"]).toBe("WebPage");
    expect(webPage.provider.telephone).toBe("+1-706-246-0053");
    expect(crumbs["@type"]).toBe("BreadcrumbList");
    const nav = /<nav aria-label="Breadcrumb"[\s\S]*?<\/nav>/.exec(html)![0];
    const visible = [...nav.matchAll(/>([^<>]+)</g)].map((m) => m[1].trim()).filter(Boolean);
    expect(crumbs.itemListElement.map((c: { name: string }) => c.name)).toEqual(visible);
    expect(new URL(crumbs.itemListElement[2].item).pathname).toBe("/sell/gainesville");
    expect(html.replace(/<script[\s\S]*?<\/script>/g, "")).toContain(service.description);
    expect(JSON.stringify([webPage, crumbs, service])).not.toMatch(/425|1,?288|address/i);
  });
});

describe("with nothing for sale", () => {
  beforeEach(() => {
    h.forSale = 0;
    h.median = null;
    h.homes = [];
  });

  it.each(CORRIDOR_SLUGS)("%s: noindex, follow, and no median list price", async (slug) => {
    const { robots, alternates } = await page.generateMetadata(props(slug));
    expect(robots).toEqual(NOINDEX);
    expect(alternates?.canonical).toBe(`/sell/${slug}`);
    const html = await render(slug);
    expect(html).toContain("there are 0 active homes for sale there, updated Dec 19, 2026");
    expect(html).not.toMatch(/median list price|\bNaN\b|\$/i);
    expect(html).not.toContain("Newest listings");
    expect(html).toContain(SELL_CTA);
  });

  it("holds for a count with no median, or a median with no count", async () => {
    for (const [forSale, median] of [
      [2, null],
      [0, 300_000],
      [2, 0],
    ] as const) {
      h.forSale = forSale;
      h.median = median;
      expect((await page.generateMetadata(props("dacula"))).robots).toEqual(NOINDEX);
      expect(await render("dacula")).not.toMatch(/median list price/i);
    }
  });

  it("says nothing of a refresh that never happened", async () => {
    h.updated = null;
    const html = await render("dacula");
    expect(html).not.toContain("Updated</dt>");
    expect(html).not.toMatch(/updated ,|Invalid Date/);
  });
});
