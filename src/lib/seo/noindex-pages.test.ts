import { expect, it, vi } from "vitest";
import { generateMetadata } from "@/app/(site)/areas/[slug]/page";
import { metadata as placesMetadata } from "@/app/(site)/places/page";
import { areas } from "@/config/areas";
import { isCorridorSlug } from "@/config/corridor";
import { emptyStats } from "@/lib/areas/stats";

// The pages' data modules: stubbed so importing a page needs no database.
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/listings/cached", () => ({
  getCachedAreaGuide: async (slug: string) => {
    const area = areas.find((a) => a.slug === slug);
    return area ? { area, stats: emptyStats() } : null;
  },
  getCachedPlacesIndex: async () => [],
}));

const NOINDEX = { index: false, follow: true };

it("only the corridor's guides are indexable; the rest are noindex, follow", async () => {
  for (const { slug } of areas) {
    const { robots, alternates } = await generateMetadata({
      params: Promise.resolve({ slug }),
      searchParams: Promise.resolve({}),
    });
    expect(robots, slug).toEqual(isCorridorSlug(slug) ? undefined : NOINDEX);
    expect(alternates?.canonical, slug).toBe(`/areas/${slug}`);
  }
});

it("/places is noindex, follow", () => {
  expect(placesMetadata.robots).toEqual(NOINDEX);
});
