import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { CORRIDOR_SLUGS, type CorridorSlug } from "@/config/corridor";
import {
  corridorCondition,
  corridorPlaceCondition,
  corridorPlaces,
  inCorridorPlace,
  isCorridorListing,
  isUnpromotedListing,
  type CorridorListing,
} from "./corridor";

// The SQL twins run against Postgres in corridor.db.test.ts.

/** The place definitions as approved (Step 1 audit, §4.1), written out so a config change can't move them unseen. */
const DEFINITIONS: Record<
  CorridorSlug,
  { names: string[]; counties: string[]; byCity: boolean; wholeCounty?: true }
> = {
  gainesville: { names: ["Gainesville"], counties: ["Hall"], byCity: true },
  "flowery-branch": { names: ["Flowery Branch"], counties: ["Hall"], byCity: true },
  oakwood: { names: ["Oakwood"], counties: ["Hall"], byCity: true },
  buford: { names: ["Buford"], counties: ["Gwinnett", "Hall"], byCity: true },
  "sugar-hill": { names: ["Sugar Hill"], counties: ["Gwinnett"], byCity: true },
  braselton: {
    names: ["Braselton", "Hoschton"],
    counties: ["Jackson", "Gwinnett", "Hall", "Barrow"],
    byCity: true,
  },
  dacula: { names: ["Dacula"], counties: ["Gwinnett"], byCity: true },
  "lake-lanier": {
    names: ["Lake Lanier", "Lanier", "Lake Sidney Lanier"],
    counties: ["Hall", "Forsyth", "Gwinnett", "Dawson", "Lumpkin"],
    byCity: false,
  },
  "hall-county": { names: [], counties: ["Hall"], byCity: false, wholeCounty: true },
};

const COUNTIES = [
  ...new Set(Object.values(DEFINITIONS).flatMap((d) => d.counties)),
  "Franklin",
  "Hart",
  "Madison",
  "Stephens",
  "Fulton",
];

const listing = (over: Partial<CorridorListing> = {}): CorridorListing => ({
  state: "GA",
  county: "Fulton",
  city: "Elsewhere",
  neighborhood: null,
  waterBodyName: null,
  ...over,
});

describe("corridor places (§4.1)", () => {
  it.each(CORRIDOR_SLUGS)("%s matches its names in its counties, and nowhere else", (slug) => {
    const def = DEFINITIONS[slug];
    for (const county of COUNTIES) {
      const inCounty = def.counties.includes(county);
      for (const name of def.names) {
        const at = `${name}, ${county}`;
        expect(inCorridorPlace(slug, listing({ county, neighborhood: name })), at).toBe(inCounty);
        expect(inCorridorPlace(slug, listing({ county, waterBodyName: name })), at).toBe(inCounty);
        expect(inCorridorPlace(slug, listing({ county, city: name })), at).toBe(
          inCounty && def.byCity,
        );
      }
      // No matching name: only a whole-county place takes it.
      expect(inCorridorPlace(slug, listing({ county })), county).toBe(
        inCounty && !!def.wholeCounty,
      );
    }
  });

  it("ignores case, punctuation and a County suffix, as the feed varies them", () => {
    expect(corridorPlaces(listing({ city: "FLOWERY-BRANCH", county: "HALL COUNTY" }))).toEqual([
      "flowery-branch",
      "hall-county",
    ]);
    expect(corridorPlaces(listing({ city: " sugar  hill ", county: "gwinnett" }))).toEqual([
      "sugar-hill",
    ]);
    expect(
      corridorPlaces(listing({ waterBodyName: "(Lake Sidney) Lanier", county: "Dawson" })),
    ).toEqual(["lake-lanier"]);
  });

  it("lists every place a listing is in: they overlap", () => {
    expect(
      corridorPlaces(listing({ city: "Gainesville", county: "Hall", waterBodyName: "Lanier" })),
    ).toEqual(["gainesville", "lake-lanier", "hall-county"]);
    expect(corridorPlaces(listing({ city: "Lula", county: "Hall" }))).toEqual(["hall-county"]);
    expect(corridorPlaces(listing({ city: "Buford", county: "Gwinnett" }))).toEqual(["buford"]);
  });

  it("counts Hoschton as Braselton", () => {
    expect(corridorPlaces(listing({ city: "Hoschton", county: "Jackson" }))).toEqual(["braselton"]);
    expect(isCorridorListing(listing({ city: "Hoschton", county: "Barrow" }))).toBe(true);
  });

  it("excludes Royston, Franklin County and the other guides' towns", () => {
    for (const [city, county] of [
      ["Royston", "Franklin"],
      ["Royston", "Hart"],
      ["Royston", "Madison"],
      ["Franklin Springs", "Franklin"],
      ["Canon", "Franklin"],
      ["Lavonia", "Franklin"],
      ["Carnesville", "Franklin"],
      ["Danielsville", "Madison"],
      ["Comer", "Madison"],
      ["Commerce", "Jackson"],
      ["Jefferson", "Jackson"],
      ["Hartwell", "Hart"],
      ["Toccoa", "Stephens"],
      ["Martin", "Stephens"],
      ["Savannah", "Chatham"],
    ]) {
      expect(corridorPlaces(listing({ city, county })), `${city}, ${county}`).toEqual([]);
    }
    expect(
      isCorridorListing(listing({ city: "Hartwell", county: "Hart", waterBodyName: "Hartwell" })),
    ).toBe(false);
    // A corridor name in Franklin County is still Franklin County.
    expect(isCorridorListing(listing({ neighborhood: "Gainesville", county: "Franklin" }))).toBe(
      false,
    );
  });

  it("excludes the right name in the wrong place: another county, state or none", () => {
    expect(isCorridorListing(listing({ city: "Buford", county: "Fulton" }))).toBe(false);
    expect(isCorridorListing(listing({ city: "Gainesville", county: null }))).toBe(false);
    expect(isCorridorListing(listing({ city: "Gainesville", county: "Hall", state: "FL" }))).toBe(
      false,
    );
    expect(isCorridorListing(listing({ city: "Gainesville", county: "Hall", state: null }))).toBe(
      false,
    );
    expect(isCorridorListing(listing({ city: null, county: "Gwinnett" }))).toBe(false);
  });
});

