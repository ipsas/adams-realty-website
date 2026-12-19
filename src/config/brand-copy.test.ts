import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { BRAND_LEGAL_NAME } from "./brand";
import {
  CONTACT_DESCRIPTION,
  CONTACT_TITLE,
  HOME_DESCRIPTION,
  HOME_EYEBROW,
  HOME_EYEBROW_PARTS,
  HOME_TITLE,
} from "./brand-copy";
import { site } from "./site";

// The pages' data, auth and UI modules: stubbed so importing a page needs no database or env.
const Stub = () => null;
vi.mock("next/image", () => ({ default: Stub }));
vi.mock("next/link", () => ({ default: Stub }));
vi.mock("@/components/listings/listing-card", () => ({ ListingCard: Stub }));
vi.mock("@/components/listings/contact-form", () => ({ ContactForm: Stub }));
vi.mock("@/components/content/contact-methods", () => ({ ContactMethods: Stub }));
vi.mock("@/components/search/hero-search", () => ({ HeroSearch: Stub }));
vi.mock("@/components/seo/json-ld", () => ({ OrganizationJsonLd: Stub }));
vi.mock("@/components/ui/avatar", () => ({ Avatar: Stub }));
vi.mock("@/components/ui/button", () => ({ LinkButton: Stub }));
vi.mock("@/components/ui/photo", () => ({ Photo: Stub }));
vi.mock("@/components/ui/section", () => ({ Container: Stub, SectionHeading: Stub }));
vi.mock("@/lib/agents/queries", () => ({ getAgents: async () => [] }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => null }));
vi.mock("@/lib/listings/cached", () => ({
  getCachedCorridorSummaries: async () => [],
  getCachedFeaturedListings: async () => [],
  getCachedMarketStats: async () => ({}),
  getCachedNewestListings: async () => [],
}));
vi.mock("@/lib/listings/places-index", () => ({ NO_HOMES_FOR_SALE: "" }));
vi.mock("@/lib/listings/queries", () => ({ FEATURED_MIN: 4 }));

const HOME_PAGE = fileURLToPath(new URL("../app/(site)/page.tsx", import.meta.url));

describe("BR-B1 brand copy", () => {
  it("keeps the legal name in one place", () => {
    expect(BRAND_LEGAL_NAME).toBe("Adams Realty, Inc.");
    expect(site.legalName).toBe(BRAND_LEGAL_NAME);
  });

  it("matches the approved strings", () => {
    expect(HOME_TITLE).toBe(
      "Adams Realty, Inc. | Gainesville & Lake Lanier, GA Real Estate Brokerage",
    );
    expect(HOME_DESCRIPTION).toBe(
      "Adams Realty, Inc. is a Northeast Georgia real estate brokerage with homes, land, farms and lake property around Gainesville and Lake Lanier, from Georgia MLS.",
    );
    expect(HOME_EYEBROW).toBe("Adams Realty, Inc. · Northeast Georgia");
    expect(CONTACT_TITLE).toBe("Contact Adams Realty, Inc. | Northeast Georgia Real Estate");
    expect(CONTACT_DESCRIPTION).toBe(
      "Call Adams Realty, Inc. at (706) 246-0053 or send a message. We help people buy and sell homes and land around Gainesville and Lake Lanier.",
    );
  });

  it("never names the office's town, which only the footer does", () => {
    for (const copy of [
      HOME_TITLE,
      HOME_DESCRIPTION,
      HOME_EYEBROW,
      CONTACT_TITLE,
      CONTACT_DESCRIPTION,
    ]) {
      expect(copy).not.toMatch(/royston|franklin/i);
    }
  });

  it("keeps the descriptions within a search snippet", () => {
    expect(HOME_DESCRIPTION.length).toBeLessThanOrEqual(160);
    expect(CONTACT_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });

  it("builds the eyebrow from its two halves", () => {
    expect(HOME_EYEBROW_PARTS).toEqual(["Adams Realty, Inc.", "Northeast Georgia"]);
    expect(HOME_EYEBROW).toBe(HOME_EYEBROW_PARTS.join(" · "));
  });

  it("is the home page's title and description", async () => {
    const { metadata } = await import("@/app/(site)/page");
    expect(metadata.title).toEqual({ absolute: HOME_TITLE });
    expect(metadata.description).toBe(HOME_DESCRIPTION);
  });

  it("is the contact page's title and description", async () => {
    const { metadata } = await import("@/app/(site)/contact/page");
    expect(metadata.title).toEqual({ absolute: CONTACT_TITLE });
    expect(metadata.description).toBe(CONTACT_DESCRIPTION);
  });

  it("is the home page hero's eyebrow", () => {
    const source = readFileSync(HOME_PAGE, "utf8");
    expect(source).toContain("{HOME_EYEBROW}");
    expect(source).toContain("data-line1={HOME_EYEBROW_PARTS[0]}");
    expect(source).toContain("data-line2={HOME_EYEBROW_PARTS[1]}");
    expect(source).toContain('aria-hidden="true"');
    expect(source).toContain("@max-[34em]:sr-only");
    expect(source).toContain("@min-[34em]:hidden");
    expect(source).not.toContain("Straight from {site.mls.name}");
    expect(source).not.toContain('{" · "}');
  });
});
