import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_LISTING_INDEXING,
  listingIndexingMode,
  listingRobots,
  type IndexableListing,
} from "./indexing";

describe("listingIndexingMode", () => {
  afterEach(() => vi.restoreAllMocks());

  it("defaults to area when unset or empty", () => {
    expect(DEFAULT_LISTING_INDEXING).toBe("area");
    expect(listingIndexingMode({})).toBe("area");
    expect(listingIndexingMode({ LISTINGS_INDEXING: "" })).toBe("area");
    expect(listingIndexingMode({ LISTINGS_INDEXING: "  " })).toBe("area");
  });

  it("reads none and area, in any case and with spaces", () => {
    expect(listingIndexingMode({ LISTINGS_INDEXING: "none" })).toBe("none");
    expect(listingIndexingMode({ LISTINGS_INDEXING: "area" })).toBe("area");
    expect(listingIndexingMode({ LISTINGS_INDEXING: " NONE " })).toBe("none");
    expect(listingIndexingMode({ LISTINGS_INDEXING: "Area" })).toBe("area");
  });

  it("fails safe: any other value indexes no listings, with one warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(listingIndexingMode({ LISTINGS_INDEXING: "all" })).toBe("none");
    expect(listingIndexingMode({ LISTINGS_INDEXING: "statewide" })).toBe("none");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("reads process.env by default", () => {
    vi.stubEnv("LISTINGS_INDEXING", "none");
    expect(listingIndexingMode()).toBe("none");
    vi.unstubAllEnvs();
  });
});

describe("listingRobots", () => {
  const listing = (over: Partial<IndexableListing> = {}): IndexableListing => ({
    state: "GA",
    city: "Gainesville",
    county: "Hall",
    neighborhood: null,
    waterBodyName: null,
    status: "active",
    removedAt: null,
    ...over,
  });
  const noindex = { index: false, follow: true };

  it("indexes a live listing in the corridor", () => {
    expect(listingRobots(listing(), "area")).toBeUndefined();
    // By the county alone, the lake alone, and Hoschton as Braselton.
    expect(listingRobots(listing({ city: "Lula" }), "area")).toBeUndefined();
    expect(
      listingRobots(
        listing({ city: "Cumming", county: "Forsyth", waterBodyName: "Lanier" }),
        "area",
      ),
    ).toBeUndefined();
    expect(listingRobots(listing({ city: "Hoschton", county: "Jackson" }), "area")).toBeUndefined();
  });

  it("noindexes every other listing, the firm's own included, but follows its links", () => {
    for (const [city, county] of [
      ["Royston", "Franklin"],
      ["Lavonia", "Franklin"],
      ["Hartwell", "Hart"],
      ["Jefferson", "Jackson"],
      ["Savannah", "Chatham"],
    ]) {
      const l = { ...listing({ city, county }), isCompanyListing: true };
      expect(listingRobots(l, "area"), city).toEqual(noindex);
    }
    // No county: it can't be placed, so it's outside.
    expect(listingRobots(listing({ county: null }), "area")).toEqual(noindex);
    // A same-name county in another state.
    expect(listingRobots(listing({ state: "FL" }), "area")).toEqual(noindex);
  });

  it("noindexes sold and removed listings in the corridor", () => {
    expect(listingRobots(listing({ status: "closed" }), "area")).toEqual(noindex);
    expect(listingRobots(listing({ removedAt: new Date() }), "area")).toEqual(noindex);
  });

  it('noindexes every listing in "none" mode', () => {
    expect(listingRobots(listing(), "none")).toEqual(noindex);
  });
});
