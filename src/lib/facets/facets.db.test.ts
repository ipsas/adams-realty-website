import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { facetAt, facets, featureFacet, schoolFacet, type Facet } from "@/config/facets";
import { db } from "@/db";
import { facetIndexState } from "@/db/schema";
import type { NormalizedListing } from "@/lib/mls/types";
import { pingCountChanges } from "@/lib/seo/indexnow";
import { closeDb, createSource, insertListings, listing, resetDb } from "@/test/db/helpers";
import { getIndexedFacets } from "./pages";
import { FACET_CARDS, getFacetHomes, getFacetTotals } from "./queries";
import { isFacetIndexable, readIndexStates, refreshFacetIndex } from "./state";

// The facet pages against Postgres: what each lists, that the counts query agrees with the
// pages, and the stored indexing state, with and without its table.

vi.mock("@/lib/seo/indexnow", () => ({
  pingCountChanges: vi.fn(async () => ({ sent: 0, skipped: "not-production", errors: [] })),
}));
const ping = vi.mocked(pingCountChanges);
const pinged = () => ping.mock.calls.flatMap(([paths]) => [...paths]).sort();

type Over = Partial<NormalizedListing>;
const HALL: Over = { city: "Gainesville", county: "Hall", livingAreaSqft: 2000 };
const ACRE = 43_560;

async function insert(...homes: Over[]) {
  const source = await createSource();
  return insertListings(
    source,
    homes.map((h, i) => listing(i, { ...HALL, ...h })),
  );
}
const page = (path: string) => facetAt(path)!;
const keys = async (facet: Facet) =>
  (await getFacetHomes(facet)).homes.map((h) => h.addressLine1).sort();
/** The street lines of the listings inserted at these positions. */
const at = (...is: number[]) => is.map((i) => `${100 + i} Main St`).sort();

beforeEach(async () => {
  await resetDb();
  ping.mockClear();
});
afterAll(closeDb);

describe("which homes a page lists", () => {
  it("primary on main and no HOA: only a recorded yes or no, never a blank", async () => {
    await insert(
      { primaryBedroomOnMain: true, associationYN: true },
      { primaryBedroomOnMain: false, associationYN: false },
      { primaryBedroomOnMain: null, associationYN: null },
    );
    expect(await keys(page("/areas/gainesville/primary-on-main"))).toEqual(at(0));
    expect(await keys(page("/areas/gainesville/no-hoa"))).toEqual(at(1));
  });

  it("acreage: at least that many acres, never a listing with no lot size", async () => {
    await insert(
      { lotSizeSqft: ACRE - 1 },
      { lotSizeSqft: ACRE },
      { lotSizeSqft: 5 * ACRE },
      { lotSizeSqft: 10 * ACRE },
      { lotSizeSqft: null },
    );
    expect(await keys(page("/areas/hall-county/1-acre-plus"))).toEqual(at(1, 2, 3));
    expect(await keys(page("/areas/hall-county/5-acres-plus"))).toEqual(at(2, 3));
    expect(await keys(page("/areas/hall-county/10-acres-plus"))).toEqual(at(3));
  });

  it("homes for sale only: as the guide counts them, in the page's place", async () => {
    const noHoa = { associationYN: false };
    await insert(
      noHoa,
      { ...noHoa, status: "pending" },
      { ...noHoa, status: "active_under_contract" },
      { ...noHoa, status: "coming_soon" },
      { ...noHoa, status: "closed" },
      { ...noHoa, transactionType: "rent" },
      { ...noHoa, livingAreaSqft: null, listPrice: 2_000_000 },
      { ...noHoa, addressLine1: "0 Main St" },
      { ...noHoa, city: "Gainesville", county: "Franklin" },
      { ...noHoa, city: "Cumming", county: "Forsyth", waterBodyName: "Lanier" },
    );
    expect(await keys(page("/areas/gainesville/no-hoa"))).toEqual(at(0));
    expect(await keys(page("/areas/lake-lanier/no-hoa"))).toEqual(at(9));
  });

  it("a school: the corridor's homes only, in any spelling, each once", async () => {
    await insert(
      // In three places (Gainesville, the lake, the county), listed once.
      { schools: { high: "Johnson" }, waterBodyName: "Lanier" },
      { schools: { high: " JOHNSON " } },
      { schools: { high: "Johnson" }, city: "Savannah", county: "Chatham" },
      { schools: { high: "Johnson" }, county: null },
      { schools: { high: "Other" } },
      { schools: {} },
      { schools: { middle: "Johnson" } },
    );
    expect(await keys(schoolFacet("johnson-high-school")!)).toEqual(at(0, 1));
  });

  it("Jackson and Jackson County are one school", async () => {
    const jackson = { city: "Braselton", county: "Jackson" };
    await insert(
      { ...jackson, schools: { high: "Jackson County" } },
      { ...jackson, schools: { high: "Jackson" } },
      { ...jackson, schools: { high: "Jackson" }, status: "pending" },
      { ...jackson, schools: { high: "East Jackson" } },
    );
    expect(await keys(schoolFacet("jackson-county-high-school")!)).toEqual(at(0, 1));
    const [total] = await getFacetTotals();
    expect(total).toMatchObject({
      path: "/schools/jackson-county-high-school",
      count: 2,
      places: [{ place: "braselton", count: 2 }],
    });
  });

  it("shows the newest 24 and counts them all", async () => {
    await insert(
      ...Array.from({ length: FACET_CARDS + 2 }, (_, i) => ({
        associationYN: false,
        listDate: `2026-09-${String(i + 1).padStart(2, "0")}`,
      })),
    );
    const { count, homes } = await getFacetHomes(featureFacet("gainesville", "no-hoa")!);
    expect(count).toBe(FACET_CARDS + 2);
    expect(homes).toHaveLength(FACET_CARDS);
    expect(homes[0].listDate).toBe("2026-09-26");
    expect(homes.at(-1)!.listDate).toBe("2026-09-03");
  });
});

