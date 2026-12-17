import { areas, normalizeAreaName, townGuide } from "@/config/areas";
import { isMarketState } from "@/lib/state-name";

/**
 * Reads the town out of a listing's slug (`listingSlug`), for the /homes/<slug> URL of a
 * listing that's gone: the proxy answers those with a 410, and the page it shows them
 * (src/app/(site)/listing-gone-view) links the town's homes. Database-free.
 */

/** address-and-town, state, ZIP, id: `1504-magnolia-ct-canon-ga-30520-17c6dgn`. */
const LISTING_SLUG = /^(.+)-([a-z]{2})-(\d{5})-([a-z0-9]{4,10})$/;

/** A listing's slug with its `shortHash` id, exactly 7 characters. */
const HASHED_SLUG = /^(.+)-([a-z]{2})-(\d{5})-([a-z0-9]{7})$/;

/**
 * The slug's 7-character hash (`shortHash` in ./slug.ts), or null when the whole slug isn't
 * shaped like a listing's. Slugs are frozen at insert, so after an MLS address correction an
 * old URL still ends in its listing's hash (the proxy's redirect, `findSlugByHash`).
 */
export function slugHash(slug: string): string | null {
  return HASHED_SLUG.exec(slug)?.[4] ?? null;
}

/** The longest town name tried, in words. */
const MAX_TOWN_WORDS = 4;

/**
 * Null when the slug isn't shaped like a listing's. `town` is the slug of the town's own
 * area guide, else of the guide covering it as a section (`cities`: Hoschton → Braselton),
 * or null when it has neither: no other town ever gets another town's guide.
 * Nothing marks where the street ends, so the town is the longest name ending right before
 * the state that has a guide ("Royston Road, Canon" is Canon).
 */
export function parseGoneSlug(slug: string): { town: string | null } | null {
  const match = LISTING_SLUG.exec(slug);
  if (!match) return null;
  const [, place, state] = match;
  // The guides are Georgia towns: Commerce, TX isn't ours.
  if (!isMarketState(state)) return { town: null };
  const words = place.split("-");
  for (let n = MAX_TOWN_WORDS; n > 0; n--) {
    const name = normalizeAreaName(words.slice(-n).join(" "));
    const guide =
      townGuide(name) ?? areas.find((a) => a.cities?.some((c) => normalizeAreaName(c) === name));
    if (guide) return { town: guide.slug };
  }
  return { town: null };
}
