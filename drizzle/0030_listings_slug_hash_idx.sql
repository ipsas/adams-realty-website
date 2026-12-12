-- Serves the proxy's old-slug redirect, `right(slug, 7) = $hash` (findSlugByHash). drizzle-kit
-- migrate runs every pending migration in one transaction, so CONCURRENTLY is impossible here:
-- scripts/vercel-build.mjs creates the index CONCURRENTLY first, and this is then a no-op (only a
-- brief table lock, no build). On a fresh or local database it builds the index, blocking listing
-- writes briefly.
CREATE INDEX IF NOT EXISTS "listings_slug_hash_idx" ON "listings" USING btree (right("slug", 7));
