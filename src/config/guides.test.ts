import { describe, expect, it } from "vitest";
import { guideDescription, guideQuestions, resolveGuide } from "@/lib/guides/resolve";
import { blockLines, plainText, spans } from "@/lib/guides/text";
import { isCorridorSlug } from "./corridor";
import { facetAt, facets } from "./facets";
import { findGuide, type Guide, guides, guidesIndex } from "./guides";

// The approved Step 10 copy (src/config/guides.ts) and the rules it was approved under.

const APPROVED = [
  {
    slug: "primary-on-main-hall-county",
    title: "Primary on Main Homes in Hall County, GA: Buyer Guide",
    h1: 'What Does "Primary on Main" Mean, and How Do You Find These Homes in Hall County?',
    description:
      "What primary on main means, including two-story homes with a main-level primary suite, in Hall County, GA. Call Adams Realty (706) 246-0053.",
  },
  {
    slug: "no-hoa-homes-hall-county",
    title: "Buying a Home With No HOA in Hall County, GA | Adams Realty",
    h1: "Buying a Home Without an HOA in Hall County, GA",
    description:
      "Finding homes listed as having no HOA in Hall County, GA, and what to check about covenants before closing. Call Adams Realty (706) 246-0053.",
  },
  {
    slug: "acreage-homes-septic-well-hall-county",
    title: "Acreage Homes in Hall County, GA: Septic and Well Guide",
    h1: "Buying an Acreage Home in Hall County, GA: Septic and Well Questions to Ask",
    description:
      "Acreage basics in Hall County, GA, including septic and well questions to ask before you buy a home on land. Call Adams Realty (706) 246-0053.",
  },
  {
    slug: "hall-gwinnett-school-attendance-zones",
    title: "School Attendance Zones in Hall and Gwinnett County, GA",
    h1: "How School Attendance Zones Work in Hall County and Along I-985 and I-85",
    description:
      "How school attendance zones work in Hall and Gwinnett counties and along I-985 and I-85, with official district links. Call Adams Realty (706) 246-0053.",
  },
  {
    slug: "lake-lanier-shoreline-dock-permits",
    title: "Lake Lanier Shoreline and Dock Permits: Buyer Basics",
    h1: "Lake Lanier Shoreline and Dock Permit Basics for Buyers",
    description:
      "Lake Lanier shoreline and dock permit basics under the U.S. Army Corps of Engineers Shoreline Management Plan. Call Adams Realty (706) 246-0053.",
  },
  {
    slug: "hall-county-vs-gwinnett-property-taxes",
    title: "Hall County vs Gwinnett County Property Taxes: Basics",
    h1: "Hall County vs Gwinnett County Property Taxes: What Buyers Should Know",
    description:
      "How Georgia property taxes work in Hall and Gwinnett counties: the 40% assessment, homestead exemptions and millage. Call Adams Realty (706) 246-0053.",
  },
];

/** The guide's text as a reader sees it. */
const textOf = (g: Guide) =>
  [
    g.h1,
    g.answer,
    g.intro ?? "",
    ...g.sections.flatMap((s) => [s.heading, ...s.blocks.flatMap(blockLines)]),
    ...g.notes.map((n) => n.text),
    g.cta.heading,
    g.cta.body,
  ].join("\n");

/** Every link: in lists, and inside text. */
const hrefsOf = (g: Guide) => [...JSON.stringify(g).matchAll(/"href":"([^"]+)"/g)].map((m) => m[1]);
const inlineHrefsOf = (g: Guide) =>
  g.sections.flatMap((s) =>
    s.blocks.flatMap((b) =>
      ("p" in b ? [b.p] : "ul" in b ? b.ul : "table" in b ? b.table.rows.flat() : []).flatMap((t) =>
        spans(t).flatMap((x) => x.href ?? []),
      ),
    ),
  );

const everyFacet = new Set(facets.map((f) => f.path));

