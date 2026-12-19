/**
 * When a facet page may be indexed. Pure; the state is stored by ./state.ts.
 *
 * A page needs MIN_ACTIVE homes for sale to become indexable. Once it is, it stays so until
 * it has been below that for GRACE_DAYS in a row, so a page at the edge doesn't go in and out
 * of search results. Reaching the minimum again makes it indexable at once.
 */

export const MIN_ACTIVE = 3;
export const GRACE_DAYS = 14;
const GRACE_MS = GRACE_DAYS * 86_400_000;

export type IndexState = {
  indexable: boolean;
  /** Since when the page has had fewer than MIN_ACTIVE homes; null while it has enough. */
  belowSince: Date | null;
};

/**
 * The page's state now, from its last one (null: never recorded) and its homes for sale.
 * Safe to repeat: the clock runs from `belowSince`, not from the last call.
 */
export function nextIndexState(prior: IndexState | null, count: number, now: Date): IndexState {
  if (count >= MIN_ACTIVE) return { indexable: true, belowSince: null };
  const belowSince = prior?.belowSince ?? now;
  return {
    indexable: !!prior?.indexable && now.getTime() - belowSince.getTime() < GRACE_MS,
    belowSince,
  };
}
