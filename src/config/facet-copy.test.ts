import { describe, expect, it } from "vitest";
import { facetCopy } from "./facet-copy";
import approved from "./facet-copy.fixture.json";
import { facetAt, facets, type Facet } from "./facets";

// The approved Step 4 copy, next to the module that renders it. facet-copy.fixture.json is the
// spec's own table of the 59 pages; ANSWERS and NOTES are its templates, as written there.

const UPDATED = new Date("2026-12-19T19:45:00Z");
const COUNTS = [0, 1, 2, 3, 331, 1204];
const words = (s: string) => s.split(/\s+/).length;
const shown = (n: number) => n.toLocaleString("en-US");

const acreAnswers = (n: string): [string, string] => [
  `Adams Realty shows {count} active homes for sale {where} {on} ${n} or more, updated {date}, and you can call (706) 246-0053 to ask about any of them. If you want homes with land, every listing below shows a lot of at least ${n}, based on the lot size in the Georgia MLS feed.`,
  `Adams Realty shows {count} active home for sale {where} {on} ${n} or more, updated {date}, and you can call (706) 246-0053 to ask about it. If you want a home with land, this listing shows a lot of at least ${n}, based on the lot size in the Georgia MLS feed.`,
];
const ANSWERS: Record<string, [plural: string, singular: string]> = {
  "primary-on-main": [
    'Adams Realty shows {count} active homes for sale {where} with the primary bedroom on the main level, updated {date}, and you can call (706) 246-0053 to ask about any of them. Every home below is marked by the Georgia MLS feed as having the primary bedroom on the main level, often called "master on main."',
    'Adams Realty shows {count} active home for sale {where} with the primary bedroom on the main level, updated {date}, and you can call (706) 246-0053 to ask about it. The home below is marked by the Georgia MLS feed as having the primary bedroom on the main level, often called "master on main."',
  ],
  "no-hoa": [
    "Adams Realty shows {count} active homes for sale {where} listed as having no HOA, updated {date}, and you can call (706) 246-0053 to ask about any of them. Every home below is listed as having no HOA, sometimes called HOA-free. Listings with no HOA information are left out, so confirm HOA status before you buy.",
    "Adams Realty shows {count} active home for sale {where} listed as having no HOA, updated {date}, and you can call (706) 246-0053 to ask about it. This home is listed as having no HOA, sometimes called HOA-free. Listings with no HOA information are left out, so confirm HOA status before you buy.",
  ],
  "1-acre-plus": acreAnswers("1 acre"),
  "5-acres-plus": acreAnswers("5 acres"),
  "10-acres-plus": acreAnswers("10 acres"),
  school: [
    "Adams Realty shows {count} active homes for sale zoned for {school}, updated {date}, and you can call (706) 246-0053 to ask about any of them. Every home below is in the {school} attendance zone, per its Georgia MLS listing. Zones can change, so confirm with the school district.",
    "Adams Realty shows {count} active home for sale zoned for {school}, updated {date}, and you can call (706) 246-0053 to ask about it. The home below is in the {school} attendance zone, per its Georgia MLS listing. Zones can change, so confirm with the school district.",
  ],
};
const PLACES: Record<string, string> = {
  gainesville: "in Gainesville, GA",
  "flowery-branch": "in Flowery Branch, GA",
  oakwood: "in Oakwood, GA",
  buford: "in Buford, GA",
  "sugar-hill": "in Sugar Hill, GA",
  braselton: "in Braselton, GA",
  dacula: "in Dacula, GA",
  "lake-lanier": "on Lake Lanier",
  "hall-county": "in Hall County, GA",
};

function approvedAnswer(facet: Facet, count: number): string {
  const [plural, singular] = ANSWERS[facet.kind === "school" ? "school" : facet.feature];
  const filled = (count === 1 ? singular : plural)
    .replace("{count}", shown(count))
    .replace("{date}", "Dec 19, 2026");
  return facet.kind === "school"
    ? filled.replaceAll("{school}", facet.name)
    : filled
        .replace("{where}", PLACES[facet.place])
        .replace("{on}", facet.place === "lake-lanier" ? "with" : "on");
}