describe("the guides", () => {
  it("have the approved titles, H1s and descriptions, within length", () => {
    expect(
      guides.map((g) => ({
        slug: g.slug,
        title: g.title,
        h1: g.h1,
        description: guideDescription(g),
      })),
    ).toEqual(APPROVED);
    for (const { title, description } of [
      ...APPROVED,
      { title: guidesIndex.title, description: guidesIndex.description },
    ]) {
      expect(title.length, title).toBeLessThanOrEqual(60);
      expect(description.length, description).toBeLessThanOrEqual(155);
    }
  });

  it.each(guides)("$slug: opens with a 40 to 60 word answer naming the firm and number", (g) => {
    const words = g.answer.split(/\s+/).length;
    expect(words).toBeGreaterThanOrEqual(40);
    expect(words).toBeLessThanOrEqual(60);
    expect(g.answer).toContain("Adams Realty");
    expect(g.answer).toContain("(706) 246-0053");
    expect(g.cta.body).toContain("(706) 246-0053");
  });

  it.each(guides)("$slug: names no other number, Royston or Franklin County", (g) => {
    const all = JSON.stringify(g);
    expect(all).not.toMatch(/royston|franklin/i);
    expect(new Set(all.match(/\(\d{3}\) \d{3}-\d{4}/g))).toEqual(new Set(["(706) 246-0053"]));
  });

  it.each(guides)("$slug: links real pages of ours, and other sites over https", (g) => {
    for (const href of [...hrefsOf(g), ...inlineHrefsOf(g)]) {
      if (!href.startsWith("/")) {
        expect(new URL(href).protocol, href).toBe("https:");
        continue;
      }
      const place = /^\/(?:areas|sell)\/([^/]+)$/.exec(href)?.[1];
      expect(place ? isCorridorSlug(place) : !!facetAt(href), href).toBe(true);
    }
    // Links inside text can't be dropped, so none goes to a page that may stop being indexed.
    expect(inlineHrefsOf(g).filter((h) => facetAt(h))).toEqual([]);
  });

  it("the property-tax guide gives no millage rate", () => {
    const text = textOf(findGuide("hall-county-vs-gwinnett-property-taxes")!);
    expect(text).toContain("This guide does not list millage rates");
    expect(text).not.toMatch(/\d+(\.\d+)?\s*(mills?\b|millage)/i);
    // The only figures: the 40% assessment of 100% of value, and what a mill is.
    expect(new Set(text.replaceAll("(706) 246-0053", "").match(/\$?\d[\d,.]*%?/g))).toEqual(
      new Set(["40%", "100%", "$1", "$1,000"]),
    );
  });

  it('only the primary-on-main guide says "one-level living", to tell single-story homes apart', () => {
    const uses = guides.flatMap((g) =>
      g.sections.flatMap((s) =>
        s.blocks
          .flatMap(blockLines)
          .filter((line) => /one-level/i.test(line))
          .map((line) => ({ slug: g.slug, heading: s.heading, line })),
      ),
    );
    expect(uses).toHaveLength(1);
    expect(uses[0].slug).toBe("primary-on-main-hall-county");
    expect(uses[0].heading).toBe("Does primary on main mean the home is single-story?");
    expect(uses[0].line).toContain("two-story homes");
    for (const g of guides) {
      const rest = [g.title, g.h1, g.summary, g.answer, g.intro, ...g.notes.map((n) => n.text)];
      expect(rest.join(" "), g.slug).not.toMatch(/one-level/i);
    }
  });

  it("the school guide keeps the Forsyth and Dawson County schools", () => {
    expect(hrefsOf(findGuide("hall-gwinnett-school-attendance-zones")!)).toEqual(
      expect.arrayContaining([
        "/schools/east-forsyth-high-school",
        "/schools/forsyth-central-high-school",
        "/schools/north-forsyth-high-school",
        "/schools/south-forsyth-high-school",
        "/schools/dawson-high-school",
      ]),
    );
  });
});

describe("resolveGuide", () => {
  it("changes nothing while every facet page may be indexed", () => {
    for (const g of guides) expect(resolveGuide(g, everyFacet), g.slug).toEqual(g);
  });

  it("drops the links to pages that may not be, and keeps the rest", () => {
    const g = findGuide("no-hoa-homes-hall-county")!;
    const kept = resolveGuide(g, new Set(["/areas/buford/no-hoa"]));
    expect(hrefsOf(kept)).toEqual(["/areas/buford/no-hoa", "/areas/hall-county"]);
    expect(kept.sections.map((s) => s.heading)).toEqual(g.sections.map((s) => s.heading));
  });

  it("drops an emptied group, and the line introducing a list with nothing left", () => {
    const g = findGuide("hall-gwinnett-school-attendance-zones")!;
    const section = (indexed: string[]) =>
      resolveGuide(g, new Set(indexed)).sections.find((s) => s.heading.startsWith("How do I find"))!
        .blocks;
    const some = section(["/schools/buford-high-school"]);
    expect(some[1]).toEqual({
      groups: [
        {
          label: "Buford",
          links: [
            {
              href: "/schools/buford-high-school",
              label: "Buford High School attendance zone",
            },
          ],
        },
      ],
    });
    const none = section([]);
    expect(none).toHaveLength(1);
    expect(none.flatMap(blockLines)[0]).toMatch(/^Area hubs: Hall County, GA homes for sale/);
  });

  it("shows the Lake Lanier note only beside a Lake Lanier link", () => {
    const ids = (slug: string, indexed: string[]) =>
      resolveGuide(findGuide(slug)!, new Set(indexed)).notes.map((n) => n.id);
    expect(ids("no-hoa-homes-hall-county", [])).toEqual(["hoa"]);
    expect(ids("no-hoa-homes-hall-county", ["/areas/lake-lanier/no-hoa"])).toEqual(["hoa", "lake"]);
    // It links the lake's hub, which is always indexed.
    expect(ids("lake-lanier-shoreline-dock-permits", [])).toEqual(["lake", "general"]);
  });

  it("leaves every guide with questions, none of them unanswered", () => {
    for (const g of guides) {
      const questions = guideQuestions(resolveGuide(g, new Set()));
      expect(questions.length, g.slug).toBeGreaterThanOrEqual(5);
      for (const { question, answer } of questions) {
        expect(question).toMatch(/\?$/);
        expect(answer.length, question).toBeGreaterThan(40);
        expect(answer, question).not.toMatch(/\]\(|\*\*|:$/);
      }
    }
  });
});

describe("spans", () => {
  it("splits bold and links out of text", () => {
    const text = "**Access.** See [the county](https://example.com/a) or [ours](/sell).";
    expect(spans(text)).toEqual([
      { text: "Access.", bold: true },
      { text: " See " },
      { text: "the county", href: "https://example.com/a" },
      { text: " or " },
      { text: "ours", href: "/sell" },
      { text: "." },
    ]);
    expect(plainText(text)).toBe("Access. See the county or ours.");
  });
});
