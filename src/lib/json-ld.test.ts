import { describe, expect, it } from "vitest";
import { areas } from "@/config/areas";
import { corridorAreas, CORRIDOR_SLUGS, isCorridorSlug } from "@/config/corridor";
import { facetAt } from "@/config/facets";
import { site } from "@/config/site";
import { emptyStats, groupByRegion } from "@/lib/areas/stats";
import { searchHeading } from "@/lib/search/heading";
import { DEFAULT_CRITERIA, listingNoun } from "@/lib/search/params";
import {
  AGENTS_PAGE_TITLE,
  AREAS_PAGE_TITLE,
  type AgentProfile,
  agentId,
  agentJsonLd,
  agentsCollectionJsonLd,
  areasCollectionJsonLd,
  facetJsonLd,
  HOMES_PAGE_CRUMB,
  HOMES_PAGE_HEADING,
  homesCollectionJsonLd,
  organizationId,
  organizationJsonLd,
  parseOfficeHours,
  sellPageJsonLd,
  sellPageTitle,
  serializeJsonLd,
  websiteId,
  websiteJsonLd,
} from "./json-ld";

const base = "https://www.example.com";

describe("serializeJsonLd", () => {
  it("escapes < so text can't close the script tag", () => {
    const out = serializeJsonLd({ a: "</script><b>" });
    expect(out).not.toContain("<");
    expect(out).toContain("\\u003c/script");
  });

  it("round-trips", () => {
    const x = { a: "</script>", b: [1, { c: "d <e>" }], f: null };
    expect(JSON.parse(serializeJsonLd(x))).toEqual(x);
  });
});

