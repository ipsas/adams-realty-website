import type { Facet } from "@/config/facets";
import { env } from "@/lib/env";
import {
  type AgentProfile,
  agentJsonLd,
  agentsCollectionJsonLd,
  areasCollectionJsonLd,
  facetJsonLd,
  type HomesListItem,
  homesCollectionJsonLd,
  organizationJsonLd,
  sellPageJsonLd,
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

/** The firm as a schema.org RealEstateAgent (home, About and Contact pages). */
export function OrganizationJsonLd() {
  return <JsonLd data={organizationJsonLd(env.NEXT_PUBLIC_SITE_URL)} />;
}

/** The site as a schema.org WebSite published by the firm (home page only). */
export function WebSiteJsonLd() {
  return <JsonLd data={websiteJsonLd(env.NEXT_PUBLIC_SITE_URL)} />;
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

/** The area guides hub as a schema.org CollectionPage listing each guide's URL and name (/areas). */
export function AreasCollectionJsonLd({
  areas,
}: {
  areas: readonly { slug: string; name: string }[];
}) {
  return <JsonLd data={areasCollectionJsonLd(areas, env.NEXT_PUBLIC_SITE_URL)} />;
}

/** The bare homes search as a schema.org CollectionPage listing the cards it shows (/homes). */
export function HomesCollectionJsonLd({ listings }: { listings: readonly HomesListItem[] }) {
  return <JsonLd data={homesCollectionJsonLd(listings, env.NEXT_PUBLIC_SITE_URL)} />;
}

/** A facet page as a schema.org CollectionPage listing the cards it shows (/areas/…/no-hoa, /schools/…). */
export function FacetJsonLd({
  facet,
  listings,
}: {
  facet: Facet;
  listings: readonly HomesListItem[];
}) {
  return <JsonLd data={facetJsonLd(facet, listings, env.NEXT_PUBLIC_SITE_URL)} />;
}
