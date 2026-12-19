import { inArray, sql } from "drizzle-orm";
import { facets } from "@/config/facets";
import { db } from "@/db";
import { facetIndexState } from "@/db/schema";
import { describeError, pgErrorCode } from "@/lib/mls/write-errors";
import { pingCountChanges } from "@/lib/seo/indexnow";
import { nextIndexState, type IndexState } from "./hysteresis";
import { getFacetTotals } from "./queries";

/**
 * The stored indexing state of the facet pages (`facet_index_state`). Nothing here throws: a
 * preview built before its migration ran has no such table, and its pages must still load.
 * Without stored state a page is indexable on its live count alone (`nextIndexState(null, …)`).
 */

const UNDEFINED_TABLE = "42P01";
let warnedMissing = false;

function logFailure(what: string, err: unknown) {
  if (pgErrorCode(err) !== UNDEFINED_TABLE) {
    console.error(`[facets] couldn't ${what}: ${describeError(err)}`);
  } else if (!warnedMissing) {
    warnedMissing = true;
    console.warn("[facets] no facet_index_state table yet: indexing follows the live counts");
  }
}

export type StoredState = IndexState & { lastCount: number };

/** The stored state of these pages (default: all), by path; null if it couldn't be read. */
export async function readIndexStates(
  paths?: readonly string[],
): Promise<Map<string, StoredState> | null> {
  try {
    const rows = await db
      .select({
        url: facetIndexState.url,
        indexable: facetIndexState.indexable,
        belowSince: facetIndexState.belowSince,
        lastCount: facetIndexState.lastCount,
      })
      .from(facetIndexState)
      .where(paths ? inArray(facetIndexState.url, [...paths]) : undefined);
    return new Map(rows.map(({ url, ...state }) => [url, state]));
  } catch (err) {
    logFailure("read the indexing state", err);
    return null;
  }
}

/** Whether the page at `path` may be indexed now, with `count` homes for sale on it. */
export async function isFacetIndexable(
  path: string,
  count: number,
  now: Date = new Date(),
): Promise<boolean> {
  const states = await readIndexStates([path]);
  return nextIndexState(states?.get(path) ?? null, count, now).indexable;
}

/**
 * After a sync: recount every page, store what changed, and tell IndexNow (live site only)
 * about each indexed page whose count or state did. Runs every time, not only after listing
 * changes, so a page's grace also ends when nothing else happens. Returns how many pages
 * changed. Skipped past `deadline` (epoch ms); never throws.
 */
export async function refreshFacetIndex({
  now = new Date(),
  deadline,
}: { now?: Date; deadline?: number } = {}): Promise<{ changed: number }> {
  if (deadline !== undefined && Date.now() >= deadline) return { changed: 0 };
  try {
    const prior = await readIndexStates();
    if (!prior) return { changed: 0 };
    const counts = new Map((await getFacetTotals()).map((t) => [t.path, t.count]));

    const rows: (typeof facetIndexState.$inferInsert)[] = [];
    const ping: string[] = [];
    for (const { path } of facets) {
      const count = counts.get(path) ?? 0;
      const before = prior.get(path) ?? null;
      const after = nextIndexState(before, count, now);
      const visibleChange =
        !before || before.lastCount !== count || before.indexable !== after.indexable;
      if (!visibleChange && before.belowSince?.getTime() === after.belowSince?.getTime()) continue;
      rows.push({ url: path, ...after, lastCount: count, updatedAt: now });
      // A page leaving the index is sent too, so engines see its noindex sooner.
      if (visibleChange && (before?.indexable || after.indexable)) ping.push(path);
    }
    if (!rows.length) return { changed: 0 };
    await db
      .insert(facetIndexState)
      .values(rows)
      .onConflictDoUpdate({
        target: facetIndexState.url,
        set: {
          indexable: sql`excluded.indexable`,
          belowSince: sql`excluded.below_since`,
          lastCount: sql`excluded.last_count`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
    // Stored first: a failed write must not ping the same pages again every run.
    if (ping.length) await pingCountChanges(ping);
    return { changed: rows.length };
  } catch (err) {
    logFailure("refresh the indexing state", err);
    return { changed: 0 };
  }
}
