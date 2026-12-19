import { boolean, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Whether search engines may index each facet page (src/config/facets.ts), kept so a page's
 * 14-day grace below the threshold survives deploys. Written after each sync and read only
 * through src/lib/facets/state.ts, which carries on without this table if it isn't there yet.
 */
export const facetIndexState = pgTable("facet_index_state", {
  /** The page's path, with no trailing slash: "/areas/gainesville/no-hoa". */
  url: text("url").primaryKey(),
  indexable: boolean("indexable").notNull(),
  /** Since when the page has had fewer than the minimum homes; null while it has enough. */
  belowSince: timestamp("below_since", { withTimezone: true }),
  /** Homes for sale on the page at the last refresh. */
  lastCount: integer("last_count").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
