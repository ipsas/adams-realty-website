import { CALL, type FacetNote, HOA_NOTE, LAKE_NOTE, SCHOOL_ZONE_NOTE } from "@/config/facet-copy";
import { site } from "@/config/site";

/**
 * The six buyer guides (/guides/{slug}): the approved Step 10 copy, as data. The page, its
 * JSON-LD and /llms.txt all read it, so they can't drift apart. No live count, price or date,
 * so the pages never change with the feed. Text may hold `**bold**` and `[label](href)`
 * (src/lib/guides/text.ts). Links to facet and school pages are dropped while those pages may
 * not be indexed (src/lib/guides/resolve.ts). Change GUIDES_UPDATED with the wording.
 */

/** When the guides last changed (YYYY-MM-DD): their lastmod and dateModified. */
export const GUIDES_UPDATED = "2026-12-19";

export type GuideLink = { href: string; label: string };

export type GuideBlock =
  | { p: string }
  | { ul: readonly string[] }
  | { links: readonly GuideLink[] }
  /** Rows of links, each under a label ("Hall County: …"). */
  | { groups: readonly { label: string; links: readonly GuideLink[] }[] }
  | { table: { head: readonly string[]; rows: readonly (readonly string[])[] } };

export type GuideSection = { heading: string; blocks: readonly GuideBlock[] };

export type GuideNote = FacetNote | { id: "general"; text: string };

export type Guide = {
  slug: string;
  /** The whole <title>. */
  title: string;
  h1: string;
  /** The meta description, without the call line it ends with (`guideDescription`). */
  summary: string;
  /** The page as its own breadcrumb. */
  crumb: string;
  /** The opening paragraph. */
  answer: string;
  /** A line under it. */
  intro?: string;
  sections: readonly GuideSection[];
  notes: readonly GuideNote[];
  cta: { heading: string; body: string };
};