describe("organizationJsonLd", () => {
  const json = organizationJsonLd(base);

  it("has the firm's required fields from settings", () => {
    expect(json["@context"]).toBe("https://schema.org");
    expect(json["@type"]).toBe("RealEstateAgent");
    expect(json.name).toBe(site.name);
    expect(json.legalName).toBe(site.legalName);
    expect(json.url).toBe(`${base}/`);
    expect(json.telephone).toBe("+1-706-246-0053");
    expect(json.email).toBe(site.email);
  });

  it("has no postal address, and names neither Royston nor Franklin County", () => {
    expect("address" in json).toBe(false);
    expect(serializeJsonLd(json)).not.toMatch(/royston|franklin|30662/i);
  });

  it("has a stable @id without a double slash", () => {
    expect(json["@id"]).toBe(organizationId(base));
    expect(json["@id"]).toBe(`${base}/#organization`);
    expect(organizationJsonLd(base)["@id"]).toBe(json["@id"]);
    expect(organizationJsonLd(`${base}/`)["@id"]).toBe(`${base}/#organization`);
  });

  it("emits office hours parsed from site.hours", () => {
    expect(json.openingHoursSpecification?.[0]).toEqual({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
      opens: "09:00",
      closes: "17:00",
    });
  });

  it("follows a changed hours string", () => {
    const changed = organizationJsonLd(base, { ...site, hours: "Mon–Sat, 8 a.m.–6 p.m." });
    expect(changed.openingHoursSpecification?.[0]).toEqual({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
      opens: "08:00",
      closes: "18:00",
    });
  });

  it("omits office hours when unset", () => {
    const none = organizationJsonLd(base, { ...site, hours: null });
    expect("openingHoursSpecification" in none).toBe(false);
  });

  it("omits office hours it can't parse", () => {
    const none = organizationJsonLd(base, { ...site, hours: "By appointment" });
    expect("openingHoursSpecification" in none).toBe(false);
  });

  it("emits the GREC firm license, and omits it when unset", () => {
    expect(json.identifier?.value).toBe("6079");
    expect(json.identifier?.propertyID).toBe("Georgia Real Estate Commission firm license");
    const none = organizationJsonLd(base, { ...site, brokerLicense: null });
    expect("identifier" in none).toBe(false);
  });

  it("omits areaServed when the firm has no counties", () => {
    const none = organizationJsonLd(base, { ...site, market: { ...site.market, counties: [] } });
    expect("areaServed" in none).toBe(false);
  });

  const corridor = [
    "Gainesville, Georgia",
    "Oakwood, Georgia",
    "Flowery Branch, Georgia",
    "Buford, Georgia",
    "Dacula, Georgia",
    "Braselton, Georgia",
    "Sugar Hill, Georgia",
    "Hoschton, Georgia",
  ];

  it("lists Hall County, then the corridor cities, and no other county", () => {
    expect(json.areaServed).toEqual([
      { "@type": "AdministrativeArea", name: "Hall County, Georgia" },
      ...corridor.map((name) => ({ "@type": "City", name })),
    ]);
  });

  it("serves exactly the corridor's counties and towns (src/config/corridor.ts)", () => {
    const places = corridorAreas.flatMap((a) =>
      a.wholeCounty ? [a.name] : a.name === a.city ? [a.city, ...(a.cities ?? [])] : [],
    );
    expect(json.areaServed?.map((a) => a.name).sort()).toEqual(
      places.map((name) => `${name}, Georgia`).sort(),
    );
  });

  it("puts Hall County first wherever it is listed, and leaves it out when it isn't", () => {
    const names = (counties: string[]) =>
      organizationJsonLd(base, { ...site, market: { ...site.market, counties } }).areaServed?.map(
        (a) => a.name,
      );
    expect(names(["Franklin", "Hall", "Hart"])).toEqual(["Hall County, Georgia", ...corridor]);
    expect(names(["Franklin", "Hart"])).toEqual(corridor);
  });

  it("references the broker's agent Person as the employee", () => {
    expect(json.employee).toEqual({ "@id": `${base}/agents/andrea-anderegg#person` });
    expect(json.employee["@id"]).toBe(agentId(base, site.broker.slug));
  });

  it("has an absolute logo and image", () => {
    expect(json.logo).toBe(`${base}/icon.svg`);
    expect(json.image).toBe(`${base}/images/og-default.jpg`);
    expect(organizationJsonLd(`${base}/`).logo).toBe(`${base}/icon.svg`);
  });

  it("matches the production output, in key order", () => {
    const prod = organizationJsonLd("https://adamsrealtyga.com");
    expect(Object.keys(prod)).toEqual([
      "@context",
      "@type",
      "@id",
      "name",
      "alternateName",
      "legalName",
      "url",
      "logo",
      "image",
      "telephone",
      "email",
      "openingHoursSpecification",
      "identifier",
      "areaServed",
      "employee",
    ]);
    expect(prod).toMatchObject({
      "@id": "https://adamsrealtyga.com/#organization",
      url: "https://adamsrealtyga.com/",
      logo: "https://adamsrealtyga.com/icon.svg",
      image: "https://adamsrealtyga.com/images/og-default.jpg",
      telephone: "+1-706-246-0053",
      email: "contracts.adamsrealty@gmail.com",
      employee: { "@id": "https://adamsrealtyga.com/agents/andrea-anderegg#person" },
    });
  });

  it("leaves out geo and sameAs", () => {
    expect("geo" in json).toBe(false);
    expect("sameAs" in json).toBe(false);
  });

  it("has no undefined values", () => {
    expect(JSON.parse(JSON.stringify(json))).toEqual(json);
    const sparse = organizationJsonLd(base, {
      ...site,
      hours: null,
      brokerLicense: null,
      market: { ...site.market, counties: [] },
    });
    expect(JSON.parse(JSON.stringify(sparse))).toEqual(sparse);
    expect(Object.values(sparse)).not.toContain(undefined);
  });

  it("has no TODO or placeholder values", () => {
    const out = serializeJsonLd(json);
    expect(out).not.toContain("TODO");
    expect(out).not.toContain("instagram.com/");
  });

  it("is identical across pages", () => {
    // `/`, `/about` and `/contact` render the same component, which takes no per-page input.
    expect(serializeJsonLd(organizationJsonLd(base))).toBe(
      serializeJsonLd(organizationJsonLd(base)),
    );
  });
});

