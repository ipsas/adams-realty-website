import { asc, eq } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { listings } from "@/db/schema";
import { closeDb, createSource, insertListings, listing, resetDb } from "@/test/db/helpers";
import { getListingSitemapChunk, getListingSitemapChunks } from "./sitemap-query";

// Listing sitemap chunks against Postgres: exactly the live corridor listings,
// the firm's own or not, each once, in a stable order, whatever the chunk size.

// Coming Soon is left out: the public never sees it, even the firm's own.
const LIVE = ["active", "active_under_contract", "pending"] as const;
const CORRIDOR = { city: "Gainesville", county: "Hall" };
let liveSlugs: string[];

/** Planner settings for this file's connections (the pool connects after this runs). */
async function setPlanner(sql: string) {
  const admin = new Client({ connectionString: process.env.DATABASE_URL });
  await admin.connect();
  try {
    const [{ name }] = (await admin.query("select current_database() as name")).rows;
    for (const setting of sql.split(";").filter(Boolean)) {
      await admin.query(`alter database "${name}" ${setting}`);
    }
  } finally {
    await admin.end();
  }
}

beforeAll(async () => {
  // Without index scans the planner returns rows in heap order, which isn't
  // id order here: only the query's ORDER BY can keep the chunks in order.
  await setPlanner(
    "set enable_indexscan = off;set enable_indexonlyscan = off;set enable_bitmapscan = off",
  );
  await resetDb();
  const source = await createSource({ slug: "adams", kind: "manual", config: {} });
  // 13 live listings of every live status, inserted in an order unrelated to their ids…
  const live = Array.from({ length: 13 }, (_, i) =>
    listing(i, { ...CORRIDOR, status: LIVE[i % 3] }),
  );
  // …and some that must never appear: sold, off market, coming soon, taken down, and the
  // firm's own outside the corridor.
  const hidden = [
    listing(100, { ...CORRIDOR, status: "closed", closeDate: "2026-08-01", closePrice: 300_000 }),
    listing(101, { ...CORRIDOR, status: "withdrawn" }),
    listing(102, { ...CORRIDOR, status: "expired" }),
    listing(103, { ...CORRIDOR, status: "active" }),
    listing(104, { ...CORRIDOR, status: "pending" }),
    listing(105, { ...CORRIDOR, status: "coming_soon" }),
    listing(106, { city: "Royston", county: "Franklin" }),
  ];
  await insertListings(source, [...hidden.slice(0, 2), ...live, ...hidden.slice(2)]);
  // Someone else's listings from the feed: in the corridor it's offered, outside it isn't.
  const feed = await createSource();
  const inCorridor = listing(200, { city: "Buford", county: "Gwinnett" });
  await insertListings(feed, [
    inCorridor,
    listing(201, { city: "Savannah", county: "Chatham" }),
    listing(202, { city: "Lavonia", county: "Franklin" }),
  ]);
  live.push(inCorridor);
  await db
    .update(listings)
    .set({ removedAt: new Date() })
    .where(eq(listings.listingKey, listing(103).listingKey));
  await db
    .update(listings)
    .set({ removedAt: new Date() })
    .where(eq(listings.listingKey, listing(104).listingKey));
  liveSlugs = (
    await db
      .select({ slug: listings.slug, key: listings.listingKey })
      .from(listings)
      .orderBy(asc(listings.id))
  )
    .filter((r) => live.some((l) => l.listingKey === r.key))
    .map((r) => r.slug);
});
afterAll(async () => {
  await closeDb();
  await setPlanner("reset all");
});

const slugs = async (chunk: number, size?: number) =>
  (await getListingSitemapChunk(chunk, size)).map((r) => r.slug);

describe("getListingSitemapChunk", () => {
  it("holds every live indexable listing and nothing else, in id order", async () => {
    expect(liveSlugs).toHaveLength(14);
    expect(await slugs(0)).toEqual(liveSlugs);
    // With fewer live listings than one chunk holds, the next chunk is empty.
    expect(await slugs(1)).toEqual([]);
  });

  it("splits into consecutive chunks that together hold each live listing once", async () => {
    const chunks = await Promise.all([0, 1, 2, 3, 4].map((c) => slugs(c, 4)));
    expect(chunks.map((c) => c.length)).toEqual([4, 4, 4, 2, 0]);
    expect(chunks.flat()).toEqual(liveSlugs);
  });

  it("gives each listing its MLS modification time (null when unknown), for <lastmod>", async () => {
    const [first] = await getListingSitemapChunk(0);
    expect(first).toHaveProperty("sourceModifiedAt");
    expect(first.sourceModifiedAt === null || first.sourceModifiedAt instanceof Date).toBe(true);
  });
});

describe("getListingSitemapChunks", () => {
  it("lists exactly the chunks that hold listings, dated by their newest", async () => {
    const chunks = await getListingSitemapChunks(4);
    expect(chunks.map((c) => c.id)).toEqual([0, 1, 2, 3]);
    for (const { id, lastModified } of chunks) {
      const modified = (await getListingSitemapChunk(id, 4)).map((r) => r.sourceModifiedAt!);
      expect(lastModified).toEqual(new Date(Math.max(...modified.map((d) => d.getTime()))));
    }
  });

  it("leaves a chunk undated when no listing in it has a date, and lists none for none", async () => {
    await db.update(listings).set({ sourceModifiedAt: null });
    expect(await getListingSitemapChunks()).toEqual([{ id: 0, lastModified: null }]);
    await db.update(listings).set({ removedAt: new Date() });
    expect(await getListingSitemapChunks()).toEqual([]);
  });
});
