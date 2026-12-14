import { describe, expect, it } from "vitest";
import { areaRegions, areas, findArea, type Area } from "@/config/areas";
import { NEARBY_GUIDES_HEADING, nearbyAreas, withExtraNearby } from "./nearby";

function area(slug: string, lat: number, lng: number): Area {
  return {
    slug,
    name: slug,
    city: slug,
    counties: ["Franklin"],
    region: "franklin",
    description: "",
    highlights: [],
    center: { lat, lng },
    updated: "2026-11-02",
  };
}

// On one meridian, so "a", "tie-y" and "tie-z" are exactly the same distance away.
const home = area("home", 0, 0);
const fixtures = [
  home,
  area("f", 0.6, 0),
  area("b", 0.1, 0),
  area("e", 0.5, 0),
  area("d", 0.3, 0),
  area("a", 0.2, 0),
  area("c", 0.4, 0),
  area("tie-z", -0.2, 0),
  area("tie-y", 0.2, 0),
];

const slugs = (list: Area[]) => list.map((a) => a.slug);

describe("nearbyAreas", () => {
  it("returns at most five, nearest first, ties by slug", () => {
    expect(slugs(nearbyAreas(home, fixtures))).toEqual(["b", "a", "tie-y", "tie-z", "d"]);
  });

  it("excludes the guide itself and the excluded slugs", () => {
    const got = slugs(nearbyAreas(home, fixtures, ["b", "tie-y"]));
    expect(got).toEqual(["a", "tie-z", "d", "c", "e"]);
    expect(got).not.toContain("home");
  });

  it("honors a smaller limit and returns nothing when everything is excluded", () => {
    expect(slugs(nearbyAreas(home, fixtures, [], 2))).toEqual(["b", "a"]);
    expect(nearbyAreas(home, [home], [])).toEqual([]);
  });

  it("links Toccoa to at least four distinct guides with its region's", () => {
    const toccoa = findArea("toccoa")!;
    const related = areas.filter((a) => a.region === toccoa.region && a.slug !== "toccoa");
    const nearby = nearbyAreas(toccoa, areas, slugs(related));
    expect(nearby.length).toBeGreaterThanOrEqual(3);
    expect(new Set([...slugs(related), ...slugs(nearby)]).size).toBeGreaterThanOrEqual(4);
  });

  it("links Royston to Hart County guides", () => {
    const royston = findArea("royston")!;
    const related = areas.filter((a) => a.region === royston.region && a.slug !== "royston");
    const nearby = slugs(nearbyAreas(royston, areas, slugs(related)));
    expect(nearby.some((s) => s === "hartwell" || s === "lake-hartwell")).toBe(true);
  });

  it("uses the approved heading", () => {
    expect(NEARBY_GUIDES_HEADING).toBe("Nearby town guides");
  });
});

/** The "More in <region>" slugs /areas/[slug] excludes from its nearby guides. */
function relatedSlugs(guide: Area): string[] {
  const siblings = areas.filter((a) => a.region === guide.region && a.slug !== guide.slug);
  const related = siblings.length
    ? siblings
    : areaRegions.flatMap((r) =>
        areas.filter((a) => a.region === r.id && a.slug !== guide.slug).slice(0, 3),
      );
  return slugs(related);
}

/** The nearby guides /areas/[slug] shows. */
const pageNearby = (guide: Area) =>
  withExtraNearby(guide, nearbyAreas(guide, areas, relatedSlugs(guide)), areas);

describe("withExtraNearby", () => {
  it("adds Buford and Sugar Hill after Braselton's five nearest guides", () => {
    const braselton = findArea("braselton")!;
    const nearest = nearbyAreas(braselton, areas, relatedSlugs(braselton));
    expect(slugs(nearest)).toEqual([
      "flowery-branch",
      "oakwood",
      "dacula",
      "gainesville",
      "lake-lanier",
    ]);
    // Buford and Sugar Hill are the next two by distance, so they were not already linked.
    expect(slugs(nearbyAreas(braselton, areas, relatedSlugs(braselton), 7).slice(5))).toEqual([
      "buford",
      "sugar-hill",
    ]);
    const got = pageNearby(braselton);
    expect(slugs(got)).toEqual([...slugs(nearest), "buford", "sugar-hill"]);
    expect(got.slice(5).map((a) => a.name)).toEqual(["Buford", "Sugar Hill"]);
  });

  it("leaves every other guide's nearby list unchanged", () => {
    const others = areas.filter((a) => a.slug !== "braselton");
    expect(others.length).toBe(areas.length - 1);
    for (const guide of others) {
      expect(slugs(pageNearby(guide)), guide.slug).toEqual(
        slugs(nearbyAreas(guide, areas, relatedSlugs(guide))),
      );
    }
  });

  it("does not repeat a guide already in the list, or the guide itself", () => {
    const extra = { home: ["a", "home", "f", "a"] };
    const nearby = nearbyAreas(home, fixtures, [], 2); // b, a
    expect(slugs(withExtraNearby(home, nearby, fixtures, extra))).toEqual(["b", "a", "f"]);
  });

  it("skips an unknown slug and keeps the listed order", () => {
    const extra = { home: ["f", "no-such-guide", "c"] };
    const nearby = nearbyAreas(home, fixtures, [], 2); // b, a
    expect(slugs(withExtraNearby(home, nearby, fixtures, extra))).toEqual(["b", "a", "f", "c"]);
  });

  it("returns a copy, unchanged, for a guide without extras", () => {
    const nearby = nearbyAreas(home, fixtures, [], 2);
    const got = withExtraNearby(home, nearby, fixtures, { other: ["f"] });
    expect(got).toEqual(nearby);
    expect(got).not.toBe(nearby);
  });
});