describe("business and WebSite nodes (BR-A1)", () => {
  const prodBase = "https://adamsrealtyga.com";
  const business = organizationJsonLd(prodBase);
  const website = websiteJsonLd(prodBase);

  it("gives the business node its brand names and phone", () => {
    expect(business["@id"]).toBe("https://adamsrealtyga.com/#organization");
    expect(business.alternateName).toEqual(["Adams Realty, Inc."]);
    expect(business.alternateName[0]).toBe(business.legalName);
    expect(business.name).toBe("Adams Realty");
    expect(business.legalName).toBe("Adams Realty, Inc.");
    expect(business.url).toBe("https://adamsrealtyga.com/");
    expect(business.telephone).toBe("+1-706-246-0053");
    expect("sameAs" in business).toBe(false);
  });

  it("emits the WebSite node published by the business, in key order", () => {
    expect(website).toEqual({
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": "https://adamsrealtyga.com/#website",
      name: "Adams Realty",
      alternateName: ["Adams Realty, Inc."],
      url: "https://adamsrealtyga.com/",
      publisher: { "@id": "https://adamsrealtyga.com/#organization" },
    });
    expect(Object.keys(website)).toEqual([
      "@context",
      "@type",
      "@id",
      "name",
      "alternateName",
      "url",
      "publisher",
    ]);
  });

  it("gives both nodes only the legal name as alternateName, with no Royston name (B5)", () => {
    expect(business.alternateName).toEqual(["Adams Realty, Inc."]);
    expect(website.alternateName).toEqual(["Adams Realty, Inc."]);
    expect(business.alternateName).toEqual([business.legalName]);
    expect(website.alternateName).toEqual([business.legalName]);
    expect(serializeJsonLd(business)).not.toContain("Adams Realty Royston");
    expect(serializeJsonLd(website)).not.toContain("Adams Realty Royston");
    expect("areaServed" in website).toBe(false);
  });

  it("gives the homepage graph unique @ids, with the website published by the organization", () => {
    const ids = [business["@id"], website["@id"]];
    expect(new Set(ids).size).toBe(ids.length);
    expect(website.publisher["@id"]).toBe(business["@id"]);
    expect(website.publisher["@id"]).toBe(organizationId(prodBase));
  });

  it("names the agent's employer by the organization @id", () => {
    const person = agentJsonLd(
      {
        slug: "andrea-anderegg",
        name: "Andrea Anderegg",
        title: "Broker",
        phone: null,
        email: "contracts.adamsrealty@gmail.com",
        photoUrl: null,
      },
      prodBase,
    );
    expect(person.worksFor["@id"]).toBe("https://adamsrealtyga.com/#organization");
    expect(person.worksFor["@id"]).toBe(business["@id"]);
  });

  it("links the two nodes by distinct @ids that survive serialization", () => {
    expect(website.publisher["@id"]).toBe(business["@id"]);
    expect(website["@id"]).not.toBe(business["@id"]);
    expect(JSON.parse(serializeJsonLd(business))).toEqual(business);
    expect(JSON.parse(serializeJsonLd(website))).toEqual(website);
  });

  it("gives the same ids for a trailing-slash base", () => {
    const slashed = `${prodBase}/`;
    expect(organizationJsonLd(slashed)["@id"]).toBe("https://adamsrealtyga.com/#organization");
    expect(websiteId(slashed)).toBe("https://adamsrealtyga.com/#website");
    expect(websiteJsonLd(slashed)).toEqual(website);
  });
});

