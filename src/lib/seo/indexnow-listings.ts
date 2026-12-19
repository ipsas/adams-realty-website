import { and, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { listings } from "@/db/schema";
import { corridorCondition } from "@/lib/areas/corridor";
import { listingIndexingMode } from "@/lib/listings/indexing";
import { describeError } from "@/lib/mls/write-errors";
import { INDEXNOW_ORIGIN, indexNowEnabled, pingIndexNow } from "./indexnow";

/** Ids per query, well under Postgres's parameter limit. */
const ID_BATCH = 5_000;

/**
 * URLs to ping for listings a sync added, repriced, changed the status of or took down: the
 * corridor's (the only ones indexed) that the public has ever seen, so a Coming Soon home's
 * address is never sent. One that has left the site is included, so engines drop it.
 */
export async function changedListingUrls(ids: string[]): Promise<string[]> {
  const urls: string[] = [];
  for (let i = 0; i < ids.length; i += ID_BATCH) {
    const rows = await db
      .select({ slug: listings.slug })
      .from(listings)
      .where(
        and(
          inArray(listings.id, ids.slice(i, i + ID_BATCH)),
          isNotNull(listings.publicSince),
          corridorCondition(),
        ),
      );
    urls.push(...rows.map((r) => `${INDEXNOW_ORIGIN}/homes/${r.slug}`));
  }
  return urls;
}

/** Pings IndexNow about a sync's changed listings. Never throws; does nothing off the live site. */
export async function pingChangedListings(ids: string[]): Promise<void> {
  if (!ids.length || !indexNowEnabled() || listingIndexingMode() === "none") return;
  try {
    const { sent } = await pingIndexNow(await changedListingUrls(ids));
    if (sent) console.info(`[indexnow] pinged ${sent} changed listings`);
  } catch (err) {
    console.error(`[indexnow] couldn't list the changed listings: ${describeError(err)}`);
  }
}
