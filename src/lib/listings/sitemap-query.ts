import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { agents, listings } from "@/db/schema";
import { agentNotHiddenSql } from "@/lib/agents/hidden";
import { corridorCondition } from "@/lib/areas/corridor";
import { LISTING_SITEMAP_CHUNK_SIZE, LISTING_SITEMAP_CHUNKS } from "./sitemap-chunks";
import { publicListing } from "./visibility";

/**
 * The listings the sitemap offers: live (never sold) and indexable in "area"
 * mode (src/lib/listings/indexing.ts), i.e. in the corridor.
 * Shared by the chunks and their list so the two can't drift.
 */
function sitemapListings() {
  return and(
    publicListing(),
    inArray(listings.status, ["active", "coming_soon", "active_under_contract", "pending"]),
    corridorCondition(),
  );
}

/**
 * One listing sitemap chunk: sitemap listings in id order, rows
 * [chunk × size, (chunk + 1) × size). `size` is LISTING_SITEMAP_CHUNK_SIZE
 * except in tests. Chunks are addressed by
 * position, not by a keyset, because each is requested on its own.
 */
export async function getListingSitemapChunk(
  chunk: number,
  size: number = LISTING_SITEMAP_CHUNK_SIZE,
) {
  return db
    .select({ slug: listings.slug, sourceModifiedAt: listings.sourceModifiedAt })
    .from(listings)
    .where(sitemapListings())
    .orderBy(asc(listings.id))
    .limit(size)
    .offset(chunk * size);
}

/**
 * The chunks that hold any listings, in order, for the sitemap index: each with the newest
 * MLS modification time in it (null when none has one). Same rows per chunk as
 * `getListingSitemapChunk`, and never more than LISTING_SITEMAP_CHUNKS.
 */
export async function getListingSitemapChunks(
  size: number = LISTING_SITEMAP_CHUNK_SIZE,
): Promise<{ id: number; lastModified: Date | null }[]> {
  const numbered = db
    .select({
      chunk:
        sql<number>`((row_number() over (order by ${listings.id}) - 1) / ${size}::int)::int`.as(
          "chunk",
        ),
      modified: listings.sourceModifiedAt,
    })
    .from(listings)
    .where(sitemapListings())
    .as("numbered");
  return db
    .select({
      id: numbered.chunk,
      lastModified: sql<Date | null>`max(${numbered.modified})`.mapWith(listings.sourceModifiedAt),
    })
    .from(numbered)
    .groupBy(numbered.chunk)
    .orderBy(asc(numbered.chunk))
    .limit(LISTING_SITEMAP_CHUNKS);
}

/** Active agent profiles, for the pages sitemap; no hidden agent's (src/config/hidden-agents.ts). */
export async function getSitemapAgents() {
  return db
    .select({ slug: agents.slug, updatedAt: agents.updatedAt })
    .from(agents)
    .where(and(eq(agents.isActive, true), agentNotHiddenSql()));
}