describe("agentsCollectionJsonLd", () => {
  const agents = [{ slug: "andrea-anderegg" }, { slug: "emily-cooper" }, { slug: "erika-lane" }];
  const json = agentsCollectionJsonLd(agents, base);
  const [page, crumbs] = json["@graph"];

  it("emits one graph with the CollectionPage and its breadcrumbs", () => {
    expect(json["@context"]).toBe("https://schema.org");
    expect(json["@graph"].map((n) => n["@type"])).toEqual(["CollectionPage", "BreadcrumbList"]);
  });

  it("gives the page its @ids and points at the firm and website", () => {
    expect(page["@id"]).toBe(`${base}/agents#webpage`);
    expect(page.url).toBe(`${base}/agents`);
    expect(page.name).toBe(AGENTS_PAGE_TITLE);
    expect(page.name).toBe("Our agents");
    expect(page.about).toEqual({ "@id": organizationId(base) });
    expect(page.publisher).toEqual({ "@id": `${base}/#organization` });
    expect(page.isPartOf).toEqual({ "@id": websiteId(base) });
    expect(page.breadcrumb).toEqual({ "@id": `${base}/agents#breadcrumb` });
    expect(page.breadcrumb["@id"]).toBe(crumbs["@id"]);
  });

  it("lists the agents' Person @ids in display order", () => {
    expect(page.mainEntity["@type"]).toBe("ItemList");
    expect(page.mainEntity.numberOfItems).toBe(3);
    const ref = (slug: string) => ({ "@id": `${base}/agents/${slug}#person` });
    expect(page.mainEntity.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, item: ref("andrea-anderegg") },
      { "@type": "ListItem", position: 2, item: ref("emily-cooper") },
      { "@type": "ListItem", position: 3, item: { "@id": agentId(base, "erika-lane") } },
    ]);
  });

  it("references the same @id as the agent page's Person node", () => {
    const person = agentJsonLd(
      {
        slug: "emily-cooper",
        name: "Emily Cooper",
        title: null,
        phone: null,
        email: "e@x.com",
        photoUrl: null,
      },
      base,
    );
    expect(page.mainEntity.itemListElement[1].item["@id"]).toBe(person["@id"]);
  });

  it("has a two-step breadcrumb from the home page", () => {
    expect(crumbs).toEqual({
      "@type": "BreadcrumbList",
      "@id": `${base}/agents#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: site.name, item: base },
        { "@type": "ListItem", position: 2, name: "Our agents", item: `${base}/agents` },
      ],
    });
  });

  it("only references Person and firm nodes, with no sameAs and no duplicate @ids", () => {
    const out = serializeJsonLd(json);
    expect(out).not.toContain("sameAs");
    expect(out).not.toContain('"Person"');
    expect(out).not.toContain("RealEstateAgent");
    const ids = json["@graph"].map((n) => n["@id"]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(JSON.parse(out)).toEqual(json);
  });

  it("handles an empty agent list", () => {
    const empty = agentsCollectionJsonLd([], base)["@graph"][0];
    expect(empty.mainEntity).toEqual({
      "@type": "ItemList",
      numberOfItems: 0,
      itemListElement: [],
    });
  });

  it("gives the same output for a trailing-slash base", () => {
    expect(agentsCollectionJsonLd(agents, `${base}/`)).toEqual(json);
  });
});

describe("facetJsonLd", () => {
  const listings = [
    { slug: "1-oak-st", addressLine1: "1 Oak St", unitNumber: null, hideAddress: false },
    { slug: "withheld", addressLine1: "2 Elm St", unitNumber: null, hideAddress: true },
  ];
  const graph = (path: string) => facetJsonLd(facetAt(path)!, listings, base)["@graph"];

  it("is a CollectionPage of the firm's site listing the cards, as /homes is", () => {
    const [page] = graph("/areas/buford/no-hoa");
    const url = `${base}/areas/buford/no-hoa`;
    expect(page).toEqual({
      "@type": "CollectionPage",
      "@id": `${url}#webpage`,
      url,
      name: "No HOA Homes for Sale in Buford, GA",
      isPartOf: { "@id": websiteId(base) },
      publisher: { "@id": organizationId(base) },
      breadcrumb: { "@id": `${url}#breadcrumb` },
      mainEntity: homesCollectionJsonLd(listings, base)["@graph"][0].mainEntity,
    });
    expect(page.mainEntity.itemListElement.map((i) => i.url)).toEqual([
      `${base}/homes/1-oak-st`,
      `${base}/homes/withheld`,
    ]);
    expect(serializeJsonLd(page)).not.toContain("2 Elm St");
  });

  it("puts a feature under its guide, and a school under the area guides", () => {
    const crumbs = (path: string) =>
      graph(path)[1].itemListElement.map((c) => [c.position, c.name, c.item]);
    expect(crumbs("/areas/hall-county/10-acres-plus")).toEqual([
      [1, site.name, base],
      [2, "Area guides", `${base}/areas`],
      [3, "Hall County", `${base}/areas/hall-county`],
      [4, "Homes on 10+ acres", `${base}/areas/hall-county/10-acres-plus`],
    ]);
    expect(crumbs("/schools/buford-high-school")).toEqual([
      [1, site.name, base],
      [2, "Area guides", `${base}/areas`],
      [3, "Buford High School", `${base}/schools/buford-high-school`],
    ]);
  });
});

describe("parseOfficeHours", () => {
  const weekdays = {
    dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    opens: "09:00",
    closes: "17:00",
  };

  it("parses the current settings string", () => {
    expect(parseOfficeHours(site.hours)).toEqual(weekdays);
  });

  it("accepts hyphens as range separators", () => {
    expect(parseOfficeHours("Mon-Fri, 9 a.m.-5 p.m.")).toEqual(weekdays);
  });

  it("parses minutes and noon", () => {
    expect(parseOfficeHours("Tue–Thu, 10:30 a.m.–12 p.m.")).toEqual({
      dayOfWeek: ["Tuesday", "Wednesday", "Thursday"],
      opens: "10:30",
      closes: "12:00",
    });
  });

  it("returns null rather than guess", () => {
    expect(parseOfficeHours(null)).toBeNull();
    expect(parseOfficeHours("")).toBeNull();
    expect(parseOfficeHours("Sat–Mon, 9 a.m.–5 p.m.")).toBeNull();
    expect(parseOfficeHours("Mon–Fri, 5 p.m.–9 a.m.")).toBeNull();
    expect(parseOfficeHours("Mon–Fri, 13 a.m.–5 p.m.")).toBeNull();
  });
});