/** Everything a page says, at these counts. */
function everything(facet: Facet): string[] {
  const c = facetCopy(facet);
  return [
    c.title,
    c.name,
    c.description,
    c.label,
    c.crumb,
    c.about.heading,
    c.about.body,
    ...c.notes.map((n) => n.text),
    ...COUNTS.flatMap((n) => [c.h1(n), c.answer(n, UPDATED), c.answer(n, null)]),
  ];
}

describe.each(approved)("$path", ({ path, title, h1, description, answerWords }) => {
  const facet = facetAt(path)!;
  const copy = facetCopy(facet);

  it("has the approved title and description, the same at any count", () => {
    expect(copy.title).toBe(title);
    expect(`${copy.name} | Adams Realty`).toBe(title);
    expect(copy.title.length).toBeLessThanOrEqual(60);
    expect(copy.description).toBe(description);
    expect(copy.description.length).toBeLessThanOrEqual(155);
    expect(copy.description).toMatch(/Call Adams Realty \(706\) 246-0053\.$/);
  });

  it("has the approved H1, singular for one home only", () => {
    for (const n of COUNTS) {
      const expected = h1.replace("{count}", shown(n));
      expect(copy.h1(n)).toBe(n === 1 ? expected.replace(/\bHomes\b/, "Home") : expected);
    }
  });

  it("has the approved answer, singular for one home only, in 40 to 60 words", () => {
    for (const n of COUNTS) expect(copy.answer(n, UPDATED)).toBe(approvedAnswer(facet, n));
    expect(words(copy.answer(331, UPDATED))).toBe(answerWords[0]);
    expect(words(copy.answer(1, UPDATED))).toBe(answerWords[1]);
    for (const n of COUNTS) expect(words(copy.answer(n, null))).toBeGreaterThanOrEqual(40);
  });
});

describe("the answer's refresh date", () => {
  const { answer } = facetCopy(facetAt("/areas/buford/no-hoa")!);

  it("is the feed's own, in Eastern time", () => {
    expect(answer(5, new Date("2027-01-02T03:30:00Z"))).toContain(", updated Jan 1, 2027, and");
  });

  it("is left out, not made up, before the first sync", () => {
    expect(answer(5, null)).toMatch(
      /^Adams Realty shows 5 active homes for sale in Buford, GA listed as having no HOA, and you can call \(706\) 246-0053 to ask about any of them\. /,
    );
  });
});

describe("the notes under the answer", () => {
  const pagesWith = (id: string) =>
    facets.filter((f) => facetCopy(f).notes.some((n) => n.id === id)).map((f) => f.path);

  it("are on the pages they are about", () => {
    const paths = facets.map((f) => f.path);
    expect(pagesWith("hoa")).toEqual(paths.filter((p) => p.endsWith("/no-hoa")));
    expect(pagesWith("lake")).toEqual(paths.filter((p) => p.startsWith("/areas/lake-lanier/")));
    expect(pagesWith("lake")).toHaveLength(4);
    expect(pagesWith("braselton")).toEqual(paths.filter((p) => p.startsWith("/areas/braselton/")));
    expect(pagesWith("braselton")).toHaveLength(4);
    expect(pagesWith("school-zone")).toEqual(paths.filter((p) => p.startsWith("/schools/")));
    expect(pagesWith("school-zone")).toHaveLength(23);
  });

  it("say what was approved", () => {
    const text = (path: string) => facetCopy(facetAt(path)!).notes.map((n) => n.text);
    expect(text("/areas/lake-lanier/no-hoa")).toEqual([
      "HOA information comes from the listing as entered in Georgia MLS. This page shows only homes listed as having no HOA. Listings where the HOA field is blank or not listed are treated as unknown and are left out, so a home missing from this page is not necessarily in an HOA. HOA status, rules and fees can change. Please confirm HOA status and any fees for a specific home with Adams Realty or the listing firm before you make an offer.",
      "This Lake Lanier list is built from listings the MLS marks on Lake Lanier, using the lake field and lake-named neighborhoods, across Hall, Forsyth, Dawson, Gwinnett and Lumpkin counties. It is not limited to waterfront homes, so check each listing's details for water frontage or dock information.",
    ]);
    expect(text("/areas/braselton/1-acre-plus")).toEqual([
      "Braselton listings here include homes the MLS places in Braselton or Hoschton.",
    ]);
    expect(text("/schools/dawson-high-school")).toEqual([
      "School attendance zones come from the high school field on each Georgia MLS listing. That field can be incomplete, and zones can change. Before you buy, please verify the assigned schools for any home directly with the school district.",
    ]);
  });
});

