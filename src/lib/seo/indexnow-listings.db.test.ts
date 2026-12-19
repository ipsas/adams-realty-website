import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { db } from "@/db";
import { listings } from "@/db/schema";
import { closeDb, createSource, insertListings, listing, resetDb } from "@/test/db/helpers";
import { changedListingUrls } from "./indexnow-listings";

// Which of a sync's changed listings are sent to IndexNow. Only builds the list: nothing here pings.

const CORRIDOR = { city: "Gainesville", county: "Hall" };
let ids: string[];

beforeAll(async () => {
  await resetDb();
  const feed = await createSource();
  ids = await insertListings(feed, [
    listing(1, CORRIDOR),
    listing(2, { ...CORRIDOR, status: "closed", closeDate: "2026-12-01", closePrice: 300_000 }),
    listing(3, CORRIDOR), // taken down below
    listing(4, { ...CORRIDOR, status: "coming_soon" }),
    listing(5, { city: "Royston", county: "Franklin" }),
    listing(6, { city: "Savannah", county: "Chatham" }),
  ]);
  await db.update(listings).set({ removedAt: new Date() }).where(eq(listings.id, ids[2]));
});
afterAll(closeDb);

const slug = async (id: string) =>
  (await db.select({ slug: listings.slug }).from(listings).where(eq(listings.id, id)))[0].slug;

it("sends the corridor's, sold and removed ones included, so engines update or drop them", async () => {
  const want = await Promise.all(ids.slice(0, 3).map(slug));
  expect((await changedListingUrls(ids)).sort()).toEqual(
    want.map((s) => `https://adamsrealtyga.com/homes/${s}`).sort(),
  );
});

it("never sends a Coming Soon home's address, or a listing outside the corridor", async () => {
  expect(await changedListingUrls(ids.slice(3))).toEqual([]);
  expect(await changedListingUrls([])).toEqual([]);
});
