import { describe, expect, it } from "vitest";
import {
  LISTING_SITEMAP_CHUNK_SIZE,
  listingSitemapEntries,
  listingSitemapIds,
  listingSitemapUrl,
} from "./sitemap-chunks";

describe("listingSitemapEntries", () => {
  it("uses the MLS modification time as lastmod, and omits it when unknown", () => {
    const modified = new Date("2026-10-20T14:03:00Z");
    expect(
      listingSitemapEntries("https://example.com", [
        { slug: "12-main-st-royston-ga-1", sourceModifiedAt: modified },
        { slug: "4-oak-ln-hartwell-ga-2", sourceModifiedAt: null },
      ]),
    ).toEqual([
      {
        url: "https://example.com/homes/12-main-st-royston-ga-1",
        lastModified: modified,
        changeFrequency: "daily",
        priority: 0.8,
      },
      {
        url: "https://example.com/homes/4-oak-ln-hartwell-ga-2",
        changeFrequency: "daily",
        priority: 0.8,
      },
    ]);
  });
});

describe("listing sitemap chunks", () => {
  it("are a fixed set of files of 10,000 URLs", () => {
    expect(LISTING_SITEMAP_CHUNK_SIZE).toBe(10_000);
    expect(listingSitemapIds()).toEqual(Array.from({ length: 12 }, (_, id) => ({ id })));
  });

  it("live at /homes/sitemap/<id>.xml", () => {
    expect(listingSitemapUrl("https://example.com", 3)).toBe(
      "https://example.com/homes/sitemap/3.xml",
    );
  });
});