describe("the block below the cards", () => {
  const about = (path: string) => facetCopy(facetAt(path)!).about;

  it("says what was approved", () => {
    const LOT =
      "Lot size comes from the Georgia MLS feed, and listings with no lot size recorded are left out.";
    expect(about("/areas/buford/primary-on-main")).toEqual({
      heading: "About primary on main homes",
      body: 'These are homes where the primary bedroom is on the main level. Listings and buyers use several names for the same layout: "master on main," "primary bedroom on main," or "main-level primary suite." A listing is included here only when the Georgia MLS feed marks it that way. If a listing you like is not marked, call Adams Realty at (706) 246-0053 and we can check the layout with you.',
    });
    expect(about("/areas/buford/no-hoa")).toEqual({
      heading: "About homes listed as having no HOA",
      body: 'Homes with no homeowners association are often described as "HOA-free," "no HOA," or "without an HOA." This page shows only homes listed as having no HOA in Georgia MLS. A listing with no HOA answer recorded is treated as unknown and is not shown here, so a home that is not on this page is not necessarily in an HOA.',
    });
    expect(about("/areas/hall-county/1-acre-plus")).toEqual({
      heading: "About homes on 1 acre or more",
      body: `Buyers looking for homes with land often search by lot size. This page shows homes on 1 acre or more, which includes every home on the 5+ acre and 10+ acre pages for the same area. ${LOT}`,
    });
    expect(about("/areas/hall-county/5-acres-plus")).toEqual({
      heading: "About homes on 5 acres or more",
      body: `If you want more land, these are homes with land of 5 acres or more, sometimes called acreage homes or small farms. ${LOT}`,
    });
    expect(about("/areas/hall-county/10-acres-plus")).toEqual({
      heading: "About homes on 10 acres or more",
      body: `These are homes with land of 10 acres or more, sometimes called acreage homes, larger tracts, or farms. ${LOT}`,
    });
    expect(about("/schools/buford-high-school")).toEqual({
      heading: "About the Buford High School attendance zone",
      body: 'The homes on this page are listed in the Buford High School attendance zone, meaning the high school recorded on each Georgia MLS listing is Buford High School. You may also see this described as "homes zoned for Buford High School" or "homes in the Buford High School zone." Each listing shows its school fields as the listing agent entered them.',
    });
  });
});

describe("every page's copy", () => {
  it('never says "one-level living", Royston or Franklin, or another phone number', () => {
    for (const facet of facets) {
      for (const text of everything(facet)) {
        expect(text).not.toMatch(/one-level|royston|franklin/i);
        expect(text).not.toContain("572-3287");
        expect(text.match(/\(\d{3}\) \d{3}-\d{4}/g) ?? []).toSatisfy((phones: string[]) =>
          phones.every((p) => p === "(706) 246-0053"),
        );
        expect(text).not.toMatch(/undefined|null|\{|\}/);
      }
    }
  });

  it("labels each place's pages differently", () => {
    expect(facetCopy(facetAt("/areas/hall-county/1-acre-plus")!).label).toBe("Homes on 1+ acre");
    expect(facetCopy(facetAt("/areas/hall-county/5-acres-plus")!).label).toBe("Homes on 5+ acres");
    expect(facetCopy(facetAt("/areas/hall-county/10-acres-plus")!).label).toBe(
      "Homes on 10+ acres",
    );
    expect(facetCopy(facetAt("/schools/west-hall-high-school")!).label).toBe(
      "West Hall High School attendance zone",
    );
  });
});
