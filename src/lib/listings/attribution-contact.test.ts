import { describe, expect, it } from "vitest";
import { agentEmailOverrides } from "@/config/agent-email-overrides";
import { listingContact } from "./attribution-contact";

const OFFICE_PHONE = "706-246-0053";
const OFFICE_EMAIL = "contracts.adamsrealty@gmail.com";

describe("listingContact", () => {
  it("falls back to the office contact on the firm's own listing with neither field", () => {
    expect(
      listingContact({ attributionPhone: null, attributionEmail: null, isCompanyListing: true }),
    ).toEqual({ phone: OFFICE_PHONE, email: OFFICE_EMAIL });
  });

  it("fills each field on its own: the office phone with the listing's own email", () => {
    expect(
      listingContact({
        attributionPhone: " ",
        attributionEmail: "avery.adamsrealty@gmail.com",
        isCompanyListing: true,
      }),
    ).toEqual({ phone: OFFICE_PHONE, email: "avery.adamsrealty@gmail.com" });
  });

  it("formats a raw 10-digit phone, and is idempotent", () => {
    const contact = listingContact({ attributionPhone: "8505723287", attributionEmail: null });
    expect(contact.phone).toBe("850-572-3287");
    expect(listingContact({ attributionPhone: contact.phone, attributionEmail: null }).phone).toBe(
      "850-572-3287",
    );
    const office = listingContact({
      attributionPhone: null,
      attributionEmail: null,
      isCompanyListing: true,
    });
    expect(
      listingContact({
        attributionPhone: office.phone,
        attributionEmail: office.email,
        isCompanyListing: true,
      }),
    ).toEqual(office);
  });

  it("never fills in another firm's listing", () => {
    expect(
      listingContact({ attributionPhone: null, attributionEmail: null, isCompanyListing: false }),
    ).toEqual({ phone: null, email: null });
    expect(listingContact({ attributionPhone: null, attributionEmail: null })).toEqual({
      phone: null,
      email: null,
    });
  });

  it("tolerates cached card data without the attribution fields", () => {
    expect(
      listingContact({
        attributionPhone: undefined,
        attributionEmail: undefined,
        isCompanyListing: true,
      }),
    ).toEqual({ phone: OFFICE_PHONE, email: OFFICE_EMAIL });
    expect(
      listingContact({
        attributionPhone: undefined,
        attributionEmail: undefined,
        isCompanyListing: false,
      }),
    ).toEqual({ phone: null, email: null });
  });

  it("gives a hidden agent's listing the office contact, never the feed's", () => {
    const hers = {
      attributionPhone: "7065550199",
      attributionEmail: "Agent.Direct@Example.com",
      isCompanyListing: true,
      listAgentId: "agent-id",
      listAgentMlsId: "NORRISERIKA",
    };
    expect(listingContact(hers)).toEqual({
      phone: "706-555-0199",
      email: "agent.direct@example.com",
    });
    expect(listingContact({ ...hers, listAgentHidden: true })).toEqual({
      phone: OFFICE_PHONE,
      email: OFFICE_EMAIL,
    });
    // Idempotent, like every displayed contact.
    const office = listingContact({ ...hers, listAgentHidden: true });
    expect(
      listingContact({
        attributionPhone: office.phone,
        attributionEmail: office.email,
        isCompanyListing: true,
        listAgentHidden: true,
      }),
    ).toEqual(office);
    // An override (Andrea's) never brings a hidden agent's listing an agent's email.
    const [andrea] = agentEmailOverrides;
    expect(
      listingContact({ ...hers, listAgentMlsId: andrea.mlsAgentId, listAgentHidden: true }).email,
    ).toBe(OFFICE_EMAIL);
  });

  it("never gives another firm's hidden-agent listing the office contact (R&R 12d)", () => {
    expect(
      listingContact({
        attributionPhone: "7065550199",
        attributionEmail: "agent@example.com",
        isCompanyListing: false,
        listAgentHidden: true,
      }),
    ).toEqual({ phone: null, email: null });
  });

  it("works as before when the flag is false or missing", () => {
    const l = { attributionPhone: "7065550199", attributionEmail: null, isCompanyListing: true };
    expect(listingContact({ ...l, listAgentHidden: false })).toEqual(listingContact(l));
    expect(listingContact({ ...l, listAgentHidden: null })).toEqual(listingContact(l));
  });

  it("still uses Andrea's email override over the feed's email", () => {
    const [andrea] = agentEmailOverrides;
    expect(
      listingContact({
        attributionPhone: null,
        attributionEmail: "andrea.adamsreatly@gmail.com",
        isCompanyListing: true,
        listAgentId: null,
        listAgentMlsId: andrea.mlsAgentId,
      }).email,
    ).toBe(andrea.email);
    expect(
      listingContact({
        attributionPhone: null,
        attributionEmail: "andrea.adamsreatly@gmail.com",
        listAgentId: andrea.agentId,
      }).email,
    ).toBe(andrea.email);
  });
});