describe("the SQL twins", () => {
  const render = (c: ReturnType<typeof corridorCondition>) => new PgDialect().sqlToQuery(c);

  it("need a county, the state and the place's names, all bound", () => {
    const { sql, params } = render(corridorPlaceCondition("sugar-hill"));
    expect(sql).toContain('"listings"."county" is not null and');
    expect(sql).toContain('upper(btrim("listings"."state"))');
    for (const column of ["neighborhood", "water_body", "city"]) {
      expect(sql).toContain(`lower("listings"."${column}")`);
    }
    expect(params).toEqual(expect.arrayContaining(["sugar hill", "gwinnett", "GA"]));
    expect(sql).not.toContain("gwinnett");
  });

  it("match Lake Lanier by neighborhood and water, never by city", () => {
    expect(render(corridorPlaceCondition("lake-lanier")).sql).not.toContain('"city"');
  });

  it("match Hall County by county alone", () => {
    const { sql, params } = render(corridorPlaceCondition("hall-county"));
    expect(sql).not.toMatch(/"(neighborhood|water_body|city)"/);
    expect(params).toEqual(["hall%", "hall", "GA", "GEORGIA"]);
  });

  it("join all nine for the whole corridor, and no other county", () => {
    const { sql, params } = render(corridorCondition());
    expect(sql.match(/"listings"\."county" is not null/g)).toHaveLength(CORRIDOR_SLUGS.length);
    for (const other of ["franklin", "hart", "madison", "stephens", "royston"]) {
      expect(params).not.toContain(other);
    }
  });
});

describe("isUnpromotedListing", () => {
  const at = (over: Partial<CorridorListing & { addressLine1: string }>) => ({
    ...listing(),
    addressLine1: "1 Oak St",
    ...over,
  });

  it("is true for a road or subdivision named for one, which its address would name", () => {
    const hart = { city: "Hartwell", county: "Hart" };
    expect(isUnpromotedListing(at({ ...hart, addressLine1: "1200 Royston Rd" }))).toBe(true);
    expect(isUnpromotedListing(at({ ...hart, neighborhood: "Royston Heights" }))).toBe(true);
    expect(isUnpromotedListing(at({ ...hart, addressLine1: "12 Franklin St" }))).toBe(false);
  });

  it.each([
    ["Royston", "Franklin"],
    ["ROYSTON", "Hart"],
    ["Lavonia", "Franklin County"],
    ["Elsewhere", "FRANKLIN"],
    ["Royston", null],
  ])("is true for %s in %s", (city, county) => {
    expect(isUnpromotedListing(at({ city: city as string, county }))).toBe(true);
  });

  it.each([
    ["Gainesville", "Hall"],
    ["Hartwell", "Hart"],
    ["Savannah", "Chatham"],
    ["Elsewhere", null],
  ])("is false for %s in %s", (city, county) => {
    expect(isUnpromotedListing(at({ city: city as string, county }))).toBe(false);
  });
});
