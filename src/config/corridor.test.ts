import { describe, expect, it } from "vitest";
import { areas, findArea, townGuide } from "./areas";
import {
  CORRIDOR_SLUGS,
  corridorAreas,
  corridorGuide,
  isCorridorSlug,
  shownServiceAreas,
  UNPROMOTED_TOWNS,
} from "./corridor";

describe("the corridor", () => {
  it("is exactly these nine places", () => {
    expect(CORRIDOR_SLUGS).toEqual([
      "gainesville",
      "flowery-branch",
      "oakwood",
      "buford",
      "sugar-hill",
      "braselton",
      "dacula",
      "lake-lanier",
      "hall-county",
    ]);
  });

  it("has a guide for each, in order", () => {
    expect(corridorAreas.map((a) => a.slug)).toEqual([...CORRIDOR_SLUGS]);
    for (const a of corridorAreas) expect(a.name.trim(), a.slug).not.toBe("");
  });

  it("leaves out Royston, Franklin County and every other guide", () => {
    const outside = areas.map((a) => a.slug).filter((s) => !isCorridorSlug(s));
    expect(outside.sort()).toEqual(
      [
        "royston",
        "franklin-springs",
        "canon",
        "lavonia",
        "carnesville",
        "danielsville",
        "comer",
        "commerce",
        "jefferson",
        "hartwell",
        "lake-hartwell",
        "toccoa",
        "martin",
      ].sort(),
    );
    expect(isCorridorSlug("hoschton")).toBe(false);
    expect(isCorridorSlug("")).toBe(false);
  });

  it("shares one region, which no other guide is in, so /areas has a single group", () => {
    expect(new Set(corridorAreas.map((a) => a.region))).toEqual(new Set(["hall-gwinnett"]));
    expect(areas.filter((a) => a.region === "hall-gwinnett")).toHaveLength(CORRIDOR_SLUGS.length);
  });

  it("never names Royston or Franklin in an indexed guide's copy", () => {
    for (const a of corridorAreas) {
      expect(JSON.stringify(a), a.slug).not.toMatch(/royston|franklin/i);
    }
  });
});

describe("corridorGuide", () => {
  it("passes a corridor guide through and drops any other", () => {
    const gainesville = townGuide("Gainesville");
    expect(corridorGuide(gainesville)).toBe(gainesville);
    expect(corridorGuide(townGuide("Royston"))).toBeUndefined();
    expect(corridorGuide(findArea("Lake Hartwell"))).toBeUndefined();
    expect(corridorGuide(undefined)).toBeUndefined();
    expect(corridorGuide(null)).toBeUndefined();
  });
});

it("shownServiceAreas leaves out Royston and Franklin County, and nothing else", () => {
  expect(
    shownServiceAreas(["Franklin County", "Hart County", "Royston", "Lavonia", "Hall County"]),
  ).toEqual(["Hart County", "Hall County"]);
  expect(shownServiceAreas(["Lake Hartwell", "Gainesville"])).toEqual([
    "Lake Hartwell",
    "Gainesville",
  ]);
  expect(shownServiceAreas(["Royston, GA", "Franklin Co.", "franklin", "Canon", "Dacula"])).toEqual(
    ["Dacula"],
  );
  expect(shownServiceAreas([])).toEqual([]);
});

it("UNPROMOTED_TOWNS is Royston and the Franklin County guides' towns", () => {
  expect(UNPROMOTED_TOWNS).toEqual([
    "royston",
    "franklin springs",
    "canon",
    "lavonia",
    "carnesville",
  ]);
});
