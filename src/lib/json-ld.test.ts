import { describe, expect, it } from "vitest";
import { areas } from "@/config/areas";
import { corridorAreas, CORRIDOR_SLUGS, isCorridorSlug } from "@/config/corridor";
import { facetAt, facets } from "@/config/facets";
import { site } from "@/config/site";
import { emptyStats, groupByRegion } from "@/lib/areas/stats";
import { landingPages } from "@/lib/facets/pages";
import { searchHeading } from "@/lib/search/heading";
import { DEFAULT_CRITERIA, listingNoun } from "@/lib/search/params";
import {
  AGENTS_PAGE_TITLE,
  AREAS_PAGE_TITLE,
  type AgentProfile,
  agentId,
  agentJsonLd,
  agentsCollectionJsonLd,
  areaJsonLd,
  areasCollectionJsonLd,
  breadcrumbJsonLd,
  facetJsonLd,
  firmRef,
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
    expect(json.url).toBe(base);
    expect(json.telephone).toBe("+1-706-246-0053");
    expect(json.email).toBe(site.email);
  });

  it("has no postal address, and names neither Royston nor Franklin County", () => {
    expect("address" in json).toBe(false);
    expect(serializeJsonLd(json)).not.toMatch(/royston|franklin|30662/i);
  });

  it("has a stable @id without a double slash", () => {
    expect(json["@id"]).toBe(organizationId(base));
    expect(json["@id"]).toBe(`${base}/#real-estate-agent`);
    expect(organizationJsonLd(base)["@id"]).toBe(json["@id"]);
    expect(organizationJsonLd(`${base}/`)["@id"]).toBe(`${base}/#real-estate-agent`);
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

  it("serves the eight towns and lake as cities, then Hall County, each in Georgia", () => {
    const containedInPlace = { "@type": "State", name: "Georgia" };
    expect(json.areaServed).toEqual([
      ...[
        "Gainesville",
        "Flowery Branch",
        "Oakwood",
        "Buford",
        "Sugar Hill",
        "Braselton",
        "Dacula",
        "Lake Lanier",
      ].map((name) => ({ "@type": "City", name, containedInPlace })),
      { "@type": "AdministrativeArea", name: "Hall County", containedInPlace },
    ]);
  });

  it("serves exactly the corridor (src/config/corridor.ts)", () => {
    expect(json.areaServed.map((a) => a.name).sort()).toEqual(
      corridorAreas.map((a) => a.name).sort(),
    );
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
      "@id": "https://adamsrealtyga.com/#real-estate-agent",
      url: "https://adamsrealtyga.com",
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
    // The root layout renders it for every page, with no per-page input.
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
    expect(business["@id"]).toBe("https://adamsrealtyga.com/#real-estate-agent");
    expect(business.alternateName).toEqual(["Adams Realty, Inc."]);
    expect(business.alternateName[0]).toBe(business.legalName);
    expect(business.name).toBe("Adams Realty");
    expect(business.legalName).toBe("Adams Realty, Inc.");
    expect(business.url).toBe("https://adamsrealtyga.com");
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
      publisher: { "@id": "https://adamsrealtyga.com/#real-estate-agent" },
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
    expect(person.worksFor["@id"]).toBe("https://adamsrealtyga.com/#real-estate-agent");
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
    expect(organizationJsonLd(slashed)["@id"]).toBe("https://adamsrealtyga.com/#real-estate-agent");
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
    expect(page.publisher).toEqual({ "@id": `${base}/#real-estate-agent` });
    expect(page.provider).toEqual(firmRef(base));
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
    expect(out.match(/"RealEstateAgent"/g)).toHaveLength(1); // the provider's reference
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

describe("firmRef", () => {
  it("points at the sitewide node, with the name and phone it has there", () => {
    const firm = organizationJsonLd(base);
    expect(firmRef(base)).toEqual({
      "@type": "RealEstateAgent",
      "@id": `${base}/#real-estate-agent`,
      name: "Adams Realty",
      telephone: "+1-706-246-0053",
    });
    expect(firm).toMatchObject(firmRef(base));
    expect(firmRef(`${base}/`)).toEqual(firmRef(base));
  });
});

describe("breadcrumbJsonLd", () => {
  it("starts at the home page and ends at the page itself", () => {
    const crumbs = [
      { name: "Our agents", path: "/agents" },
      { name: "Andrea Anderegg", path: "/agents/andrea-anderegg" },
    ];
    const json = breadcrumbJsonLd(crumbs, base);
    const url = `${base}/agents/andrea-anderegg`;
    expect(json).toEqual({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: site.name, item: base },
        { "@type": "ListItem", position: 2, name: "Our agents", item: `${base}/agents` },
        { "@type": "ListItem", position: 3, name: "Andrea Anderegg", item: url },
      ],
    });
    expect(breadcrumbJsonLd(crumbs, `${base}/`)).toEqual(json);
  });
});

describe("facetJsonLd", () => {
  const card = (slug: string, addressLine1: string, listPrice: number) => ({
    slug,
    addressLine1,
    listPrice,
    unitNumber: null as string | null,
    hideAddress: false,
  });
  const cards = [
    card("1-oak-st", "1 Oak St", 500_000),
    { ...card("withheld", "2 Elm St", 425_000), unitNumber: "12", hideAddress: true },
    { ...card("9-main-st-4b", "9 Main St", 310_500), unitNumber: "4B" },
  ];
  const graph = (path: string) => facetJsonLd(facetAt(path)!, cards, base)["@graph"];

  it("is a CollectionPage of the firm's site, provided by the firm", () => {
    const [page] = graph("/areas/buford/no-hoa");
    const url = `${base}/areas/buford/no-hoa`;
    expect(page).toEqual({
      "@type": "CollectionPage",
      "@id": `${url}#webpage`,
      url,
      name: "No HOA Homes for Sale in Buford, GA",
      isPartOf: { "@id": websiteId(base) },
      publisher: { "@id": organizationId(base) },
      provider: {
        "@type": "RealEstateAgent",
        "@id": organizationId(base),
        name: "Adams Realty",
        telephone: "+1-706-246-0053",
      },
      breadcrumb: { "@id": `${url}#breadcrumb` },
      mainEntity: expect.objectContaining({ "@type": "ItemList", numberOfItems: 3 }),
    });
  });

  it("lists the cards exactly: same homes, order, links, street lines and prices", () => {
    const item = (position: number, slug: string, name: string, price: number) => {
      const url = `${base}/homes/${slug}`;
      return {
        "@type": "ListItem",
        position,
        url,
        name,
        item: {
          "@type": "RealEstateListing",
          "@id": `${url}#listing`,
          url,
          name,
          offers: { "@type": "Offer", price, priceCurrency: "USD" },
        },
      };
    };
    const [page] = graph("/schools/buford-high-school");
    expect(page.mainEntity.itemListElement).toEqual([
      item(1, "1-oak-st", "1 Oak St", 500_000),
      item(2, "withheld", "Address withheld by seller", 425_000),
      item(3, "9-main-st-4b", "9 Main St #4B", 310_500),
    ]);
  });

  it("never names a withheld address, its unit included, or who sells a home", () => {
    const out = serializeJsonLd(graph("/areas/buford/no-hoa"));
    expect(out).not.toMatch(/Elm St|#12/);
    expect(out).not.toMatch(/offeredBy|"seller"/);
  });

  it("puts a feature under its guide, and a school under the area guides", () => {
    const crumbs = (path: string) =>
      graph(path)[1].itemListElement.map((c) => [c.position, c.name, c.item]);
    expect(crumbs("/areas/hall-county/10-acres-plus")).toEqual([
      [1, "Area guides", `${base}/areas`],
      [2, "Hall County", `${base}/areas/hall-county`],
      [3, "Homes on 10+ acres", `${base}/areas/hall-county/10-acres-plus`],
    ]);
    expect(crumbs("/schools/buford-high-school")).toEqual([
      [1, "Area guides", `${base}/areas`],
      [2, "Buford High School", `${base}/schools/buford-high-school`],
    ]);
  });
});

describe("areaJsonLd", () => {
  const guide = (slug: string) =>
    areaJsonLd(
      areas.find((a) => a.slug === slug)!,
      base,
    );

  it("is the town as a Place in its counties, and the breadcrumbs the page shows", () => {
    const [place, crumbs] = guide("buford")["@graph"];
    expect(place).toMatchObject({
      "@type": "Place",
      "@id": `${base}/areas/buford#place`,
      name: "Buford",
      address: { addressLocality: "Buford", addressRegion: "GA", addressCountry: "US" },
    });
    expect(place).not.toHaveProperty("telephone");
    expect(crumbs).toEqual({
      "@type": "BreadcrumbList",
      "@id": `${base}/areas/buford#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Area guides", item: `${base}/areas` },
        { "@type": "ListItem", position: 2, name: "Buford", item: `${base}/areas/buford` },
      ],
    });
  });

  it("is an AdministrativeArea of the state for a county guide, with no town", () => {
    const [place] = guide("hall-county")["@graph"];
    expect(place).toMatchObject({
      "@type": "AdministrativeArea",
      containedInPlace: { "@type": "State", name: "Georgia" },
    });
    expect(serializeJsonLd(place)).not.toContain("addressLocality");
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
    expect(json.telephone).toBe("+1-706-246-0053");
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
    const agent = { ...andrea, slug: "emily-cooper", name: "Emily Cooper" };
    const json = agentJsonLd({ ...agent, title: null, phone: null, photoUrl: null }, base);
    expect("jobTitle" in json).toBe(false);
    expect("telephone" in json).toBe(false);
    expect("image" in json).toBe(false);
    expect(json.email).toBe(andrea.email);
    expect(JSON.parse(JSON.stringify(json))).toEqual(json);
  });

  it("emits the office phone for agents who take calls at the office", () => {
    expect(agentJsonLd({ ...andrea, phone: site.phone }, base).telephone).toBe("+1-706-246-0053");
    const emily = { ...andrea, slug: "emily-cooper", name: "Emily Cooper", phone: site.phone };
    expect(agentJsonLd(emily, base).telephone).toBe("+1-706-246-0053");
  });

  describe("the broker's Person", () => {
    // Her cell is only ever an attribution line (on her page and the firm's own listings):
    // the schema gives the office line, the one the firm node gives.
    const office = organizationJsonLd(base).telephone;

    it("gives the office line, not the broker's cell, whatever her profile holds", () => {
      expect(site.broker.slug).toBe(andrea.slug);
      for (const phone of [site.broker.cell, "(850) 572-3287", "850.572.3287", null]) {
        const json = agentJsonLd({ ...andrea, phone }, base);
        expect(json.telephone).toBe("+1-706-246-0053");
        expect(json.telephone).toBe(office);
      }
    });

    it("leaves the cell out of every ld+json block on her page", () => {
      // /agents/andrea-anderegg: the firm (root layout), her Person and the breadcrumbs.
      const blocks = [
        organizationJsonLd(base),
        agentJsonLd(andrea, base),
        breadcrumbJsonLd(
          [
            { name: AGENTS_PAGE_TITLE, path: "/agents" },
            { name: andrea.name, path: `/agents/${andrea.slug}` },
          ],
          base,
        ),
      ].map(serializeJsonLd);
      for (const html of blocks) {
        expect(html.replace(/\D/g, "")).not.toContain("8505723287");
        expect(html).not.toMatch(/850\D{0,3}572\D{0,3}3287/);
      }
    });

    it("is the broker by her page, or by a profile that carries her cell", () => {
      const elsewhere = { ...andrea, slug: "andrea-a" };
      expect(agentJsonLd(elsewhere, base).telephone).toBe("+1-706-246-0053");
    });

    it("leaves other agents' own numbers alone", () => {
      const avery = { ...andrea, slug: "avery-mcgarity", name: "Avery McGarity" };
      expect(agentJsonLd({ ...avery, phone: "(706) 555-0142" }, base).telephone).toBe(
        "+1-706-555-0142",
      );
    });

    it("follows the settings it is given", () => {
      const settings = {
        name: "Firm",
        phone: "(404) 555-0100",
        broker: { name: "B", slug: "b-broker", cell: "(404) 555-0199" },
      };
      expect(agentJsonLd({ ...andrea, slug: "b-broker" }, base, settings).telephone).toBe(
        "+1-404-555-0100",
      );
      // Andrea isn't this firm's broker, and her number isn't its broker's cell.
      expect(agentJsonLd(andrea, base, settings).telephone).toBe("+1-850-572-3287");
      const noCell = { ...settings, broker: { name: "B", slug: "b-broker" } };
      expect(agentJsonLd(andrea, base, noCell).telephone).toBe("+1-850-572-3287");
    });
  });
});

describe("an agent's license", () => {
  const agent: AgentProfile = {
    slug: "a",
    name: "A",
    title: null,
    phone: null,
    email: "a@x.com",
    photoUrl: null,
  };

  it("is a credential only when the agent has one, as on their page", () => {
    expect(agentJsonLd({ ...agent, licenseNumber: "123456" }, base).hasCredential).toEqual({
      "@type": "EducationalOccupationalCredential",
      credentialCategory: "license",
      identifier: "123456",
    });
    for (const licenseNumber of [null, undefined, ""]) {
      expect("hasCredential" in agentJsonLd({ ...agent, licenseNumber }, base)).toBe(false);
    }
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
    expect(page.provider).toEqual(firmRef(base));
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

describe("homesCollectionJsonLd", () => {
  // What the bare /homes page passes: the guides, then the facet pages.
  const pages = landingPages(facets.map((facet) => ({ facet })));
  const json = homesCollectionJsonLd(pages, base);
  const [page, crumbs] = json["@graph"];

  it("matches the production output, in key order", () => {
    const prod = "https://adamsrealtyga.com";
    expect(serializeJsonLd(homesCollectionJsonLd(pages.slice(0, 1), prod))).toBe(
      JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "CollectionPage",
            "@id": "https://adamsrealtyga.com/homes#webpage",
            url: "https://adamsrealtyga.com/homes",
            name: "Homes for sale in Georgia",
            isPartOf: { "@id": "https://adamsrealtyga.com/#website" },
            publisher: { "@id": "https://adamsrealtyga.com/#real-estate-agent" },
            provider: {
              "@type": "RealEstateAgent",
              "@id": "https://adamsrealtyga.com/#real-estate-agent",
              name: "Adams Realty",
              telephone: "+1-706-246-0053",
            },
            breadcrumb: { "@id": "https://adamsrealtyga.com/homes#breadcrumb" },
            mainEntity: {
              "@type": "ItemList",
              numberOfItems: 1,
              itemListElement: [
                {
                  "@type": "ListItem",
                  position: 1,
                  url: "https://adamsrealtyga.com/areas/gainesville",
                  name: "Gainesville",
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

  it("uses the bare page's own heading, and the phrase it starts with as the breadcrumb", () => {
    expect(HOMES_PAGE_HEADING).toBe(searchHeading(DEFAULT_CRITERIA));
    expect(HOMES_PAGE_CRUMB).toBe(listingNoun(DEFAULT_CRITERIA));
    expect(page.name).toBe(HOMES_PAGE_HEADING);
    expect(crumbs.itemListElement.map((c) => c.name)).toEqual([site.name, HOMES_PAGE_CRUMB]);
  });

  it("lists the nine guides and 59 facet pages, numbered from 1, and no listing", () => {
    const items = page.mainEntity.itemListElement;
    expect(page.mainEntity.numberOfItems).toBe(68);
    expect(items.map((i) => i.position)).toEqual(Array.from({ length: 68 }, (_, i) => i + 1));
    expect(items.map((i) => i.url)).toEqual([
      ...corridorAreas.map((a) => `${base}/areas/${a.slug}`),
      ...facets.map((f) => `${base}${f.path}`),
    ]);
    expect(items.every((i) => i.name)).toBe(true);
    const out = serializeJsonLd(json);
    expect(out).not.toMatch(/\/homes\/|RealEstateListing|"offers"|"price"/);
  });

  it("has no sameAs and no duplicate @ids, and round-trips", () => {
    const out = serializeJsonLd(json);
    expect(out).not.toContain("sameAs");
    const ids = json["@graph"].map((n) => n["@id"]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(JSON.parse(out)).toEqual(json);
  });

  it("gives the same output for a trailing-slash base", () => {
    expect(homesCollectionJsonLd(pages, `${base}/`)).toEqual(json);
  });
});

describe("every indexed page's schema", () => {
  const card = {
    slug: "1-oak-st-buford-ga-30518-4lm6npq",
    addressLine1: "1 Oak St",
    unitNumber: null,
    hideAddress: false,
    listPrice: 500_000,
  };
  const guides = corridorAreas.map((a) => areas.find((x) => x.slug === a.slug)!);
  const nodes: [string, unknown][] = [
    ["organization", organizationJsonLd(base)],
    ["website", websiteJsonLd(base)],
    ["sell", sellPageJsonLd(base)],
    ["agents", agentsCollectionJsonLd([{ slug: site.broker.slug }], base)],
    ["areas", areasCollectionJsonLd(guides, base)],
    ["homes", homesCollectionJsonLd(landingPages(facets.map((facet) => ({ facet }))), base)],
    ["contact", breadcrumbJsonLd([{ name: "Contact", path: "/contact" }], base)],
    ...guides.map((g): [string, unknown] => [`guide ${g.slug}`, areaJsonLd(g, base)]),
    ...facets.map((f): [string, unknown] => [f.path, facetJsonLd(f, [card], base)]),
  ];

  it.each(nodes)("%s never names Royston or Franklin County", (_name, json) => {
    expect(serializeJsonLd(json)).not.toMatch(/royston|franklin|30662|mill st/i);
  });

  it.each(nodes)("%s gives the firm no address, and one phone", (_name, json) => {
    const firms: Record<string, unknown>[] = [];
    JSON.stringify(json, (_key, value) => {
      if (value?.["@type"] === "RealEstateAgent") firms.push(value);
      return value;
    });
    for (const firm of firms) {
      expect(firm["@id"]).toBe(`${base}/#real-estate-agent`);
      expect(firm).not.toHaveProperty("address");
      expect(firm.telephone).toBe("+1-706-246-0053");
    }
  });
});