describe("getFacetTotals", () => {
  it("counts each page's homes exactly as the page does", async () => {
    const towns: Over[] = [
      { city: "Gainesville", county: "Hall", waterBodyName: "Lake Lanier" },
      { city: "Flowery Branch", county: "Hall" },
      { city: "Oakwood", county: "Hall" },
      { city: "Buford", county: "Gwinnett" },
      { city: "Sugar Hill", county: "Gwinnett" },
      { city: "Hoschton", county: "Jackson" },
      { city: "Dacula", county: "Gwinnett" },
      { city: "Royston", county: "Franklin" },
    ];
    const schools = ["Johnson", "Jackson", "Jackson County", "Buford", "Other", "Winder-Barrow"];
    const homes = Array.from({ length: 96 }, (_, i): Over => {
      return {
        ...towns[i % towns.length],
        associationYN: [false, true, null][i % 3],
        primaryBedroomOnMain: [true, null, false, true][i % 4],
        lotSizeSqft: [ACRE, 5 * ACRE, 12 * ACRE, null, 9000][i % 5],
        schools: { high: schools[i % schools.length] },
        status: i % 7 === 0 ? "pending" : "active",
      };
    });
    await insert(...homes);
    const totals = new Map((await getFacetTotals()).map((t) => [t.path, t.count]));
    let listed = 0;
    for (const facet of facets) {
      const { count } = await getFacetHomes(facet);
      expect(totals.get(facet.path) ?? 0, facet.path).toBe(count);
      listed += count;
    }
    expect(listed).toBeGreaterThan(100);
    // Sugar Hill has 5-acre homes here, but no such page.
    expect(totals.has("/areas/sugar-hill/5-acres-plus")).toBe(false);
  });

  it("is dated by the last change to a home that is, or was, for sale on the page", async () => {
    const noHoa = { associationYN: false };
    const pending = new Date("2026-12-01T10:00:00Z");
    await insert(
      { ...noHoa, sourceModifiedAt: new Date("2026-11-01T10:00:00Z") },
      { ...noHoa, sourceModifiedAt: pending, status: "pending" },
      // Never on the page: no HOA answer, and an address the guides leave out.
      { sourceModifiedAt: new Date("2026-12-10T10:00:00Z") },
      {
        ...noHoa,
        addressLine1: "0 Main St",
        sourceModifiedAt: new Date("2026-12-11T10:00:00Z"),
      },
    );
    const totals = await getFacetTotals();
    const total = totals.find((t) => t.path === "/areas/gainesville/no-hoa");
    expect(total).toEqual({
      path: "/areas/gainesville/no-hoa",
      count: 1,
      lastModified: pending,
      places: [],
    });
  });
});

