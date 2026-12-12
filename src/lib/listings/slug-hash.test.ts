import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listings } from "@/db/schema";
import { ensureSlugHashIndex } from "../../../scripts/ensure-slug-hash-index.mjs";
import { findSlugByHash } from "./queries";

type Row = { slug: string; status: string; fromFeed: boolean; removedAt: Date | null };

// findSlugByHash's one query: select(fields).from(listings).where(cond).limit(n).
const { select, where, limit } = vi.hoisted(() => ({
  select: vi.fn<(fields: object) => void>(),
  where: vi.fn<(cond: SQL) => void>(),
  limit: vi.fn<(n: number) => Promise<Row[]>>(async () => []),
}));
vi.mock("@/db", () => {
  const chain = {
    select: (fields: object) => {
      select(fields);
      return chain;
    },
    from: () => chain,
    where: (cond: SQL) => {
      where(cond);
      return chain;
    },
    limit,
  };
  return { db: chain };
});

beforeEach(() => vi.resetAllMocks());

describe("findSlugByHash", () => {
  const OLD = "1504-magnolia-court-canon-ga-30520-17c6dgn";
  const STORED = "1504-magnolia-ct-canon-ga-30520-17c6dgn";
  const OTHER = "9-oak-st-canon-ga-30520-17c6dgn";
  /** A listing with the hash: STORED, active and in the feed, unless `l` says otherwise. */
  const row = (l: Partial<Row> = {}): Row => ({
    slug: STORED,
    status: "active",
    fromFeed: true,
    removedAt: null,
    ...l,
  });

  it("asks for at most two rows by exactly the indexed expression, right(slug, 7)", async () => {
    limit.mockResolvedValueOnce([row()]);
    expect(await findSlugByHash(OLD)).toBe(STORED);
    // Beside the slug, what canShowDetails reads.
    expect(select).toHaveBeenCalledWith({
      slug: listings.slug,
      status: listings.status,
      fromFeed: listings.fromFeed,
      removedAt: listings.removedAt,
    });
    expect(new PgDialect().sqlToQuery(where.mock.calls[0][0])).toMatchObject({
      sql: 'right("listings"."slug", 7) = $1',
      params: ["17c6dgn"],
    });
    expect(limit).toHaveBeenCalledWith(2);
  });

  it("is null for no match, two matches, or the slug itself (no redirect loop)", async () => {
    for (const rows of [[], [row(), row({ slug: OTHER })], [row({ slug: OLD })]]) {
      limit.mockResolvedValueOnce(rows);
      expect(await findSlugByHash(OLD), JSON.stringify(rows)).toBeNull();
    }
  });

  // The 301's Location would show the listing's address: the proxy gives the old slug the 410.
  it("is null for a listing the public can't see: a hidden status, or a feed listing gone from the feed", async () => {
    for (const hidden of [
      { status: "withdrawn" },
      { status: "coming_soon" },
      { status: "expired" },
      { status: "canceled" },
      { status: "expired", fromFeed: false },
      { removedAt: new Date() },
      { status: "closed", removedAt: new Date() },
    ]) {
      limit.mockResolvedValueOnce([row(hidden)]);
      expect(await findSlugByHash(OLD), JSON.stringify(hidden)).toBeNull();
    }
  });

  it("gives a closed listing still in the feed (the proxy's 301), and the firm's own taken down", async () => {
    for (const shown of [
      { status: "closed" },
      { status: "closed", fromFeed: false, removedAt: new Date() },
    ]) {
      limit.mockResolvedValueOnce([row(shown)]);
      expect(await findSlugByHash(OLD), JSON.stringify(shown)).toBe(STORED);
    }
  });

  it("is null for two listings with the hash even when one is hidden: both count", async () => {
    for (const rows of [
      [row(), row({ slug: OTHER, status: "withdrawn" })],
      [row({ status: "coming_soon" }), row({ slug: OTHER })],
      [row(), row({ slug: OTHER, removedAt: new Date() })],
    ]) {
      limit.mockResolvedValueOnce(rows);
      expect(await findSlugByHash(OLD), JSON.stringify(rows)).toBeNull();
    }
  });

  it("never queries for a slug without a 7-character hash", async () => {
    for (const slug of [
      "canon-ga-30520-17c6d",
      "canon-ga-30520-17c6dgna",
      "canon-ga-30520-17C6DGN",
    ]) {
      expect(await findSlugByHash(slug), slug).toBeNull();
    }
    expect(limit).not.toHaveBeenCalled();
  });
});

describe("ensureSlugHashIndex (the Vercel build, before migrations)", () => {
  const CREATE =
    "CREATE INDEX CONCURRENTLY IF NOT EXISTS listings_slug_hash_idx ON listings (right(slug, 7))";
  const DROP = "DROP INDEX CONCURRENTLY IF EXISTS listings_slug_hash_idx";

  /** A pg client on a database in this state; `fail` makes that statement throw. */
  function client(state: { table: boolean; valid: boolean | null }, fail?: string) {
    const sent: string[] = [];
    return {
      sent,
      query: async (text: string) => {
        sent.push(text);
        if (text === fail) throw new Error("canceled");
        return { rows: text.startsWith("select") ? [state] : [] };
      },
    };
  }

  // After the one state query: a valid index is left alone, a missing one built concurrently,
  // an invalid one (a failed concurrent build) dropped concurrently and rebuilt, and a fresh
  // database (no listings table) skipped, since the migration builds the index there.
  it.each([
    [{ table: true, valid: true }, "exists", []],
    [{ table: true, valid: null }, "created", [CREATE]],
    [{ table: true, valid: false }, "rebuilt", [DROP, CREATE]],
    [{ table: false, valid: null }, "skipped", []],
  ])("%o: %s", async (state, status, statements) => {
    const c = client(state);
    expect(await ensureSlugHashIndex(c)).toBe(status);
    expect(c.sent.slice(1)).toEqual(statements);
  });

  it("drops a failed build's leftover so the migration still builds the index, and throws", async () => {
    const c = client({ table: true, valid: null }, CREATE);
    await expect(ensureSlugHashIndex(c)).rejects.toThrow("canceled");
    expect(c.sent.slice(1)).toEqual([CREATE, DROP]);
  });
});