describe("agentJsonLd", () => {
  const andrea: AgentProfile = {
    slug: "andrea-anderegg",
    name: "Andrea Anderegg",
    title: "Broker",
    phone: "(850) 572-3287",
    email: "contracts.adamsrealty@gmail.com",
    photoUrl: "/team/andrea-anderegg.webp",
  };

  it("describes the agent as a Person working for the firm", () => {
    const json = agentJsonLd(andrea, base);
    expect(json["@type"]).toBe("Person");
    expect(json["@id"]).toBe(agentId(base, andrea.slug));
    expect(json["@id"]).toBe(`${base}/agents/andrea-anderegg#person`);
    expect(json.url).toBe(`${base}/agents/andrea-anderegg`);
    expect(json.name).toBe("Andrea Anderegg");
    expect(json.jobTitle).toBe("Broker");
    expect(json.telephone).toBe("+18505723287");
    expect(json.email).toBe(andrea.email);
    expect(json.image).toBe(`${base}/team/andrea-anderegg.webp`);
    expect(json.worksFor).toEqual({
      "@type": "RealEstateAgent",
      "@id": organizationId(base),
      name: site.name,
    });
  });

  it("keeps an absolute photo URL as it is", () => {
    const url = "https://cdn.example.com/a.webp";
    expect(agentJsonLd({ ...andrea, photoUrl: url }, base).image).toBe(url);
  });

  it("omits missing title, phone and photo but keeps the email", () => {
    const json = agentJsonLd({ ...andrea, title: null, phone: null, photoUrl: null }, base);
    expect("jobTitle" in json).toBe(false);
    expect("telephone" in json).toBe(false);
    expect("image" in json).toBe(false);
    expect(json.email).toBe(andrea.email);
    expect(JSON.parse(JSON.stringify(json))).toEqual(json);
  });

  it("emits the office phone for agents who take calls at the office", () => {
    expect(agentJsonLd({ ...andrea, phone: site.phone }, base).telephone).toBe("+17062460053");
  });
});

describe("sellPageJsonLd (C11-A1)", () => {
  const json = sellPageJsonLd(base);
  const [page, crumbs, service] = json["@graph"];
  const url = `${base}/sell`;
  const HERO =
    "Houses in town, homes on Lake Lanier, acreage, farms and commercial property — with one local point of contact from list to close. Start with a free, no-obligation valuation.";

  it("emits one graph of exactly the WebPage, its breadcrumbs and the Service", () => {
    expect(json["@context"]).toBe("https://schema.org");
    expect(json["@graph"]).toHaveLength(3);
    expect(json["@graph"].map((n) => n["@type"])).toEqual(["WebPage", "BreadcrumbList", "Service"]);
    expect(json["@graph"].map((n) => n["@id"])).toEqual([
      `${url}#webpage`,
      `${url}#breadcrumb`,
      `${url}#service`,
    ]);
  });

  it("names the page with its metadata title and points at the website, firm and breadcrumbs", () => {
    expect(page).toEqual({
      "@type": "WebPage",
      "@id": `${url}#webpage`,
      url,
      name: sellPageTitle(),
      isPartOf: { "@id": websiteId(base) },
      about: { "@id": organizationId(base) },
      breadcrumb: { "@id": crumbs["@id"] },
    });
    expect(page.name).toBe(`Sell your home near ${site.market.focus.city}`);
  });

  it("has a two-step breadcrumb from the home page, like /agents", () => {
    expect(crumbs).toEqual({
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: site.name, item: base },
        { "@type": "ListItem", position: 2, name: "Sell", item: url },
      ],
    });
  });

  it("describes the selling Service with the hero text, provided by the firm, with a free valuation", () => {
    expect(service).toEqual({
      "@type": "Service",
      "@id": `${url}#service`,
      name: "Sell with Adams",
      serviceType: "Real estate listing and selling",
      description: HERO,
      provider: { "@id": organizationId(base) },
      offers: {
        "@type": "Offer",
        name: "Free, no-obligation valuation",
        price: "0",
        priceCurrency: "USD",
      },
    });
    expect(service.description).toContain("—");
  });

  it("follows the focus lake and city in settings", () => {
    const other = sellPageJsonLd(base, {
      ...site,
      market: { ...site.market, focus: { city: "Toccoa", lake: "Lake Hartwell" } },
    });
    expect(other["@graph"][0].name).toBe("Sell your home near Toccoa");
    expect(other["@graph"][2].description).toBe(HERO.replace("Lake Lanier", "Lake Hartwell"));
  });

  it("leaves out area served, hours, sameAs and ratings, and has no duplicate @ids", () => {
    const out = serializeJsonLd(json);
    for (const key of ["areaServed", "openingHours", "sameAs", "aggregateRating", "review"]) {
      expect(out, key).not.toContain(key);
    }
    const ids = json["@graph"].map((n) => n["@id"]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(JSON.parse(out)).toEqual(json);
  });

  it("gives the same output for a trailing-slash base", () => {
    expect(sellPageJsonLd(`${base}/`)).toEqual(json);
  });
});