describe("the stored indexing state", () => {
  const GAINESVILLE = "/areas/gainesville/no-hoa";
  const HALL_COUNTY = "/areas/hall-county/no-hoa";
  const day = (n: number) => new Date(Date.UTC(2026, 11, 19 + n, 12));
  const stored = async () => (await readIndexStates([GAINESVILLE]))!.get(GAINESVILLE);
  const take = (ids: string[], status: string) =>
    db.execute(
      sql`update listings set status = ${status}::listing_status where id in (${sql.join(
        ids.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})`,
    );
  const threeHomes = () =>
    insert({ associationYN: false }, { associationYN: false }, { associationYN: false });

  it("records every page, and pings only those that became indexable", async () => {
    await threeHomes();
    expect(await refreshFacetIndex({ now: day(0) })).toEqual({ changed: facets.length });
    expect(await stored()).toEqual({ indexable: true, belowSince: null, lastCount: 3 });
    expect(pinged()).toEqual([GAINESVILLE, HALL_COUNTY]);
    expect((await getIndexedFacets(day(0))).map((i) => i.facet.path)).toEqual([
      GAINESVILLE,
      HALL_COUNTY,
    ]);
  });

  it("writes and pings nothing when nothing changed", async () => {
    await threeHomes();
    await refreshFacetIndex({ now: day(0) });
    ping.mockClear();
    expect(await refreshFacetIndex({ now: day(1) })).toEqual({ changed: 0 });
    expect(ping).not.toHaveBeenCalled();
  });

  it("keeps a page that dips for 14 days, then drops it, then restores it at once", async () => {
    const ids = await threeHomes();
    await refreshFacetIndex({ now: day(0) });
    await take(ids.slice(1), "pending");

    ping.mockClear();
    await refreshFacetIndex({ now: day(1) });
    expect(await stored()).toEqual({ indexable: true, belowSince: day(1), lastCount: 1 });
    expect(pinged()).toEqual([GAINESVILLE, HALL_COUNTY]);

    ping.mockClear();
    await refreshFacetIndex({ now: day(14) });
    expect(await stored()).toEqual({ indexable: true, belowSince: day(1), lastCount: 1 });
    expect(await isFacetIndexable(GAINESVILLE, 1, day(14))).toBe(true);
    expect(ping).not.toHaveBeenCalled();

    // A page view on day 15 (14 days below) already answers noindex, before the next refresh.
    expect(await isFacetIndexable(GAINESVILLE, 1, day(15))).toBe(false);
    await refreshFacetIndex({ now: day(15) });
    expect(await stored()).toMatchObject({ indexable: false, belowSince: day(1) });
    expect(pinged()).toEqual([GAINESVILLE, HALL_COUNTY]);
    expect(await getIndexedFacets(day(15))).toEqual([]);

    ping.mockClear();
    await take(ids, "active");
    await refreshFacetIndex({ now: day(16) });
    expect(await stored()).toEqual({ indexable: true, belowSince: null, lastCount: 3 });
    expect(pinged()).toEqual([GAINESVILLE, HALL_COUNTY]);
  });

  it("pings nothing when the state can't be saved, so a later run doesn't repeat it", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await threeHomes();
    await db.execute(
      sql`alter table facet_index_state add constraint read_only check (false) not valid`,
    );
    try {
      expect(await refreshFacetIndex({ now: day(0) })).toEqual({ changed: 0 });
      expect(ping).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledTimes(1);
    } finally {
      await db.execute(sql`alter table facet_index_state drop constraint read_only`);
      error.mockRestore();
    }
  });

  it("does nothing past its deadline", async () => {
    await threeHomes();
    expect(await refreshFacetIndex({ deadline: Date.now() - 1 })).toEqual({ changed: 0 });
    expect(await db.select().from(facetIndexState)).toEqual([]);
  });

  it("without the table (a preview before its migration): live counts decide, and nothing throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await threeHomes();
    await db.execute(sql`alter table facet_index_state rename to facet_index_state_away`);
    try {
      expect(await readIndexStates()).toBeNull();
      expect(await isFacetIndexable(GAINESVILLE, 3)).toBe(true);
      expect(await isFacetIndexable(GAINESVILLE, 2)).toBe(false);
      expect((await getIndexedFacets()).map((i) => i.facet.path)).toEqual([
        GAINESVILLE,
        HALL_COUNTY,
      ]);
      expect(await refreshFacetIndex()).toEqual({ changed: 0 });
      expect(ping).not.toHaveBeenCalled();
      // One line, however many pages load.
      expect(warn).toHaveBeenCalledTimes(1);
      expect(error).not.toHaveBeenCalled();
    } finally {
      await db.execute(sql`alter table facet_index_state_away rename to facet_index_state`);
      warn.mockRestore();
      error.mockRestore();
    }
  });
});
