import { describe, expect, it, vi } from "vitest";
import { CORRIDOR_SLUGS } from "@/config/corridor";
import { facetCopy } from "@/config/facet-copy";
import { facets } from "@/config/facets";
import { getCachedFacetTotals } from "@/lib/listings/cached";
import type { FacetTotal } from "./queries";
import { readIndexStates } from "./state";

vi.mock("@/lib/listings/cached", () => ({ getCachedFacetTotals: vi.fn() }));
vi.mock("./state", () => ({ readIndexStates: vi.fn() }));
const totals = vi.mocked(getCachedFacetTotals);
const states = vi.mocked(readIndexStates);
const {
  getFacetLinks,
  getGuideLinks,
  getIndexedFacets,
  getIndexedPaths,
  getLandingPages,
  landingPages,
} = await import("./pages");

const NOW = new Date("2026-12-19T12:00:00Z");
const total = (path: string, count: number, places: Record<string, number> = {}): FacetTotal => ({
  path,
  count,
  lastModified: NOW,
  places: Object.entries(places).map(([place, n]) => ({
    place: place as (typeof CORRIDOR_SLUGS)[number],
    count: n,
  })),
});
const hrefs = (links: { href: string }[]) => links.map((l) => l.href);
const facet = (path: string) => facets.find((f) => f.path === path)!;

describe("getIndexedFacets", () => {
  it("goes by the live count with no stored state", async () => {
    totals.mockResolvedValue([
      total("/areas/gainesville/no-hoa", 3),
      total("/areas/buford/no-hoa", 2),
    ]);
    states.mockResolvedValue(null);
    expect((await getIndexedFacets(NOW)).map((i) => i.facet.path)).toEqual([
      "/areas/gainesville/no-hoa",
    ]);
  });

  it("keeps a page in its 14 days, even with no homes at all, and drops it after", async () => {
    totals.mockResolvedValue([]);
    const since = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
    states.mockResolvedValue(
      new Map([
        ["/areas/oakwood/5-acres-plus", { indexable: true, belowSince: since(13), lastCount: 2 }],
        ["/areas/dacula/5-acres-plus", { indexable: true, belowSince: since(14), lastCount: 2 }],
      ]),
    );
    expect(await getIndexedFacets(NOW)).toEqual([
      { facet: facet("/areas/oakwood/5-acres-plus"), lastModified: null, places: [] },
    ]);
  });
});

