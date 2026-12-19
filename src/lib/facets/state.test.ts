import { beforeEach, describe, expect, it, vi } from "vitest";

// What the pages do when facet_index_state can't be used. The working table is tested
// against Postgres in facets.db.test.ts.

const h = vi.hoisted(() => ({ error: null as unknown, totals: vi.fn(), ping: vi.fn() }));
vi.mock("@/db", () => {
  const fail = () => Promise.reject(h.error);
  return { db: { select: () => ({ from: () => ({ where: fail }) }), insert: fail } };
});
vi.mock("./queries", () => ({ getFacetTotals: h.totals }));
vi.mock("@/lib/seo/indexnow", () => ({ pingCountChanges: h.ping }));

const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
const error = vi.spyOn(console, "error").mockImplementation(() => {});

/** As Drizzle throws it: the Postgres error is the cause. */
const pgError = (code: string, message: string) =>
  new Error("Failed query", { cause: Object.assign(new Error(message), { code }) });

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe.each([
  ["no such table yet", pgError("42P01", 'relation "facet_index_state" does not exist')],
  ["no connection", pgError("ECONNREFUSED", "connect ECONNREFUSED")],
  ["any other error", new Error("boom")],
])("with %s", (_, err) => {
  beforeEach(() => {
    h.error = err;
  });

  it("a page is indexable on its live count: three homes or more", async () => {
    const { isFacetIndexable, readIndexStates } = await import("./state");
    expect(await readIndexStates()).toBeNull();
    for (const [count, indexable] of [
      [0, false],
      [2, false],
      [3, true],
      [40, true],
    ] as const) {
      expect(await isFacetIndexable("/areas/buford/no-hoa", count)).toBe(indexable);
    }
  });

  it("the refresh does nothing: no count, no ping, no error", async () => {
    const { refreshFacetIndex } = await import("./state");
    expect(await refreshFacetIndex()).toEqual({ changed: 0 });
    expect(h.totals).not.toHaveBeenCalled();
    expect(h.ping).not.toHaveBeenCalled();
  });
});

it("warns once about a missing table, and logs any other failure", async () => {
  const { readIndexStates } = await import("./state");
  h.error = pgError("42P01", 'relation "facet_index_state" does not exist');
  await readIndexStates();
  await readIndexStates();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(error).not.toHaveBeenCalled();
  h.error = pgError("ECONNREFUSED", "connect ECONNREFUSED");
  await readIndexStates();
  expect(error).toHaveBeenCalledTimes(1);
  expect(error.mock.calls[0][0]).toMatch(/^\[facets\] couldn't read the indexing state: /);
});
