import type { Area } from "@/config/areas";
import type { Facet } from "@/config/facets";
import type { Guide } from "@/config/guides";
import type { SellCopy } from "@/config/sell-copy";
import { env } from "@/lib/env";
import {
  type AgentProfile,
  agentJsonLd,
  agentsCollectionJsonLd,
  areaJsonLd,
  areasCollectionJsonLd,
  breadcrumbJsonLd,
  facetJsonLd,
  guideJsonLd,
  guidesCollectionJsonLd,
  homesCollectionJsonLd,
  type ListedHome,
  organizationJsonLd,
  type PageRef,
  sellPageJsonLd,
  sellPlaceJsonLd,
  serializeJsonLd,
  websiteJsonLd,
} from "@/lib/json-ld";

export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}

/** The firm as a schema.org RealEstateAgent: once per page, from the root layout only. */
export function OrganizationJsonLd() {
  return <JsonLd data={organizationJsonLd(env.NEXT_PUBLIC_SITE_URL)} />;
}

/** The site as a schema.org WebSite published by the firm (home page only). */
export function WebSiteJsonLd() {
  return <JsonLd data={websiteJsonLd(env.NEXT_PUBLIC_SITE_URL)} />;
}

/** Breadcrumbs for a page with no graph of its own: the home page, then `crumbs`, ending with the page. */
export function BreadcrumbJsonLd({ crumbs }: { crumbs: readonly PageRef[] }) {
  return <JsonLd data={breadcrumbJsonLd(crumbs, env.NEXT_PUBLIC_SITE_URL)} />;
}

/** An agent as a schema.org Person working for the firm (agent profile page). */
export function AgentJsonLd({ agent }: { agent: AgentProfile }) {
  return <JsonLd data={agentJsonLd(agent, env.NEXT_PUBLIC_SITE_URL)} />;
}

/** The agents index as a schema.org CollectionPage listing the agents' Person @ids (/agents). */
export function AgentsCollectionJsonLd({ agents }: { agents: readonly { slug: string }[] }) {
  return <JsonLd data={agentsCollectionJsonLd(agents, env.NEXT_PUBLIC_SITE_URL)} />;
}

/** /sell as a schema.org WebPage with its breadcrumbs and the firm's selling Service (/sell). */
export function SellJsonLd() {
  return <JsonLd data={sellPageJsonLd(env.NEXT_PUBLIC_SITE_URL)} />;
}

/** A seller page as a schema.org WebPage with its breadcrumbs and the free market analysis (/sell/[slug]). */
export function SellPlaceJsonLd({ path, copy }: { path: string; copy: SellCopy }) {
  return <JsonLd data={sellPlaceJsonLd(path, copy, env.NEXT_PUBLIC_SITE_URL)} />;
}

/** The buyer guides as a schema.org CollectionPage (/guides). */
export function GuidesCollectionJsonLd({
  name,
  guides,
}: {
  name: string;
  guides: readonly Guide[];
}) {
  return <JsonLd data={guidesCollectionJsonLd(name, guides, env.NEXT_PUBLIC_SITE_URL)} />;
}

/** A buyer guide as a schema.org Article with its breadcrumbs and questions (/guides/[slug]). */
export function GuideJsonLd({ guide }: { guide: Guide }) {
  return <JsonLd data={guideJsonLd(guide, env.NEXT_PUBLIC_SITE_URL)} />;
}

/** The area guides hub as a schema.org CollectionPage listing each guide's URL and name (/areas). */
export function AreasCollectionJsonLd({
  areas,
}: {
  areas: readonly { slug: string; name: string }[];
}) {
  return <JsonLd data={areasCollectionJsonLd(areas, env.NEXT_PUBLIC_SITE_URL)} />;
}

/** A guide as a schema.org Place with its breadcrumbs (/areas/[slug], the corridor's guides only). */
export function AreaJsonLd({ area }: { area: Area }) {
  return <JsonLd data={areaJsonLd(area, env.NEXT_PUBLIC_SITE_URL)} />;
}

/** The bare homes search as a schema.org CollectionPage listing the site's landing pages (/homes). */
export function HomesCollectionJsonLd({ pages }: { pages: readonly PageRef[] }) {
  return <JsonLd data={homesCollectionJsonLd(pages, env.NEXT_PUBLIC_SITE_URL)} />;
}

/** A facet page as a schema.org CollectionPage listing the cards it shows (/areas/…/no-hoa, /schools/…). */
export function FacetJsonLd({ facet, homes }: { facet: Facet; homes: readonly ListedHome[] }) {
  return <JsonLd data={facetJsonLd(facet, homes, env.NEXT_PUBLIC_SITE_URL)} />;
}
