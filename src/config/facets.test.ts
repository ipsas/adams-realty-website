import { describe, expect, it } from "vitest";
import { CORRIDOR_SLUGS } from "./corridor";
import approved from "./facet-copy.fixture.json";
import { facetAt, facets, featureFacet, featureFacets, schoolFacet, schoolFacets } from "./facets";

describe("the facet pages", () => {
  it("are exactly the 59 approved ones: 36 by feature and 23 schools", () => {
    expect(featureFacets).toHaveLength(36);
    expect(schoolFacets).toHaveLength(23);
    expect(facets.map((f) => f.path).sort()).toEqual(approved.map((a) => a.path).sort());
    expect(new Set(facets.map((f) => f.path)).size).toBe(59);
  });

  it("have each feature in its places: 5+ acres not in Sugar Hill, 10+ only in Hall County", () => {
    const places = (feature: string) =>
      featureFacets.filter((f) => f.feature === feature).map((f) => f.place);
    for (const feature of ["primary-on-main", "no-hoa", "1-acre-plus"]) {
      expect(places(feature), feature).toEqual([...CORRIDOR_SLUGS]);
    }
    expect(places("5-acres-plus")).toEqual(CORRIDOR_SLUGS.filter((s) => s !== "sugar-hill"));
    expect(places("10-acres-plus")).toEqual(["hall-county"]);
  });

  it("include all five Forsyth and Dawson county schools", () => {
    for (const slug of [
      "east-forsyth-high-school",
      "forsyth-central-high-school",
      "dawson-high-school",
      "north-forsyth-high-school",
      "south-forsyth-high-school",
    ]) {
      expect(schoolFacet(slug)?.path, slug).toBe(`/schools/${slug}`);
    }
  });

  it("merge the feed's Jackson and Jackson County into one school", () => {
    expect(schoolFacet("jackson-county-high-school")).toMatchObject({
      name: "Jackson County High School",
      feedNames: ["Jackson County", "Jackson"],
    });
    expect(schoolFacet("jackson-high-school")).toBeUndefined();
    // No feed value is on two pages, so no home is either.
    const names = schoolFacets.flatMap((s) => s.feedNames);
    expect(new Set(names).size).toBe(names.length);
    expect(names).not.toContain("Other");
    expect(names).not.toContain("");
  });

  it("never have a trailing slash, Royston or Franklin County", () => {
    for (const { path } of facets) {
      expect(path).toMatch(/^\/(areas\/[a-z-]+\/[a-z0-9-]+|schools\/[a-z-]+-high-school)$/);
      expect(path).not.toMatch(/royston|franklin/);
    }
  });
});

describe("looking a page up", () => {
  it("finds an approved combination", () => {
    expect(featureFacet("gainesville", "no-hoa")).toEqual({
      kind: "feature",
      path: "/areas/gainesville/no-hoa",
      place: "gainesville",
      feature: "no-hoa",
    });
    expect(facetAt("/schools/johnson-high-school")).toBe(schoolFacet("johnson-high-school"));
  });

  it("rejects everything else, so it is a 404", () => {
    for (const [place, feature] of [
      ["jefferson", "no-hoa"],
      ["royston", "no-hoa"],
      ["sugar-hill", "5-acres-plus"],
      ["gainesville", "10-acres-plus"],
      ["gainesville", "pool"],
      ["gainesville", ""],
      ["Gainesville", "no-hoa"],
      ["constructor", "toString"],
    ]) {
      expect(featureFacet(place, feature), `${place}/${feature}`).toBeUndefined();
    }
    for (const slug of [
      "franklin-county-high-school",
      "jefferson-high-school",
      "other",
      "Johnson",
    ]) {
      expect(schoolFacet(slug), slug).toBeUndefined();
    }
    // Each lookup only answers for its own kind of page.
    expect(facetAt("/areas/gainesville")).toBeUndefined();
    expect(facetAt("/areas/gainesville/no-hoa/")).toBeUndefined();
  });
});
