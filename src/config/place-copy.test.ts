import { describe, expect, it } from "vitest";
import { CORRIDOR_SLUGS, type CorridorSlug, namesUnpromotedPlace } from "./corridor";
import { hubCopy } from "./hub-copy";
import approved from "./place-copy.fixture.json";
import { SELL_CTA, SELL_STEPS, sellCopy } from "./sell-copy";

// The approved Step 8 and Step 9 copy, next to the modules that render it.
// place-copy.fixture.json is the spec's own text for the 9 hubs and 9 seller pages.

const UPDATED = new Date("2026-12-19T19:45:00Z");
const fill = (template: string, count: string, median = "$425,000") =>
  template
    .replace("{count}", count)
    .replace("{medianListPrice}", median)
    .replace("{refreshDate}", "Dec 19, 2026");

describe("the hubs", () => {
  it("are the nine corridor places", () => {
    expect(new Set(approved.hubs.map((h) => h.slug))).toEqual(new Set(CORRIDOR_SLUGS));
  });

  it.each(approved.hubs)("$slug: every word as approved", (spec) => {
    const copy = hubCopy(spec.slug as CorridorSlug);
    expect(copy.title).toBe(spec.title);
    expect(copy.description).toBe(spec.description);
    expect(copy.featureIntro).toBe(spec.featureIntro);
    expect(copy.nearby).toEqual(spec.nearby);
    expect(copy.sell).toEqual(spec.sell);
    // Plural for any count but one, 0 included.
    for (const [count, shown] of [
      [0, "0"],
      [2, "2"],
      [1288, "1,288"],
    ] as const) {
      expect(copy.h1(count)).toBe(fill(spec.h1[0], shown));
      expect(copy.answer(count, UPDATED)).toBe(fill(spec.answer[0], shown));
    }
    expect(copy.h1(1)).toBe(fill(spec.h1[1], "1"));
    expect(copy.answer(1, UPDATED)).toBe(fill(spec.answer[1], "1"));
  });

  it("titles fit: Flowery Branch and Lake Lanier in 56 characters, the rest in 60", () => {
    for (const slug of CORRIDOR_SLUGS) {
      const { title, description } = hubCopy(slug);
      const max = slug === "flowery-branch" || slug === "lake-lanier" ? 56 : 60;
      expect(title.length, title).toBeLessThanOrEqual(max);
      expect(description.length, description).toBeLessThanOrEqual(155);
    }
  });

  it("leave out the refresh date when it isn't known", () => {
    expect(hubCopy("buford").answer(3, null)).toContain(
      "shows 3 active homes for sale in Buford, GA, and you can call (706) 246-0053",
    );
  });
});

describe("the seller pages", () => {
  it("are the nine corridor places", () => {
    expect(new Set(approved.sells.map((s) => s.slug))).toEqual(new Set(CORRIDOR_SLUGS));
  });

  it.each(approved.sells)("$slug: every word as approved", (spec) => {
    const copy = sellCopy(spec.slug as CorridorSlug);
    expect(copy.title).toBe(spec.title);
    expect(copy.description).toBe(spec.description);
    expect(copy.h1).toBe(spec.h1);
    expect(copy.newest).toEqual({ heading: spec.newestHeading, intro: spec.newestIntro });
    expect(copy.worth.heading).toBe(spec.worthHeading);
    expect(copy.hub).toEqual(spec.hub);
    expect(copy.nearby).toEqual(spec.nearby);
    expect(SELL_CTA).toBe(spec.cta);
    const figures = { medianListPrice: 425_000, updated: UPDATED };
    expect(copy.answer({ count: 1288, ...figures })).toBe(fill(spec.answer[0], "1,288"));
    expect(copy.answer({ count: 1, ...figures })).toBe(fill(spec.answer[1], "1"));
  });

  it("with nothing for sale: no median list price, no blank, no listings to compare with", () => {
    for (const slug of CORRIDOR_SLUGS) {
      const text = sellCopy(slug).answer({ count: 0, medianListPrice: null, updated: UPDATED });
      expect(text).toContain("there are 0 active homes for sale there, updated Dec 19, 2026, and");
      expect(text).toContain("compare your home with recent comparable sales");
      expect(text).not.toMatch(/median|\$|NaN|null|undefined|those listings| {2}/);
    }
  });

  it("say more about a home's worth only on Lake Lanier", () => {
    for (const slug of CORRIDOR_SLUGS) {
      expect(sellCopy(slug).worth.body.includes("dock permits"), slug).toBe(slug === "lake-lanier");
    }
  });
});

it("no hub or seller page names Royston, Franklin County or another phone number", () => {
  for (const slug of CORRIDOR_SLUGS) {
    const sell = sellCopy(slug);
    const text = JSON.stringify([
      hubCopy(slug),
      hubCopy(slug).answer(3, UPDATED),
      sell,
      sell.answer({ count: 3, medianListPrice: 1, updated: UPDATED }),
      SELL_STEPS,
      SELL_CTA,
    ]);
    expect(namesUnpromotedPlace(text), slug).toBe(false);
    expect(text).not.toMatch(/royston|franklin/i);
    expect(new Set(text.match(/\(\d{3}\) \d{3}-\d{4}/g))).toEqual(new Set(["(706) 246-0053"]));
  }
});
