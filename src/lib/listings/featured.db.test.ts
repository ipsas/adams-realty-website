import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { listings } from "@/db/schema";
import { isCorridorListing } from "@/lib/areas/corridor";
import { closeDb, createSource, insertListings, listing, resetDb } from "@/test/db/helpers";
import { getFeaturedListings, getNewestListings } from "./queries";

// "Handpicked by our agents" and "New on the market" (home page) with a
// statewide feed: only corridor homes qualify, the firm's own included, and the
// SQL filter agrees with isCorridorListing, which decides what's indexed.

const FEED = [
  { key: 1, city: "Royston", county: "Franklin" },
  { key: 2, city: "Savannah", county: "Chatham" },
  {
    key: 3,
    city: "Cumming",
    county: "Forsyth",
    neighborhood: "Harbour Point",
    waterBodyName: "Lake Sidney Lanier",
  },
  { key: 4, city: "Cumming", county: "Forsyth", neighborhood: "Vickery" },
  { key: 5, city: "Savannah", county: "Chatham", neighborhood: "Jefferson" },
  { key: 6, city: "Royston", county: null },
  { key: 7, city: "Braselton", county: "Barrow" },
  { key: 8, city: "Atlanta", county: "Fulton" },
];

let featuredCities: string[];

beforeAll(async () => {
  await resetDb();
  const mls = await createSource();
  await insertListings(
    mls,
    FEED.map(({ key, ...where }) => listing(key, { neighborhood: null, ...where })),
  );
  // Adams Realty's own listings (manual source = company listing), in and out of the corridor.
  const adams = await createSource({ slug: "adams", kind: "manual", config: {} });
  await insertListings(adams, [
    listing(100, { city: "Royston", county: "Franklin" }),
    listing(101, { city: "Gainesville", county: "Hall" }),
  ]);
  featuredCities = (await getFeaturedListings(20)).map((l) => l.city).sort();
});

afterAll(closeDb);

describe("getFeaturedListings", () => {
  it("keeps corridor homes and nothing else, the firm's own Royston listing included", () => {
    expect(featuredCities).toEqual(["Braselton", "Cumming", "Gainesville"]);
  });

  it("agrees with isCorridorListing for every listing, as does getNewestListings", async () => {
    const rows = await db
      .select({
        id: listings.id,
        state: listings.state,
        city: listings.city,
        county: listings.county,
        neighborhood: listings.neighborhood,
        waterBodyName: listings.waterBodyName,
      })
      .from(listings);
    const featuredIds = new Set((await getFeaturedListings(20)).map((l) => l.id));
    const newestIds = new Set((await getNewestListings(20)).map((l) => l.id));
    for (const r of rows) {
      const at = `${r.city}, ${r.county}, ${r.neighborhood}`;
      expect(featuredIds.has(r.id), at).toBe(isCorridorListing(r));
      expect(newestIds.has(r.id), at).toBe(isCorridorListing(r));
    }
  });
});
