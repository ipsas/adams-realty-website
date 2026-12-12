import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ensureSlugHashIndex } from "../../../scripts/ensure-slug-hash-index.mjs";
import { findSlugByHash } from "./queries";

// findSlugByHash's one query: select(...).from(listings).where(cond).limit(n).
const { where, limit } = vi.hoisted(() => ({
  where: vi.fn<(cond: SQL) => void>(),
  limit: vi.fn<(n: number) => Promise<{ slug: string }[]>>(async () => []),
}));
vi.mock("@/db", () => {
  const chain = {
    select: () => chain,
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

  it("asks for at most two rows by exactly the indexed expression, right(slug, 7)", async () => {
    limit.mockResolvedValueOnce([{ slug: STORED }]);
    expect(await findSlugByHash(OLD)).toBe(STORED);
    expect(new PgDialect().sqlToQuery(where.mock.calls[0][0])).toMatchObject({
      sql: 'right("listings"."slug", 7) = $1',
      params: ["17c6dgn"],
    });
    expect(limit).toHaveBeenCalledWith(2);
  });

  it("is null for no match, two matches, or the slug itself (no redirect loop)", async () => {
    for (const rows of [
      [],
      [{ slug: STORED }, { slug: "9-oak-st-canon-ga-30520-17c6dgn" }],
      [{ slug: OLD }],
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