describe("areasCollectionJsonLd (C11-A2)", () => {
  const guides = [
    { slug: "royston", name: "Royston" },
    { slug: "lake-hartwell", name: "Lake Hartwell" },
    { slug: "toccoa", name: "Toccoa" },
  ];
  const json = areasCollectionJsonLd(guides, base);
  const [page, crumbs] = json["@graph"];
  const url = `${base}/areas`;

  /** Every key in a JSON value, at any depth. */
  const keysOf = (v: unknown): string[] =>
    Array.isArray(v)
      ? v.flatMap(keysOf)
      : v && typeof v === "object"
        ? Object.entries(v).flatMap(([k, x]) => [k, ...keysOf(x)])
        : [];

  it("emits one graph with the CollectionPage and its breadcrumbs", () => {
    expect(json["@context"]).toBe("https://schema.org");
    expect(json["@graph"].map((n) => n["@type"])).toEqual(["CollectionPage", "BreadcrumbList"]);
  });

  it("gives the page its @ids and points at the firm and website", () => {
    expect(page["@id"]).toBe(`${url}#webpage`);
    expect(page.url).toBe(url);
    expect(page.name).toBe(AREAS_PAGE_TITLE);
    expect(page.name).toBe("Area guides");
    expect(page.isPartOf).toEqual({ "@id": websiteId(base) });
    expect(page.publisher).toEqual({ "@id": organizationId(base) });
    expect(page.breadcrumb).toEqual({ "@id": `${url}#breadcrumb` });
    expect(page.breadcrumb["@id"]).toBe(crumbs["@id"]);
  });

  it("lists each guide's absolute URL and name, in input order, numbered from 1", () => {
    expect(page.mainEntity["@type"]).toBe("ItemList");
    expect(page.mainEntity.numberOfItems).toBe(guides.length);
    expect(page.mainEntity.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, url: `${base}/areas/royston`, name: "Royston" },
      {
        "@type": "ListItem",
        position: 2,
        url: `${base}/areas/lake-hartwell`,
        name: "Lake Hartwell",
      },
      { "@type": "ListItem", position: 3, url: `${base}/areas/toccoa`, name: "Toccoa" },
    ]);
    for (const item of page.mainEntity.itemListElement) {
      expect(item.url).toMatch(/^https:\/\/www\.example\.com\/areas\/[a-z0-9-]+$/);
    }
  });

  it("has a two-step breadcrumb from the home page, like /agents", () => {
    expect(crumbs).toEqual({
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: site.name, item: base },
        { "@type": "ListItem", position: 2, name: "Area guides", item: url },
      ],
    });
  });

  it("carries no live counts, prices, stats or dates, even when given whole summaries' areas", () => {
    const withStats = guides.map((g) => ({
      ...g,
      updated: "2026-11-02",
      stats: { ...emptyStats(), forSale: 12, medianListPrice: 350000 },
    }));
    const out = areasCollectionJsonLd(withStats, base);
    expect(out).toEqual(json);
    const keys = keysOf(out);
    expect(keys.filter((k) => /price|count|sale|stat|date|updated|offer/i.test(k))).toEqual([]);
    expect(serializeJsonLd(out)).not.toMatch(/350000|2026-11-02/);
  });

  it("has no sameAs and no duplicate @ids, and round-trips", () => {
    const out = serializeJsonLd(json);
    expect(out).not.toContain("sameAs");
    const ids = json["@graph"].map((n) => n["@id"]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(JSON.parse(out)).toEqual(json);
  });

  it("handles an empty guide list", () => {
    expect(areasCollectionJsonLd([], base)["@graph"][0].mainEntity).toEqual({
      "@type": "ItemList",
      numberOfItems: 0,
      itemListElement: [],
    });
  });

  it("gives the same output for a trailing-slash base", () => {
    expect(areasCollectionJsonLd(guides, `${base}/`)).toEqual(json);
  });

  it("lists the nine corridor guides of the real config, as the page's region view orders them", () => {
    // What /areas passes: groupByRegion over the corridor's summaries, flattened to area order.
    const shown = groupByRegion(
      areas.filter((a) => isCorridorSlug(a.slug)).map((area) => ({ area, stats: emptyStats() })),
    ).flatMap(({ items }) => items.map(({ area }) => ({ slug: area.slug, name: area.name })));
    expect(new Set(shown.map((g) => g.slug))).toEqual(new Set(CORRIDOR_SLUGS));
    const list = areasCollectionJsonLd(shown, base)["@graph"][0].mainEntity;
    expect(list.numberOfItems).toBe(9);
    expect(list.itemListElement.map((i) => i.position)).toEqual(
      Array.from({ length: 9 }, (_, i) => i + 1),
    );
    expect(list.itemListElement.map((i) => i.url)).toEqual(
      shown.map((g) => `${base}/areas/${g.slug}`),
    );
    expect(list.itemListElement.map((i) => i.name)).toEqual(shown.map((g) => g.name));
  });
});

