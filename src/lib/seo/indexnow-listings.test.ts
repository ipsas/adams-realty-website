import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The gate around a sync's ping. Which listings it sends is in indexnow-listings.db.test.ts.
const h = vi.hoisted(() => ({
  enabled: true,
  dbError: null as Error | null,
  ping: vi.fn(async (urls: string[]) => ({ sent: urls.length, errors: [] })),
  query: vi.fn(),
}));
vi.mock("./indexnow", () => ({
  INDEXNOW_ORIGIN: "https://adamsrealtyga.com",
  indexNowEnabled: () => h.enabled,
  pingIndexNow: h.ping,
}));
vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: async () => {
          h.query();
          if (h.dbError) throw h.dbError;
          return [{ slug: "a" }, { slug: "b" }];
        },
      }),
    }),
  },
}));
const { pingChangedListings } = await import("./indexnow-listings");

const error = vi.spyOn(console, "error").mockImplementation(() => {});
vi.spyOn(console, "info").mockImplementation(() => {});

beforeEach(() => {
  h.enabled = true;
  h.dbError = null;
  h.ping.mockClear();
  h.query.mockClear();
  error.mockClear();
  vi.stubEnv("LISTINGS_INDEXING", "area");
});
afterEach(() => vi.unstubAllEnvs());

it("pings the changed listings' pages", async () => {
  await pingChangedListings(["id-a", "id-b"]);
  expect(h.ping).toHaveBeenCalledExactlyOnceWith([
    "https://adamsrealtyga.com/homes/a",
    "https://adamsrealtyga.com/homes/b",
  ]);
});

it("does nothing, not even a query, off the live site, unindexed, or with no changes", async () => {
  await pingChangedListings([]);
  vi.stubEnv("LISTINGS_INDEXING", "none");
  await pingChangedListings(["id-a"]);
  vi.stubEnv("LISTINGS_INDEXING", "area");
  h.enabled = false;
  await pingChangedListings(["id-a"]);
  expect(h.query).not.toHaveBeenCalled();
  expect(h.ping).not.toHaveBeenCalled();
});

it("never throws into the sync", async () => {
  h.dbError = new Error("connection lost");
  await expect(pingChangedListings(["id-a"])).resolves.toBeUndefined();
  expect(error).toHaveBeenCalledWith(expect.stringContaining("connection lost"));
  expect(h.ping).not.toHaveBeenCalled();
});