export const guides: readonly Guide[] = [
  {
    slug: "primary-on-main-hall-county",
    title: "Primary on Main Homes in Hall County, GA: Buyer Guide",
    h1: 'What Does "Primary on Main" Mean, and How Do You Find These Homes in Hall County?',
    summary:
      "What primary on main means, including two-story homes with a main-level primary suite, in Hall County, GA.",
    crumb: "Primary on Main in Hall County",
    answer: `"Primary on main" means the primary bedroom is on the main level. It includes single-story homes and two-story homes with a main-level primary suite. Adams Realty lists Hall County homes the Georgia MLS feed marks as primary on main, and you can call ${site.phone} to check any listing's layout.`,
    intro:
      'Also called "master on main," "primary bedroom on main," or "main-level primary suite."',
    sections: [
      {
        heading: 'What does "primary on main" mean?',
        blocks: [
          {
            p: '"Primary on main" describes a home where the primary bedroom, often called the master bedroom, is on the main floor, usually with its own bathroom and closet. The other bedrooms can be on the main floor too, or on an upper or lower level.',
          },
        ],
      },
      {
        heading: "Does primary on main mean the home is single-story?",
        blocks: [
          {
            p: 'No. Primary on main includes single-story homes, but it also includes two-story homes and homes with a finished basement where the primary suite is on the main level. If you want a home where every bedroom and the main living spaces are on one floor, sometimes called "one-level living," ask about that specifically, because a primary-on-main listing is not always single-story.',
          },
        ],
      },
      {
        heading: "Why do buyers look for primary on main?",
        blocks: [
          {
            p: "Many buyers want a bedroom they can reach without using stairs, now or later. On a two-story home, a main-level primary suite keeps that bedroom on the main floor while the other bedrooms can stay upstairs.",
          },
        ],
      },
      {
        heading: "How is a home marked as primary on main in Georgia MLS?",
        blocks: [
          {
            p: 'In the Georgia MLS feed, a listing is marked primary on main when its interior features include "Master On Main Level," or when all of its bedrooms are on the main level. Listings where this is not recorded are treated as unknown.',
          },
        ],
      },
      {
        heading: "How do I find primary on main homes in Hall County?",
        blocks: [
          { p: "Start with the Hall County list, then narrow to the area you want:" },
          {
            links: [
              {
                href: "/areas/hall-county/primary-on-main",
                label: "Primary on main homes in Hall County, GA",
              },
              {
                href: "/areas/gainesville/primary-on-main",
                label: "Primary on main homes in Gainesville, GA",
              },
              {
                href: "/areas/flowery-branch/primary-on-main",
                label: "Primary on main homes in Flowery Branch, GA",
              },
              {
                href: "/areas/oakwood/primary-on-main",
                label: "Primary on main homes in Oakwood, GA",
              },
              {
                href: "/areas/buford/primary-on-main",
                label: "Primary on main homes in Buford, GA",
              },
              {
                href: "/areas/lake-lanier/primary-on-main",
                label: "Primary on main homes on Lake Lanier",
              },
              { href: "/areas/hall-county", label: "All Hall County, GA homes for sale" },
            ],
          },
          {
            p: "Each list updates from the Georgia MLS feed and shows only listings the feed marks as primary on main.",
          },
        ],
      },
      {
        heading: "What should I check before I buy a primary on main home?",
        blocks: [
          {
            ul: [
              "Look at the floor plan or walk the home to confirm which floor the primary bedroom is on.",
              "Check whether the other bedrooms are on the main floor or upstairs.",
              "Check the entry: steps at the front door, garage or porch can matter if stairs are a concern.",
              "If the listing does not say, ask the listing agent, or call Adams Realty and we can check the layout with you.",
            ],
          },
        ],
      },
      {
        heading: "Thinking of selling a primary on main home?",
        blocks: [
          {
            p: "If your home has the primary bedroom on the main level, say so clearly in the listing, because buyers search for it. See [selling a home in Hall County, GA](/sell/hall-county).",
          },
        ],
      },
    ],
    notes: [LAKE_NOTE],
    cta: {
      heading: "Questions about a primary on main home?",
      body: `Call Adams Realty at ${site.phone} and an agent can check the layout of any Hall County listing with you.`,
    },
  },
  {
    slug: "no-hoa-homes-hall-county",
    title: "Buying a Home With No HOA in Hall County, GA | Adams Realty",
    h1: "Buying a Home Without an HOA in Hall County, GA",
    summary:
      "Finding homes listed as having no HOA in Hall County, GA, and what to check about covenants before closing.",
    crumb: "No HOA Homes in Hall County",
    answer: `A home with no HOA is not part of a homeowners association, so there are no association dues or HOA rules, though deed covenants may still apply. Adams Realty lists Hall County homes that Georgia MLS lists as having no HOA, and you can call ${site.phone} to confirm a specific home.`,

    sections: [
      {
        heading: "What is an HOA?",
        blocks: [
          {
            p: "A homeowners association (HOA) is an organization that manages shared rules, and sometimes shared areas, for a subdivision or community. Owners in an HOA usually pay dues, and the association's covenants can limit things such as exterior changes, parking, or how the property is used.",
          },
        ],
      },
      {
        heading: 'What does "no HOA" mean?',
        blocks: [
          {
            p: '"No HOA," also called "HOA-free," means the home is not part of a homeowners association, so there is no association to pay dues to or to enforce HOA rules. It does not always mean there are no restrictions at all: recorded deed covenants or local ordinances can still apply.',
          },
        ],
      },
      {
        heading: "How do I find homes with no HOA in Hall County?",
        blocks: [
          { p: "These lists show only homes that Georgia MLS lists as having no HOA:" },
          {
            links: [
              {
                href: "/areas/hall-county/no-hoa",
                label: "Homes listed as having no HOA in Hall County, GA",
              },
              {
                href: "/areas/gainesville/no-hoa",
                label: "Homes listed as having no HOA in Gainesville, GA",
              },
              {
                href: "/areas/flowery-branch/no-hoa",
                label: "Homes listed as having no HOA in Flowery Branch, GA",
              },
              {
                href: "/areas/oakwood/no-hoa",
                label: "Homes listed as having no HOA in Oakwood, GA",
              },
              {
                href: "/areas/buford/no-hoa",
                label: "Homes listed as having no HOA in Buford, GA",
              },
              {
                href: "/areas/lake-lanier/no-hoa",
                label: "Homes listed as having no HOA on Lake Lanier",
              },
              { href: "/areas/hall-county", label: "All Hall County, GA homes for sale" },
            ],
          },
        ],
      },
      {
        heading: "Why might a home with no HOA not appear on these lists?",
        blocks: [
          {
            p: "Georgia MLS does not always record an HOA answer. Listings where the HOA field is blank or not listed are treated as unknown and are left out of the no-HOA lists, so a home missing from a list is not necessarily in an HOA. If a home you like is not on the list, call Adams Realty and we can check it.",
          },
        ],
      },
      {
        heading: "What should I check before buying a home with no HOA?",
        blocks: [
          {
            ul: [
              "Ask for the deed and any recorded covenants or restrictions on the property, and have your closing attorney review them.",
              "Confirm with the listing firm or seller that there is no HOA and no mandatory association fee.",
              "Check local rules that apply to the property, such as county or city ordinances.",
              "If the home is on acreage, ask about any agricultural or conservation covenants on the land.",
            ],
          },
        ],
      },
      {
        heading: "Can a home without an HOA still have restrictions?",
        blocks: [
          {
            p: "Yes. Deed restrictions or covenants recorded on the property can apply even when there is no HOA to enforce them, and county or city ordinances apply either way. Verify covenants, deeds and restrictions before closing.",
          },
        ],
      },
    ],
    notes: [HOA_NOTE, LAKE_NOTE],
    cta: {
      heading: "Want to confirm whether a home has an HOA?",
      body: `Call Adams Realty at ${site.phone} and an agent can check the HOA status of any Hall County listing with you.`,
    },
  },
  {
    slug: "acreage-homes-septic-well-hall-county",
    title: "Acreage Homes in Hall County, GA: Septic and Well Guide",
    h1: "Buying an Acreage Home in Hall County, GA: Septic and Well Questions to Ask",
    summary:
      "Acreage basics in Hall County, GA, including septic and well questions to ask before you buy a home on land.",
    crumb: "Acreage Homes in Hall County",
    answer: `Acreage homes in Hall County, GA sit on larger lots, often 1 acre or more, and many outside public water and sewer lines use a septic system and private well. Adams Realty lists Hall County homes by lot size, from 1 acre to 10 acres or more, and you can call ${site.phone} with questions about a property.`,
    intro: "This is a general buyer guide, not legal, engineering or inspection advice.",
    sections: [
      {
        heading: "What counts as an acreage home?",
        blocks: [
          {
            p: "There is no single definition. On this site, acreage is grouped by lot size from the Georgia MLS feed: 1 acre or more (at least 43,560 sq ft), 5 acres or more, and 10 acres or more. Listings with no lot size recorded are left out of these lists.",
          },
        ],
      },
      {
        heading: "Where can I find acreage homes in Hall County?",
        blocks: [
          {
            links: [
              { href: "/areas/hall-county/1-acre-plus", label: "Hall County homes on 1+ acre" },
              { href: "/areas/hall-county/5-acres-plus", label: "Hall County homes on 5+ acres" },
              { href: "/areas/hall-county/10-acres-plus", label: "Hall County homes on 10+ acres" },
              { href: "/areas/gainesville/1-acre-plus", label: "Gainesville homes on 1+ acre" },
              { href: "/areas/gainesville/5-acres-plus", label: "Gainesville homes on 5+ acres" },
              {
                href: "/areas/flowery-branch/1-acre-plus",
                label: "Flowery Branch homes on 1+ acre",
              },
              {
                href: "/areas/flowery-branch/5-acres-plus",
                label: "Flowery Branch homes on 5+ acres",
              },
              { href: "/areas/oakwood/1-acre-plus", label: "Oakwood homes on 1+ acre" },
              { href: "/areas/oakwood/5-acres-plus", label: "Oakwood homes on 5+ acres" },
              { href: "/areas/buford/1-acre-plus", label: "Buford homes on 1+ acre" },
              { href: "/areas/buford/5-acres-plus", label: "Buford homes on 5+ acres" },
              { href: "/areas/braselton/1-acre-plus", label: "Braselton homes on 1+ acre" },
              { href: "/areas/braselton/5-acres-plus", label: "Braselton homes on 5+ acres" },
              { href: "/areas/lake-lanier/1-acre-plus", label: "Lake Lanier homes on 1+ acre" },
              { href: "/areas/hall-county", label: "All Hall County, GA homes for sale" },
            ],
          },
          { p: "Each list updates from the Georgia MLS feed." },
        ],
      },
      {
        heading: "What septic questions should I ask before buying an acreage home?",
        blocks: [
          {
            ul: [
              "Is the home on a septic system or connected to public sewer?",
              "Where are the septic tank and drain field, and is there a survey or site plan that shows them?",
              "When was the system installed, and are there permits or records for it?",
              "When was the tank last pumped, and has the system been repaired?",
              "Can I have the septic system inspected during due diligence?",
              "If I plan to add bedrooms or an addition, does the current system allow it?",
            ],
          },
          {
            p: "Hall County Environmental Health handles on-site sewage (septic) permits and can look up septic records: [Hall County Environmental Health](https://www.hallcounty.org/192/Environmental-Health) and [Hall County on-site sewage management (septic systems)](https://www.hallcounty.org/197/Land-Use-On-Site-Sewage-Management). If the property is inside a city, ask that city's office which agency keeps its records.",
          },
        ],
      },
      {
        heading: "What well questions should I ask before buying an acreage home?",
        blocks: [
          {
            ul: [
              "Is the home on a private well or connected to public water?",
              "Where is the well, and is there a well permit or drilling record?",
              "How old is the well and pump, and have there been repairs?",
              "Can I have the well's flow rate tested and the water tested during due diligence?",
              "Are there any known water quality issues, and is there a treatment system?",
            ],
          },
          {
            p: "Hall County Environmental Health also handles well permits: [Hall County Well Permits](https://www.hallcounty.org/202/Well-Permits).",
          },
        ],
      },
      {
        heading: "What else should I check on a property with land?",
        blocks: [
          {
            ul: [
              "**Boundaries.** Ask whether a survey is available, and confirm where the property lines are.",
              "**Access.** Check whether the driveway connects directly to a public road or crosses another property by easement.",
              "**Easements and covenants.** Ask your closing attorney to review recorded easements, covenants and restrictions.",
              "**Use.** If you plan to keep animals, farm, or build, check zoning and any restrictions first.",
              "**Flood and drainage.** Ask about drainage, streams and any flood zone on the property.",
            ],
          },
        ],
      },
      {
        heading: "Can I get help checking an acreage listing?",
        blocks: [
          {
            p: "Yes. An Adams Realty agent can go through the listing details with you, point out what the listing says about water, sewer and lot size, and help you plan inspections during due diligence.",
          },
        ],
      },
    ],
    notes: [LAKE_NOTE],
    cta: {
      heading: "Looking at acreage in Hall County?",
      body: `Call Adams Realty at ${site.phone} to talk through an acreage listing, including what it says about septic, well and lot size.`,
    },
  },
  {
    slug: "hall-gwinnett-school-attendance-zones",
    title: "School Attendance Zones in Hall and Gwinnett County, GA",
    h1: "How School Attendance Zones Work in Hall County and Along I-985 and I-85",
    summary:
      "How school attendance zones work in Hall and Gwinnett counties and along I-985 and I-85, with official district links.",
    crumb: "School Attendance Zones",
    answer: `A school attendance zone is the area a school district assigns to a specific school, so a home's schools depend on its address, not its mailing city. Adams Realty lists homes by the high school recorded on each Georgia MLS listing, and you can call ${site.phone} with questions about a listing's school fields.`,

    sections: [
      {
        heading: "What is a school attendance zone?",
        blocks: [
          {
            p: "An attendance zone is the geographic area a school district assigns to a particular elementary, middle or high school. Each district draws its own zones, and a home's assigned schools are set by the district that serves that address.",
          },
        ],
      },
      {
        heading: "Does a mailing address tell me which school a home is zoned for?",
        blocks: [
          {
            p: "Not always. A mailing city can cover more than one school district, and district lines do not always follow city or county lines. Use the property's street address with the official district locator, not the mailing city.",
          },
        ],
      },
      {
        heading: "Which school districts serve Hall County and the I-985/I-85 corridor?",
        blocks: [
          {
            p: "Homes in this area can be served by different districts depending on the address, including Hall County Schools, Gainesville City Schools, Gwinnett County Public Schools, Buford City Schools, Jackson County Schools and Forsyth County Schools. Some districts have their own residency rules; for example, Buford City Schools asks for proof that you live in the Buford City Schools zone when you register.",
          },
        ],
      },
      {
        heading: "Where can I check the school attendance zone for an address?",
        blocks: [
          { p: "Use the official district page for the district that serves the address:" },
          {
            table: {
              head: ["District", "Official attendance zone page"],
              rows: [
                [
                  "Hall County Schools",
                  "[Hall County Schools attendance zones and online locator](https://www.hallco.org/web/school-attendance-zones/)",
                ],
                [
                  "Gainesville City Schools",
                  "[Gainesville City Schools registration and attendance maps](https://www.gcssk12.net/student-registration-enrollment)",
                ],
                [
                  "Gwinnett County Public Schools",
                  "[GCPS School Locator](https://locator.apps.gcpsk12.org/Eligibility)",
                ],
                [
                  "Buford City Schools",
                  "[Buford City Schools student registration and residency requirements](https://www.bufordcityschools.org/apps/pages/index.jsp?uREC_ID=1618164&type=d&pREC_ID=1753319)",
                ],
                [
                  "Jackson County Schools",
                  "[Jackson County School System attendance zones](https://www.jacksonschoolsga.org/school-attendance-zones)",
                ],
                [
                  "Forsyth County Schools",
                  "[Forsyth County Schools GIS boundary planning and school locator](https://www.forsyth.k12.ga.us/district-services/facilities/gis-boundary-planning)",
                ],
              ],
            },
          },
        ],
      },
      {
        heading: "Can school attendance zones change?",
        blocks: [
          {
            p: "Yes. Districts can redraw attendance zones, for example when schools open or enrollment shifts. Check the district's current zone information for the address before you buy, even if a neighbor or an older listing shows a different school.",
          },
        ],
      },
      {
        heading: "How do I find homes by high school attendance zone?",
        blocks: [
          { p: "These pages list homes by the high school recorded on each Georgia MLS listing:" },
          {
            groups: [
              {
                label: "Hall County",
                links: [
                  {
                    href: "/schools/cherokee-bluff-high-school",
                    label: "Cherokee Bluff High School attendance zone",
                  },
                  {
                    href: "/schools/chestatee-high-school",
                    label: "Chestatee High School attendance zone",
                  },
                  {
                    href: "/schools/east-hall-high-school",
                    label: "East Hall High School attendance zone",
                  },
                  {
                    href: "/schools/flowery-branch-high-school",
                    label: "Flowery Branch High School attendance zone",
                  },
                  {
                    href: "/schools/gainesville-high-school",
                    label: "Gainesville High School attendance zone",
                  },
                  {
                    href: "/schools/johnson-high-school",
                    label: "Johnson High School attendance zone",
                  },
                  {
                    href: "/schools/north-hall-high-school",
                    label: "North Hall High School attendance zone",
                  },
                  {
                    href: "/schools/west-hall-high-school",
                    label: "West Hall High School attendance zone",
                  },
                ],
              },
              {
                label: "Gwinnett County",
                links: [
                  {
                    href: "/schools/archer-high-school",
                    label: "Archer High School attendance zone",
                  },
                  {
                    href: "/schools/dacula-high-school",
                    label: "Dacula High School attendance zone",
                  },
                  {
                    href: "/schools/lanier-high-school",
                    label: "Lanier High School attendance zone",
                  },
                  {
                    href: "/schools/mill-creek-high-school",
                    label: "Mill Creek High School attendance zone",
                  },
                  {
                    href: "/schools/mountain-view-high-school",
                    label: "Mountain View High School attendance zone",
                  },
                  {
                    href: "/schools/north-gwinnett-high-school",
                    label: "North Gwinnett High School attendance zone",
                  },
                  {
                    href: "/schools/seckinger-high-school",
                    label: "Seckinger High School attendance zone",
                  },
                ],
              },
              {
                label: "Buford",
                links: [
                  {
                    href: "/schools/buford-high-school",
                    label: "Buford High School attendance zone",
                  },
                ],
              },
              {
                label: "Jackson County",
                links: [
                  {
                    href: "/schools/jackson-county-high-school",
                    label: "Jackson County High School attendance zone",
                  },
                ],
              },
              {
                label: "Barrow County",
                links: [
                  {
                    href: "/schools/winder-barrow-high-school",
                    label: "Winder Barrow High School attendance zone",
                  },
                ],
              },
              {
                label: "Forsyth County",
                links: [
                  {
                    href: "/schools/east-forsyth-high-school",
                    label: "East Forsyth High School attendance zone",
                  },
                  {
                    href: "/schools/forsyth-central-high-school",
                    label: "Forsyth Central High School attendance zone",
                  },
                  {
                    href: "/schools/north-forsyth-high-school",
                    label: "North Forsyth High School attendance zone",
                  },
                  {
                    href: "/schools/south-forsyth-high-school",
                    label: "South Forsyth High School attendance zone",
                  },
                ],
              },
              {
                label: "Dawson County",
                links: [
                  {
                    href: "/schools/dawson-high-school",
                    label: "Dawson High School attendance zone",
                  },
                ],
              },
            ],
          },
          {
            p: "Area hubs: [Hall County, GA homes for sale](/areas/hall-county), [Gainesville, GA homes for sale](/areas/gainesville), [Buford, GA homes for sale](/areas/buford), [Braselton, GA homes for sale](/areas/braselton).",
          },
        ],
      },
    ],
    notes: [SCHOOL_ZONE_NOTE],
    cta: {
      heading: "Questions about a listing's school fields?",
      body: `Call Adams Realty at ${site.phone} and an agent can go through the school fields on any listing with you. The school district confirms the assigned schools for an address.`,
    },
  },
  {
    slug: "lake-lanier-shoreline-dock-permits",
    title: "Lake Lanier Shoreline and Dock Permits: Buyer Basics",
    h1: "Lake Lanier Shoreline and Dock Permit Basics for Buyers",
    summary:
      "Lake Lanier shoreline and dock permit basics under the U.S. Army Corps of Engineers Shoreline Management Plan.",
    crumb: "Lake Lanier Shoreline and Dock Permits",
    answer: `The U.S. Army Corps of Engineers (USACE) manages Lake Lanier shoreline and docks under the Lake Lanier Shoreline Management Plan, and USACE dock permits are not transferable. Adams Realty lists homes the MLS marks on Lake Lanier, and you can call ${site.phone} with questions about a listing's shoreline or dock details.`,
    intro:
      "This is general information, not legal advice. Verify dock permit status and transfer rules for any property directly with USACE.",
    sections: [
      {
        heading: "Who manages the Lake Lanier shoreline?",
        blocks: [
          {
            p: "The U.S. Army Corps of Engineers manages the public land and shoreline around Lake Lanier, mainly through the Lake Lanier Shoreline Management Plan. Official information: [USACE Lake Sidney Lanier Shoreline Management](https://www.sam.usace.army.mil/Missions/Civil-Works/Recreation/Lake-Sidney-Lanier/Shoreline-Management/).",
          },
        ],
      },
      {
        heading: "What is the Lake Lanier Shoreline Management Plan?",
        blocks: [
          {
            p: "It is the Corps' plan for managing, preserving and protecting the lake's shoreline and environment while allowing balanced use of the lakeshore. It includes guidance and policies based on regulations and public input. The Corps' Shoreline Management page links the plan and related rules.",
          },
        ],
      },
      {
        heading: "Do I need a permit for a dock on Lake Lanier?",
        blocks: [
          {
            p: "Private docks and other minor private facilities on the public shoreline are handled through USACE permits. The Corps states that a permit must be issued before any work is done on public property, and that any work or installation on public property must be approved by the Corps. Details: [USACE Lake Lanier Permit Program](https://www.sam.usace.army.mil/Missions/Civil-Works/Recreation/Lake-Sidney-Lanier/Shoreline-Management/Permit-Program/).",
          },
        ],
      },
      {
        heading: "Who can apply for a Lake Lanier shoreline permit?",
        blocks: [
          {
            p: 'According to the Corps\' Permit Program page, individuals who own property adjacent to public lands zoned as "limited development" may apply for a Shoreline Use Permit/License. First-time applicants for new facilities must meet on-site with a ranger, and new owners of existing facilities may apply at the Operation Management Office.',
          },
        ],
      },
      {
        heading: "Does a dock permit transfer to the buyer when a Lake Lanier home is sold?",
        blocks: [
          {
            p: "The Corps states that permits and/or licenses are issued for a maximum of five years and are nontransferable, and that they grant no real estate rights. A new owner of an existing facility may apply for a permit. Because a permit does not automatically carry over, confirm the permit status and what a new owner must do directly with USACE before closing.",
          },
        ],
      },
      {
        heading: "What should I ask before buying a Lake Lanier home with a dock?",
        blocks: [
          {
            ul: [
              "Is there a dock or other shoreline facility, and is there a current USACE permit for it?",
              'Is the shoreline behind the home zoned "limited development"?',
              "What does a new owner need to do to apply for a permit after purchase?",
              "Are there any unpermitted items or past shoreline work to ask about?",
              "Does the listing's waterfront or dock information match what USACE has on record?",
            ],
          },
        ],
      },
      {
        heading: "Where can I see Lake Lanier homes for sale?",
        blocks: [
          {
            links: [
              { href: "/areas/lake-lanier", label: "Lake Lanier homes for sale" },
              {
                href: "/areas/lake-lanier/primary-on-main",
                label: "Lake Lanier homes with the primary bedroom on the main level",
              },
              {
                href: "/areas/lake-lanier/no-hoa",
                label: "Lake Lanier homes listed as having no HOA",
              },
              { href: "/areas/lake-lanier/1-acre-plus", label: "Lake Lanier homes on 1+ acre" },
              { href: "/sell/lake-lanier", label: "Selling a Lake Lanier home" },
            ],
          },
        ],
      },
      {
        heading: "Does owning a Lake Lanier home guarantee a dock?",
        blocks: [
          {
            p: "No. Water frontage and a dock are separate questions from owning a home near the lake, and dock permits depend on USACE rules and the shoreline zoning. Check each listing and confirm with USACE.",
          },
        ],
      },
    ],
    notes: [
      LAKE_NOTE,
      {
        id: "general",
        text: "This guide is general information, not legal advice. Dock permit status, shoreline zoning and permit rules can change. Verify dock permit status and transfer rules for any property directly with the U.S. Army Corps of Engineers.",
      },
    ],
    cta: {
      heading: "Looking at a Lake Lanier home with a dock?",
      body: `Call Adams Realty at ${site.phone} and an agent can go through a listing's shoreline and dock details with you, and point you to USACE to confirm the permit.`,
    },
  },
  {
    slug: "hall-county-vs-gwinnett-property-taxes",
    title: "Hall County vs Gwinnett County Property Taxes: Basics",
    h1: "Hall County vs Gwinnett County Property Taxes: What Buyers Should Know",
    summary:
      "How Georgia property taxes work in Hall and Gwinnett counties: the 40% assessment, homestead exemptions and millage.",
    crumb: "Hall County vs Gwinnett County Property Taxes",
    answer: `In Georgia, property is taxed on 40% of its fair market value, multiplied by millage rates set by local governments and school boards, and a homestead exemption can lower a primary residence's taxable value. Adams Realty can help you compare Hall County and Gwinnett County homes, and you can call ${site.phone} with questions.`,
    intro:
      "This is general information, not tax advice. Tax bills depend on the property, its location and any exemptions, so confirm details with the county.",
    sections: [
      {
        heading: "How are property taxes calculated in Georgia?",
        blocks: [
          {
            p: 'The county assessor appraises a property at its fair market value. In Georgia, property taxes are assessed on 40% of that value; this 40% figure is the assessed value. The assessed value, minus any exemptions, is then multiplied by the millage rates that apply to the property. Hall County\'s Tax Assessors page states it this way: "Property is appraised at 100% of its fair market value, and taxes are assessed on 40% of that value."',
          },
        ],
      },
      {
        heading: "What is a millage rate?",
        blocks: [
          {
            p: "A mill is $1 of tax for every $1,000 of assessed value. A property's total millage rate is the sum of the rates set by the taxing authorities that serve it, which can include the county, the school system, and a city if the property is inside one. Local governments and school boards set their rates each year after required public hearings.",
          },
        ],
      },
      {
        heading: "Why can two homes in the same county have different tax bills?",
        blocks: [
          {
            p: "Because the total millage rate depends on where the home is. A home inside a city can have a different total rate from a home in the unincorporated county, and special districts can add their own rates. The school system that taxes a home also depends on its location. Compare the tax bill for the specific property, not a county average.",
          },
        ],
      },
      {
        heading: "What is a homestead exemption?",
        blocks: [
          {
            p: "A homestead exemption lowers the taxable value of a home that the owner lives in as a primary residence. You have to apply for it, and it does not transfer when a home is sold, so a buyer who will live in the home applies again for the new home. Both counties offer a regular homestead exemption, plus other exemptions with their own requirements, such as senior exemptions.",
          },
          {
            ul: [
              "Hall County: [Hall County homestead exemptions](https://www.hallcounty.org/1285/Hall-County-Homestead-Exemptions) and [Hall County Tax Commissioner exemptions](https://hallcountytax.org/property/exemptions/)",
              "Gwinnett County: [About Gwinnett homestead exemptions](https://www.gwinnetttaxcommissioner.com/property-tax/homestead-exemption/about-homestead-exemptions)",
            ],
          },
        ],
      },
      {
        heading: "Does a seller's tax bill show what I will pay?",
        blocks: [
          {
            p: "Not necessarily. A seller's bill can reflect the seller's homestead exemption and any limits on assessment increases that applied to that owner. After a sale, the assessed value and exemptions can change, so a buyer's bill can be different from the seller's. Ask the county tax offices how this applies to the home you are considering.",
          },
        ],
      },
      {
        heading:
          "Where can I find current Hall County and Gwinnett County millage rates and property records?",
        blocks: [
          {
            table: {
              head: ["Office", "Official page"],
              rows: [
                [
                  "Hall County Tax Assessors",
                  "[Hall County Tax Assessors](https://www.hallcounty.org/239/Tax-Assessors)",
                ],
                [
                  "Hall County Board of Tax Assessors",
                  "[Hall County Board of Tax Assessors](https://www.hallcounty.org/267/Board-of-Tax-Assessors)",
                ],
                [
                  "Hall County Tax Commissioner",
                  "[Hall County Tax Commissioner](https://hallcountytax.org/) and [Hall County millage rates](https://hallcountytax.org/property/millage-rates/)",
                ],
                [
                  "Gwinnett County Assessors' Office",
                  "[Gwinnett County Assessors' Office](https://www.gwinnettcounty.gov/government/departments/county-administrator/assessor) and [Gwinnett Assessors' FAQs](https://www.gwinnettcounty.gov/government/departments/county-administrator/assessor/faqs)",
                ],
                [
                  "Gwinnett County Tax Commissioner",
                  "[Gwinnett County Tax Commissioner](https://www.gwinnetttaxcommissioner.com/home) and [Gwinnett County millage rates](https://www.gwinnetttaxcommissioner.com/property-tax/billing-information/millage-rates)",
                ],
              ],
            },
          },
          {
            p: "This guide does not list millage rates, because they are set each year and differ by taxing district. Use the official pages above for current rates.",
          },
        ],
      },
      {
        heading: "Homes for sale in Hall County and Gwinnett County",
        blocks: [
          {
            groups: [
              {
                label: "Hall County",
                links: [
                  { href: "/areas/hall-county", label: "Hall County, GA homes for sale" },
                  { href: "/areas/gainesville", label: "Gainesville, GA homes for sale" },
                  { href: "/areas/flowery-branch", label: "Flowery Branch, GA homes for sale" },
                  { href: "/areas/oakwood", label: "Oakwood, GA homes for sale" },
                ],
              },
              {
                label: "Gwinnett County",
                links: [
                  { href: "/areas/sugar-hill", label: "Sugar Hill, GA homes for sale" },
                  { href: "/areas/dacula", label: "Dacula, GA homes for sale" },
                ],
              },
              {
                label: "Both counties",
                links: [{ href: "/areas/buford", label: "Buford, GA homes for sale" }],
              },
              {
                label: "Selling",
                links: [
                  { href: "/sell/hall-county", label: "selling a home in Hall County, GA" },
                  { href: "/sell/buford", label: "selling a home in Buford, GA" },
                  { href: "/sell/sugar-hill", label: "selling a home in Sugar Hill, GA" },
                ],
              },
            ],
          },
          {
            p: "Buford listings on this site include homes in Gwinnett and Hall counties, so check which county a specific Buford home is in.",
          },
        ],
      },
    ],
    notes: [
      {
        id: "general",
        text: "This guide is general information, not tax advice. Property tax rules, exemptions and millage rates can change. Confirm assessments, exemptions and tax bills for a specific property with the county tax assessor or tax commissioner.",
      },
    ],
    cta: {
      heading: "Comparing homes in Hall County and Gwinnett County?",
      body: `Call Adams Realty at ${site.phone} and an agent can help you compare listings and point you to the county offices for tax details.`,
    },
  },
];

/** The words on /guides, the list of them. */
export const guidesIndex = {
  title: `Buyer Guides for Hall & Gwinnett Counties, GA | ${site.name}`,
  h1: "Buyer Guides for Hall County and Northern Gwinnett",
  description: `Buyer guides to primary on main, no HOA and acreage homes, school zones, Lake Lanier docks and property taxes. ${CALL}`,
  answer: `These guides answer common questions about buying a home in Hall County and northern Gwinnett County, along I-985 and I-85. For anything they don't cover, call ${site.name} at ${site.phone}.`,
} as const;

export function findGuide(slug: string): Guide | undefined {
  return guides.find((g) => g.slug === slug);
}