describe("homesCollectionJsonLd (S-1)", () => {
  const home = (slug: string, addressLine1: string) => ({
    slug,
    addressLine1,
    unitNumber: null as string | null,
    hideAddress: false,
  });
  const listings = [
    home("412-sycamore-ln-royston-ga-30662-17c6dgn", "412 Sycamore Ln"),
    { ...home("9-main-st-4b-gainesville-ga-30501-2ab4cde", "9 Main St"), unitNumber: "4B" },
    { ...home("home-in-hartwell-ga-30643-3fg5hjk", "77 Secret Cove Rd"), hideAddress: true },
    home("1-adams-way-buford-ga-30518-4lm6npq", "1 Adams Way"),
  ];
  const json = homesCollectionJsonLd(listings, base);
  const [page, crumbs] = json["@graph"];
  const url = `${base}/homes`;

  it("matches the production output, in key order", () => {
    const prod = "https://adamsrealtyga.com";
    expect(serializeJsonLd(homesCollectionJsonLd(listings.slice(0, 2), prod))).toBe(
      JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "CollectionPage",
            "@id": "https://adamsrealtyga.com/homes#webpage",
            url: "https://adamsrealtyga.com/homes",
            name: "Homes for sale in Georgia",
            isPartOf: { "@id": "https://adamsrealtyga.com/#website" },
            publisher: { "@id": "https://adamsrealtyga.com/#organization" },
            breadcrumb: { "@id": "https://adamsrealtyga.com/homes#breadcrumb" },
            mainEntity: {
              "@type": "ItemList",
              numberOfItems: 2,
              itemListElement: [
                {
                  "@type": "ListItem",
                  position: 1,
                  url: "https://adamsrealtyga.com/homes/412-sycamore-ln-royston-ga-30662-17c6dgn",
                  name: "412 Sycamore Ln",
                },
                {
                  "@type": "ListItem",
                  position: 2,
                  url: "https://adamsrealtyga.com/homes/9-main-st-4b-gainesville-ga-30501-2ab4cde",
                  name: "9 Main St #4B",
                },
              ],
            },
          },
          {
            "@type": "BreadcrumbList",
            "@id": "https://adamsrealtyga.com/homes#breadcrumb",
            itemListElement: [
              {
                "@type": "ListItem",
                position: 1,
                name: "Adams Realty",
                item: "https://adamsrealtyga.com",
              },
              {
                "@type": "ListItem",
                position: 2,
                name: "Homes for sale",
                item: "https://adamsrealtyga.com/homes",
              },
            ],
          },
        ],
      }),
    );
  });

  it("emits one graph with the CollectionPage and its breadcrumbs", () => {
    expect(json["@context"]).toBe("https://schema.org");
    expect(json["@graph"].map((n) => n["@type"])).toEqual(["CollectionPage", "BreadcrumbList"]);
  });

  it("gives the page its @ids and points at the firm and website", () => {
    expect(page["@id"]).toBe(`${url}#webpage`);
    expect(page.url).toBe(url);
    expect(page.name).toBe("Homes for sale in Georgia");
    expect(page.isPartOf).toEqual({ "@id": websiteId(base) });
    expect(page.publisher).toEqual({ "@id": organizationId(base) });
    expect(page.breadcrumb).toEqual({ "@id": `${url}#breadcrumb` });
    expect(page.breadcrumb["@id"]).toBe(crumbs["@id"]);
  });

  it("uses the bare page's own heading, and the phrase it starts with as the breadcrumb", () => {
    expect(HOMES_PAGE_HEADING).toBe(searchHeading(DEFAULT_CRITERIA));
    expect(HOMES_PAGE_CRUMB).toBe(listingNoun(DEFAULT_CRITERIA));
  });

  it("lists each card's absolute URL and street line, in input order, numbered from 1", () => {
    expect(page.mainEntity["@type"]).toBe("ItemList");
    expect(page.mainEntity.numberOfItems).toBe(listings.length);
    expect(page.mainEntity.itemListElement).toEqual([
      {
        "@type": "ListItem",
        position: 1,
        url: `${url}/412-sycamore-ln-royston-ga-30662-17c6dgn`,
        name: "412 Sycamore Ln",
      },
      {
        "@type": "ListItem",
        position: 2,
        url: `${url}/9-main-st-4b-gainesville-ga-30501-2ab4cde`,
        name: "9 Main St #4B",
      },
      {
        "@type": "ListItem",
        position: 3,
        url: `${url}/home-in-hartwell-ga-30643-3fg5hjk`,
        name: "Address withheld by seller",
      },
      {
        "@type": "ListItem",
        position: 4,
        url: `${url}/1-adams-way-buford-ga-30518-4lm6npq`,
        name: "1 Adams Way",
      },
    ]);
  });

  it("follows the cards' order rather than sorting", () => {
    const reversed = homesCollectionJsonLd([...listings].reverse(), base)["@graph"][0].mainEntity;
    expect(reversed.itemListElement.map((i) => i.position)).toEqual([1, 2, 3, 4]);
    expect(reversed.itemListElement.map((i) => i.url)).toEqual(
      [...listings].reverse().map((l) => `${url}/${l.slug}`),
    );
  });

  it("never names a withheld address, its unit included", () => {
    const hidden = { ...listings[2], unitNumber: "12" };
    const out = serializeJsonLd(homesCollectionJsonLd([hidden], base));
    expect(out).toContain("Address withheld by seller");
    expect(out).not.toMatch(/Secret Cove|77 |#12/);
  });

  it("carries nothing else of the cards: no price, status, date or office", () => {
    const cards = listings.map((l) => ({
      ...l,
      listPrice: 350000,
      status: "active",
      listDate: "2026-11-02",
      listOfficeName: "Some Other Realty",
    }));
    const out = homesCollectionJsonLd(cards, base);
    expect(out).toEqual(json);
    expect(serializeJsonLd(out)).not.toMatch(/350000|active|2026-11-02|Some Other Realty/);
  });

  it("has a two-step breadcrumb from the home page, like /areas", () => {
    expect(crumbs).toEqual({
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: site.name, item: base },
        { "@type": "ListItem", position: 2, name: "Homes for sale", item: url },
      ],
    });
  });

  it("has no sameAs and no duplicate @ids, and round-trips", () => {
    const out = serializeJsonLd(json);
    expect(out).not.toContain("sameAs");
    const ids = json["@graph"].map((n) => n["@id"]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(JSON.parse(out)).toEqual(json);
  });

  it("handles a page with no cards (a search that timed out)", () => {
    expect(homesCollectionJsonLd([], base)["@graph"][0].mainEntity).toEqual({
      "@type": "ItemList",
      numberOfItems: 0,
      itemListElement: [],
    });
  });

  it("gives the same output for a trailing-slash base", () => {
    expect(homesCollectionJsonLd(listings, `${base}/`)).toEqual(json);
  });
});
