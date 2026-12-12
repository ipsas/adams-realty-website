/**
 * Builds listings_slug_hash_idx (drizzle/0030) without blocking listing writes, for the Vercel
 * build to run before `drizzle-kit migrate`: the migration's own CREATE INDEX runs in the
 * migrator's transaction, so it can't be CONCURRENTLY, and once this has built the index it is
 * a no-op. The client must be outside a transaction (a plain pg.Client, autocommit).
 */

const INDEX = "listings_slug_hash_idx";

/**
 * "skipped" on a fresh database (no listings table: the migration builds the index there),
 * "exists" when a valid index is there, "created", or "rebuilt" after dropping an invalid one (a
 * concurrent build that failed). If the build fails, its invalid leftover is dropped so the
 * migration's plain statement still builds the index, and the error is rethrown.
 * @param {{ query: (text: string) => Promise<{ rows: any[] }> }} client
 * @returns {Promise<"skipped" | "exists" | "created" | "rebuilt">}
 */
export async function ensureSlugHashIndex(client) {
  const { rows } = await client.query(
    `select to_regclass('public.listings') is not null as "table",
       (select indisvalid from pg_index where indexrelid = to_regclass('public.${INDEX}')) as "valid"`,
  );
  const { table, valid } = rows[0];
  if (!table) return "skipped";
  if (valid === true) return "exists";
  if (valid === false) await client.query(`DROP INDEX CONCURRENTLY IF EXISTS ${INDEX}`);
  try {
    await client.query(
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS ${INDEX} ON listings (right(slug, 7))`,
    );
  } catch (e) {
    await client.query(`DROP INDEX CONCURRENTLY IF EXISTS ${INDEX}`).catch(() => {});
    throw e;
  }
  return valid === false ? "rebuilt" : "created";
}
