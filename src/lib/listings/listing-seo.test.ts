import { describe, expect, it } from "vitest";
import { formatStreet } from "@/lib/format";
import {
  LISTING_TITLE_MAX,
  listingBreadcrumbJsonLd,
  listingBreadcrumbs,
  listingDescription,
  listingJsonLd,
  listingTitle,
  type ListingBreadcrumbInput,
  type ListingJsonLdInput,
  type ListingSeoInput,
} from "./listing-seo";

const home: ListingSeoInput = {
  addressLine1: "12 Oak St",
  unitNumber: null,
  hideAddress: false,
  city: "Royston",
  state: "GA",
  postalCode: "30662",
  listPrice: 250000,
  bedrooms: 3,
  bathrooms: 2.5,
  livingAreaSqft: 1850,
  propertyType: "single_family",
  description: null,
};

const base = "https://adamsrealtyga.com";

describe("listingTitle", () => {
  it("is street, city, state ZIP – price | brand when it fits", () => {
    expect(listingTitle(home)).toBe("12 Oak St, Royston, GA 30662 – $250,000 | Adams Realty");
  });

  it("uses an en dash with spaces around it", () => {
    expect(listingTitle(home)).toContain(" – ");
    expect(listingTitle(home)).not.toContain(" - ");
  });

  it("writes Georgia as GA", () => {
    expect(listingTitle({ ...home, state: "Georgia" })).toBe(listingTitle(home));
  });

  it("drops the brand first when too long", () => {
    const t = listingTitle({
      ...home,
      addressLine1: "1161 Rose Terrace Circle",
      city: "Loganville",
      postalCode: "30052",
      listPrice: 350000,
    });
    expect(t).toBe("1161 Rose Terrace Circle, Loganville, GA 30052 – $350,000");
    expect(t.length).toBeLessThanOrEqual(LISTING_TITLE_MAX);
  });

  it("then drops the ZIP", () => {
    const t = listingTitle({
      ...home,
      addressLine1: "4520 Lake Hartwell Shores Parkway",
      city: "Hartwell",
      postalCode: "30643",
      listPrice: 1250000,
    });
    expect(t).toBe("4520 Lake Hartwell Shores Parkway, Hartwell, GA – $1,250,000");
    expect(t.length).toBeLessThanOrEqual(LISTING_TITLE_MAX);
  });

  it("keeps a title still too long whole rather than cutting words", () => {
    const street = "10450 Old Federal Road Northeast Extension Spur";
    const t = listingTitle({ ...home, addressLine1: street, city: "Flowery Branch" });
    expect(t).toBe(`${street}, Flowery Branch, GA – $250,000`);
    expect(t.length).toBeGreaterThan(LISTING_TITLE_MAX);
  });

  it("omits a missing ZIP", () => {
    expect(listingTitle({ ...home, postalCode: "" })).toBe(
      "12 Oak St, Royston, GA – $250,000 | Adams Realty",
    );
    expect(listingTitle({ ...home, postalCode: null })).toBe(
      "12 Oak St, Royston, GA – $250,000 | Adams Realty",
    );
  });

  it("uses the heading's text for a hidden address", () => {
    const t = listingTitle({ ...home, hideAddress: true });
    expect(t).toBe("Address withheld by seller, Royston, GA 30662 – $250,000");
    expect(t).not.toContain("12 Oak St");
  });
});

describe("listingDescription", () => {
  it("keeps remarks of 70 characters or more", () => {
    const remarks = "Charming brick ranch on a quiet street with a big fenced yard and a new roof.";
    expect(remarks.length).toBeGreaterThanOrEqual(70);
    expect(listingDescription({ ...home, description: `  ${remarks}  ` })).toBe(remarks);
  });

  it("builds one from the facts when remarks are short", () => {
    expect(listingDescription({ ...home, description: "Great home!" })).toBe(
      "3 bed, 2.5 bath single-family home in Royston, GA – 1,850 sq ft, listed at $250,000.",
    );
  });

  it("builds one when there are no remarks", () => {
    expect(listingDescription({ ...home, propertyType: "condo", bathrooms: 2 })).toBe(
      "3 bed, 2 bath condo in Royston, GA – 1,850 sq ft, listed at $250,000.",
    );
  });

  it("counts remarks after redacting access codes", () => {
    const d = listingDescription({ ...home, description: "Lockbox code 1234. Call first." });
    expect(d).not.toContain("1234");
  });

  it("drops only the missing facts and capitalises the start", () => {
    expect(listingDescription({ ...home, bedrooms: null })).toBe(
      "2.5 bath single-family home in Royston, GA – 1,850 sq ft, listed at $250,000.",
    );
    expect(listingDescription({ ...home, bathrooms: null })).toBe(
      "3 bed, single-family home in Royston, GA – 1,850 sq ft, listed at $250,000.",
    );
    expect(listingDescription({ ...home, livingAreaSqft: null })).toBe(
      "3 bed, 2.5 bath single-family home in Royston, GA, listed at $250,000.",
    );
    expect(
      listingDescription({
        ...home,
        propertyType: "land",
        bedrooms: null,
        bathrooms: null,
        livingAreaSqft: null,
      }),
    ).toBe("Land in Royston, GA, listed at $250,000.");
  });
});