describe("links", () => {
  const setUp = () => {
    states.mockResolvedValue(new Map());
    totals.mockResolvedValue([
      total("/areas/hall-county/no-hoa", 9),
      total("/areas/hall-county/1-acre-plus", 9),
      total("/areas/hall-county/5-acres-plus", 2),
      total("/areas/hall-county/10-acres-plus", 4),
      total("/areas/oakwood/no-hoa", 3),
      total("/schools/johnson-high-school", 8, { "hall-county": 8, gainesville: 5, oakwood: 2 }),
      total("/schools/east-hall-high-school", 5, { "hall-county": 5 }),
      total("/schools/dacula-high-school", 5, { dacula: 5 }),
      total("/schools/buford-high-school", 8, { buford: 7, "hall-county": 1 }),
      total("/schools/north-hall-high-school", 2, { "hall-county": 2 }),
    ]);
  };

  it("Hall County links its indexed features, and every school with a home there, most homes first", async () => {
    setUp();
    const hall = await getGuideLinks("hall-county");
    expect(hall.features).toEqual([
      { href: "/areas/hall-county/no-hoa", label: "No HOA homes" },
      { href: "/areas/hall-county/1-acre-plus", label: "Homes on 1+ acre" },
      { href: "/areas/hall-county/10-acres-plus", label: "Homes on 10+ acres" },
    ]);
    expect(hall.schools).toEqual([
      { href: "/schools/johnson-high-school", label: "Johnson High School attendance zone" },
      { href: "/schools/east-hall-high-school", label: "East Hall High School attendance zone" },
      { href: "/schools/buford-high-school", label: "Buford High School attendance zone" },
    ]);
  });

  it("another guide links only the schools with three homes there", async () => {
    setUp();
    expect((await getGuideLinks("oakwood")).schools).toEqual([]);
    expect(hrefs((await getGuideLinks("gainesville")).schools)).toEqual([
      "/schools/johnson-high-school",
    ]);
  });

  it("a feature page links its place's other features, not itself", async () => {
    setUp();
    const links = await getFacetLinks(facet("/areas/hall-county/1-acre-plus"));
    expect(hrefs(links.features)).toEqual([
      "/areas/hall-county/no-hoa",
      "/areas/hall-county/10-acres-plus",
    ]);
    expect([links.guides, links.schools]).toEqual([[], []]);
  });

  it("a school page links its guides and the other schools there", async () => {
    setUp();
    const links = await getFacetLinks(facet("/schools/johnson-high-school"));
    expect(links).toEqual({
      features: [],
      guides: [
        { href: "/areas/gainesville", label: "Gainesville" },
        { href: "/areas/hall-county", label: "Hall County" },
      ],
      schools: [
        { href: "/schools/east-hall-high-school", label: "East Hall High School attendance zone" },
      ],
    });
  });

  it("a school in its 14 days below three homes keeps its links, where it still has homes", async () => {
    totals.mockResolvedValue([
      total("/schools/south-forsyth-high-school", 2, { "lake-lanier": 2, buford: 0 }),
      total("/schools/east-forsyth-high-school", 5, { "lake-lanier": 5 }),
    ]);
    const path = "/schools/south-forsyth-high-school";
    states.mockResolvedValue(
      new Map([[path, { indexable: true, belowSince: new Date(), lastCount: 2 }]]),
    );
    expect(hrefs((await getGuideLinks("lake-lanier")).schools)).toContain(path);
    expect((await getGuideLinks("buford")).schools).toEqual([]);
    const links = await getFacetLinks(facet(path));
    expect(hrefs(links.guides)).toEqual(["/areas/lake-lanier"]);
    expect(hrefs(links.schools)).toEqual(["/schools/east-forsyth-high-school"]);
    expect(hrefs((await getFacetLinks(facet(hrefs(links.schools)[0]))).schools)).toEqual([path]);
  });

  it("are left out, not an error, when the counts can't be loaded", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    totals.mockRejectedValue(new Error("no database"));
    expect(await getGuideLinks("buford")).toEqual({ features: [], schools: [] });
    expect(error).toHaveBeenCalledTimes(1);
    expect(await getIndexedPaths()).toEqual(new Set());
  });
});

describe("the landing pages in /homes's schema", () => {
  const guides = CORRIDOR_SLUGS.map((slug) => `/areas/${slug}`);

  it("are the nine guides, then the facet pages by their names, never a listing", () => {
    const pages = landingPages(facets.map((f) => ({ facet: f })));
    expect(pages.map((p) => p.path)).toEqual([...guides, ...facets.map((f) => f.path)]);
    expect(pages).toHaveLength(68);
    expect(pages.slice(9).map((p) => p.name)).toEqual(facets.map((f) => facetCopy(f).name));
    for (const { path, name } of pages) {
      expect(path).toMatch(/^\/(areas|schools)\/[a-z0-9-]+(\/[a-z0-9-]+)?$/);
      expect(name).not.toBe("");
      expect(`${path} ${name}`).not.toMatch(/royston|franklin/i);
    }
  });

  it("leave out a facet page search engines may not index now", async () => {
    states.mockResolvedValue(null);
    totals.mockResolvedValue([
      total("/areas/gainesville/no-hoa", 3),
      total("/areas/buford/no-hoa", 2),
      total("/schools/buford-high-school", 8),
    ]);
    expect((await getLandingPages()).map((p) => p.path)).toEqual([
      ...guides,
      "/areas/gainesville/no-hoa",
      "/schools/buford-high-school",
    ]);
  });

  it("are the guides alone when the counts can't be loaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    totals.mockRejectedValue(new Error("no database"));
    expect((await getLandingPages()).map((p) => p.path)).toEqual(guides);
  });
});
