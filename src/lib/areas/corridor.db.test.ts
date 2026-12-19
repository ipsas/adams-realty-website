import { asc, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CORRIDOR_SLUGS, type CorridorSlug } from "@/config/corridor";
import { db } from "@/db";
import { listings } from "@/db/schema";
import { closeDb, createSource, insertListings, listing, resetDb } from "@/test/db/helpers";
import { corridorCondition, corridorPlaceCondition, corridorPlaces } from "./corridor";

// The corridor's SQL conditions against Postgres, next to their JS twins
// (corridor.test.ts): the sitemap is built with one and the page's robots tag
// with the other, so they must agree on every listing.

type Where = {
  city: string;
  county: string | null;
  state?: string;
  neighborhood?: string;
  waterBodyName?: string;
};

/** Where each listing is, and the corridor places it's in. */
const CASES: [Where, CorridorSlug[]][] = [
  [{ city: "Gainesville", county: "Hall" }, ["gainesville", "hall-county"]],
  [{ city: "GAINESVILLE", county: "Hall County" }, ["gainesville", "hall-county"]],
  [{ city: "Gainesville", county: "Franklin" }, []],
  [{ city: "Gainesville", county: null }, []],
  [{ city: "Gainesville", county: "Hall", state: "FL" }, []],
  [{ city: "Oakwood", county: "Hall" }, ["oakwood", "hall-county"]],
  [{ city: "Oakwood", county: "Cobb" }, []],
  [{ city: "Flowery Branch", county: "Hall" }, ["flowery-branch", "hall-county"]],
  [{ city: "Flowery-Branch", county: "HALL" }, ["flowery-branch", "hall-county"]],
  [{ city: "Buford", county: "Gwinnett" }, ["buford"]],
  [{ city: "Buford", county: "Hall" }, ["buford", "hall-county"]],
  [{ city: "Buford", county: "Fulton" }, []],
  [{ city: "Sugar Hill", county: "Gwinnett" }, ["sugar-hill"]],
  [{ city: "Sugar Hill", county: "Fulton" }, []],
  [{ city: "Braselton", county: "Jackson" }, ["braselton"]],
  [{ city: "Braselton", county: "Barrow" }, ["braselton"]],
  [{ city: "Hoschton", county: "Gwinnett" }, ["braselton"]],
  [{ city: "Hoschton", county: "Hall" }, ["braselton", "hall-county"]],
  [{ city: "Braselton", county: "Madison" }, []],
  [{ city: "Dacula", county: "Gwinnett" }, ["dacula"]],
  [{ city: "Dacula", county: "Barrow" }, []],
  [{ city: "Cumming", county: "Forsyth", waterBodyName: "Lanier" }, ["lake-lanier"]],
  [{ city: "Dawsonville", county: "Dawson", waterBodyName: "Lake Lanier" }, ["lake-lanier"]],
  [{ city: "Dahlonega", county: "Lumpkin", neighborhood: "Lake Sidney Lanier" }, ["lake-lanier"]],
  [
    { city: "Gainesville", county: "Hall", waterBodyName: "Lake Lanier" },
    ["gainesville", "lake-lanier", "hall-county"],
  ],
  [{ city: "Macon", county: "Bibb", waterBodyName: "Lake Lanier" }, []],
  [{ city: "Lake Lanier", county: "Forsyth" }, []],
  [{ city: "Suwanee", county: "Gwinnett", neighborhood: "Sugar Hill" }, ["sugar-hill"]],
  [{ city: "Lula", county: "Hall" }, ["hall-county"]],
  [{ city: "Cumming", county: "Forsyth" }, []],
  [{ city: "Lawrenceville", county: "Gwinnett" }, []],
  [{ city: "Royston", county: "Franklin" }, []],
  [{ city: "Royston", county: "Hart" }, []],
  [{ city: "Franklin Springs", county: "Franklin" }, []],
  [{ city: "Lavonia", county: "Franklin", waterBodyName: "Hartwell" }, []],
  [{ city: "Carnesville", county: "Franklin" }, []],
  [{ city: "Canon", county: "Franklin" }, []],
  [{ city: "Commerce", county: "Jackson" }, []],
  [{ city: "Jefferson", county: "Jackson" }, []],
  [{ city: "Hartwell", county: "Hart" }, []],
  [{ city: "Danielsville", county: "Madison" }, []],
  [{ city: "Toccoa", county: "Stephens" }, []],
];

const where = (i: number) => JSON.stringify(CASES[i][0]);

beforeAll(async () => {
  await resetDb();
  const source = await createSource();
  await insertListings(
    source,
    CASES.map(([at], i) => listing(i, { neighborhood: null, waterBodyName: null, ...at })),
  );
});
afterAll(closeDb);

async function matched(condition: ReturnType<typeof corridorCondition>) {
  const rows = await db
    .select({ key: listings.listingKey, hit: sql<boolean>`(${condition}) is true` })
    .from(listings)
    .orderBy(asc(listings.listingKey));
  expect(rows).toHaveLength(CASES.length);
  return rows.map((r) => r.hit);
}

describe("corridor conditions", () => {
  it.each(CORRIDOR_SLUGS)("%s takes exactly its listings", async (slug) => {
    const hits = await matched(corridorPlaceCondition(slug));
    CASES.forEach(([, places], i) => expect(hits[i], where(i)).toBe(places.includes(slug)));
  });

  it("the corridor takes what any of the nine does", async () => {
    const hits = await matched(corridorCondition());
    CASES.forEach(([, places], i) => expect(hits[i], where(i)).toBe(places.length > 0));
  });

  it("agree with corridorPlaces on the stored rows", async () => {
    const rows = await db.select().from(listings).orderBy(asc(listings.listingKey));
    rows.forEach((r, i) => expect(corridorPlaces(r), where(i)).toEqual(CASES[i][1]));
  });
});