describe("listingBreadcrumbs and listingBreadcrumbJsonLd", () => {
  const crumbHome: ListingBreadcrumbInput = {
    ...home,
    slug: "12-oak-st-royston-ga-30662",
    county: "Franklin",
    neighborhood: "Oak Hills",
  };

  /**
   * The JSON-LD is the visible crumbs that have links, with absolute URLs, then the listing
   * itself; no crumb links to (and no item is) a noindex /homes search.
   */
  function expectJsonLdMatchesVisible(l: ListingBreadcrumbInput, baseUrl = base) {
    const visible = listingBreadcrumbs(l);
    const linked = visible.filter((c) => c.href);
    const json = listingBreadcrumbJsonLd(l, baseUrl);
    expect(json["@context"]).toBe("https://schema.org");
    expect(json["@type"]).toBe("BreadcrumbList");
    expect(json["@id"]).toBe(`${base}/homes/${l.slug}#breadcrumb`);
    expect(json.itemListElement).toEqual([
      ...linked.map((c, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: c.name,
        item: `${base}${c.href}`,
      })),
      {
        "@type": "ListItem",
        position: linked.length + 1,
        name: formatStreet(l),
        item: `${base}/homes/${l.slug}`,
      },
    ]);
    for (const c of visible) expect(c.href ?? "").not.toContain("/homes?q=");
    for (const item of json.itemListElement) expect(item.item).not.toContain("/homes?q=");
    return visible;
  }

  const gainesvilleHome = { ...crumbHome, city: "Gainesville", county: "Hall" };

  it("is Homes, the town and the neighborhood in market", () => {
    const visible = expectJsonLdMatchesVisible(gainesvilleHome);
    expect(visible).toEqual([
      { name: "Homes", href: "/homes" },
      { name: "Gainesville", href: "/areas/gainesville" },
      { name: "Oak Hills" },
    ]);
  });

  it("links a guide town to its area guide, in the JSON-LD too", () => {
    const l = { ...gainesvilleHome, neighborhood: null };
    const visible = expectJsonLdMatchesVisible(l);
    expect(visible).toEqual([
      { name: "Homes", href: "/homes" },
      { name: "Gainesville", href: "/areas/gainesville" },
    ]);
    expect(listingBreadcrumbJsonLd(l, base).itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Homes", item: `${base}/homes` },
      { "@type": "ListItem", position: 2, name: "Gainesville", item: `${base}/areas/gainesville` },
      { "@type": "ListItem", position: 3, name: "12 Oak St", item: `${base}/homes/${l.slug}` },
    ]);
  });

  it("shows a town whose guide isn't indexed as text, like one without a guide", () => {
    for (const [city, county] of [
      ["Royston", "Franklin"],
      ["Lavonia", "Franklin"],
      ["Hartwell", "Hart"],
      ["Jefferson", "Jackson"],
    ]) {
      const l = { ...crumbHome, city, county, neighborhood: null };
      expect(expectJsonLdMatchesVisible(l)).toEqual([
        { name: "Homes", href: "/homes" },
        { name: city },
      ]);
    }
  });

  it("shows a town without a guide as text and leaves it out of the JSON-LD", () => {
    const l = { ...crumbHome, city: "Bowersville", county: "Hart" };
    const visible = expectJsonLdMatchesVisible(l);
    expect(visible).toEqual([
      { name: "Homes", href: "/homes" },
      { name: "Bowersville" },
      { name: "Oak Hills" },
    ]);
    expect(listingBreadcrumbJsonLd(l, base).itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Homes", item: `${base}/homes` },
      { "@type": "ListItem", position: 2, name: "12 Oak St", item: `${base}/homes/${l.slug}` },
    ]);
  });

  it("links a guide neighborhood under a town without a guide", () => {
    const l = { ...crumbHome, city: "Lula", county: "Hall", neighborhood: "Gainesville" };
    const visible = expectJsonLdMatchesVisible(l);
    expect(visible).toEqual([
      { name: "Homes", href: "/homes" },
      { name: "Lula" },
      { name: "Gainesville", href: "/areas/gainesville" },
    ]);
    expect(listingBreadcrumbJsonLd(l, base).itemListElement.map((c) => c.position)).toEqual([
      1, 2, 3,
    ]);
  });

  it("omits the neighborhood level when there is none", () => {
    const visible = expectJsonLdMatchesVisible({ ...crumbHome, neighborhood: null });
    expect(visible.map((c) => c.name)).toEqual(["Homes", "Royston"]);
  });

  it("omits a neighborhood that is the town", () => {
    const visible = expectJsonLdMatchesVisible({ ...crumbHome, neighborhood: "Royston" });
    expect(visible.map((c) => c.name)).toEqual(["Homes", "Royston"]);
  });

  it("omits a None-like neighborhood", () => {
    const visible = expectJsonLdMatchesVisible({ ...crumbHome, neighborhood: "None" });
    expect(visible.map((c) => c.name)).toEqual(["Homes", "Royston"]);
  });

  it("has only Homes outside Georgia", () => {
    const visible = expectJsonLdMatchesVisible({ ...crumbHome, state: "FL" });
    expect(visible).toEqual([{ name: "Homes", href: "/homes" }]);
  });

  it("strips trailing slashes from the base URL", () => {
    expectJsonLdMatchesVisible(crumbHome, `${base}//`);
  });

  it("names a hidden address as the heading does", () => {
    const json = listingBreadcrumbJsonLd({ ...crumbHome, hideAddress: true }, base);
    expect(json.itemListElement.at(-1)?.name).toBe("Address withheld by seller");
  });
});

describe("listingJsonLd", () => {
  const house: ListingJsonLdInput & ListingBreadcrumbInput = {
    slug: "48-lanier-view-dr-gainesville-ga-30501",
    addressLine1: "48 Lanier View Dr",
    unitNumber: null,
    hideAddress: false,
    city: "Gainesville",
    state: "GA",
    postalCode: "30501",
    county: "Hall",
    neighborhood: null,
    listPrice: 425000,
    bedrooms: 4,
    bathrooms: 2.5,
    livingAreaSqft: 2400,
    propertyType: "single_family",
    description: "Brick ranch near the lake.",
    status: "active",
    listDate: "2026-11-02",
    yearBuilt: 1998,
    latitude: 34.3,
    longitude: -83.82,
  };
  const land: typeof house = {
    ...house,
    slug: "0-mcever-rd-oakwood-ga-30566",
    addressLine1: "0 McEver Rd",
    city: "Oakwood",
    postalCode: "30566",
    propertyType: "land",
    bedrooms: null,
    bathrooms: null,
    livingAreaSqft: null,
    yearBuilt: null,
  };
  const hidden: typeof house = { ...house, hideAddress: true };
  const media = [
    { kind: "photo", url: "https://photos.example/1.jpg" },
    { kind: "virtual_tour", url: "https://tours.example/1" },
    { kind: "photo", url: "https://photos.example/2.jpg" },
  ];
  const url = `${base}/homes/${house.slug}`;

  /** What the page's script tag holds: JSON drops the `undefined` properties. */
  function emitted(l: typeof house, baseUrl = base) {
    return JSON.parse(JSON.stringify(listingJsonLd(l, media, baseUrl)));
  }

  it("is the listing, tied to the site, the firm and its breadcrumbs", () => {
    expect(emitted(house)).toEqual({
      "@context": "https://schema.org",
      "@type": "RealEstateListing",
      "@id": `${url}#listing`,
      name: "48 Lanier View Dr, Gainesville, GA 30501",
      url,
      isPartOf: { "@id": "https://adamsrealtyga.com/#website" },
      publisher: { "@id": "https://adamsrealtyga.com/#real-estate-agent" },
      provider: {
        "@type": "RealEstateAgent",
        "@id": "https://adamsrealtyga.com/#real-estate-agent",
        name: "Adams Realty",
        telephone: "+1-706-246-0053",
      },
      breadcrumb: { "@id": `${url}#breadcrumb` },
      datePosted: "2026-11-02",
      description: "Brick ranch near the lake.",
      image: ["https://photos.example/1.jpg", "https://photos.example/2.jpg"],
      offers: {
        "@type": "Offer",
        url,
        price: 425000,
        priceCurrency: "USD",
        availability: "https://schema.org/InStock",
      },
      about: {
        "@type": "SingleFamilyResidence",
        address: {
          "@type": "PostalAddress",
          streetAddress: "48 Lanier View Dr",
          addressLocality: "Gainesville",
          addressRegion: "GA",
          postalCode: "30501",
          addressCountry: "US",
        },
        numberOfBedrooms: 4,
        numberOfBathroomsTotal: 2.5,
        floorSize: { "@type": "QuantitativeValue", value: 2400, unitCode: "FTK" },
        yearBuilt: 1998,
        geo: { "@type": "GeoCoordinates", latitude: 34.3, longitude: -83.82 },
      },
    });
  });

  it("is a Place in the US for bare land, without a house's facts", () => {
    expect(emitted(land).about).toEqual({
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        streetAddress: "0 McEver Rd",
        addressLocality: "Oakwood",
        addressRegion: "GA",
        postalCode: "30566",
        addressCountry: "US",
      },
      geo: { "@type": "GeoCoordinates", latitude: 34.3, longitude: -83.82 },
    });
  });

  it("leaves out a hidden address's street and coordinates, and keeps the country", () => {
    const json = emitted(hidden);
    expect(json.about.address).toEqual({
      "@type": "PostalAddress",
      addressLocality: "Gainesville",
      addressRegion: "GA",
      postalCode: "30501",
      addressCountry: "US",
    });
    expect(json.about).not.toHaveProperty("geo");
    expect(json.name).toBe("Gainesville, GA 30501");
    expect(JSON.stringify(json)).not.toContain("48 Lanier View Dr");
  });

  it.each([
    ["condo", "Apartment"],
    ["single_family", "SingleFamilyResidence"],
    ["townhouse", "House"],
    // A farm with a house on it is a residence.
    ["farm_ranch", "House"],
  ])("describes a %s with bedrooms as %s", (propertyType, type) => {
    expect(emitted({ ...house, propertyType }).about["@type"]).toBe(type);
  });

  it.each([
    ["active", "InStock"],
    ["coming_soon", "InStock"],
    ["pending", "SoldOut"],
    ["closed", "SoldOut"],
  ])("marks a listing that is %s as %s", (status, availability) => {
    expect(emitted({ ...house, status }).offers.availability).toBe(
      `https://schema.org/${availability}`,
    );
  });

  it.each([base, `${base}/`, `${base}//`])(
    "points at the breadcrumbs the page emits, with base URL %s",
    (baseUrl) => {
      for (const l of [house, land, hidden]) {
        const json = emitted(l, baseUrl);
        const canonical = `${base}/homes/${l.slug}`;
        expect(json.breadcrumb["@id"]).toBe(`${canonical}#breadcrumb`);
        expect(listingBreadcrumbJsonLd(l, baseUrl)["@id"]).toBe(json.breadcrumb["@id"]);
        expect(json["@id"]).toBe(`${canonical}#listing`);
        expect(json.url).toBe(canonical);
        expect(json.offers.url).toBe(canonical);
        expect(json.isPartOf["@id"]).toBe(`${base}/#website`);
        expect(json.publisher["@id"]).toBe(`${base}/#real-estate-agent`);
      }
    },
  );

  it("never says the firm offers or sells the property", () => {
    for (const l of [house, land, hidden]) {
      expect(JSON.stringify(emitted(l))).not.toMatch(/"(offeredBy|seller)"/);
    }
  });

  it("drops a description that names Royston or Franklin County", () => {
    for (const description of [
      "Twenty minutes from Royston on a quiet road.",
      "Close to ROYSTON schools.",
      "On the Franklin County line.",
      "On the Franklin/Hart County line.",
      "Acreage in Franklin and Hart counties.",
    ]) {
      const json = emitted({ ...house, description });
      expect(json, description).not.toHaveProperty("description");
      expect(JSON.stringify(json)).not.toMatch(/royston|franklin/i);
    }
    expect(emitted({ ...house, description: "Near Franklin Street." }).description).toBe(
      "Near Franklin Street.",
    );
  });
});
