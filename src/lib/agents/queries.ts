import { and, asc, eq, sql } from "drizzle-orm";
import { cache } from "react";
import { shownServiceAreas } from "@/config/corridor";
import { db } from "@/db";
import { agents, listings } from "@/db/schema";
import { displayAgentEmail } from "@/lib/agents/display-email";
import { agentNotHiddenSql } from "@/lib/agents/hidden";
import { publicListing } from "@/lib/listings/visibility";
import { soldWithin } from "@/lib/search/query";

export async function getAgents() {
  const rows = await db
    .select({
      id: agents.id,
      mlsAgentId: agents.mlsAgentId,
      slug: agents.slug,
      name: agents.name,
      title: agents.title,
      phone: agents.phone,
      email: agents.email,
      photoUrl: agents.photoUrl,
      specialties: agents.specialties,
      serviceAreas: agents.serviceAreas,
      languages: agents.languages,
      yearsExperience: agents.yearsExperience,
      activeListings: sql<number>`(
        select count(*)::int from ${listings}
        where ${listings.listAgentId} = "agents"."id" and ${listings.removedAt} is null and not ${listings.idxHidden}
          and ${listings.status} in ('active', 'coming_soon')
      )`,
    })
    .from(agents)
    // Hidden agents (src/config/hidden-agents.ts) are on no public page.
    .where(and(eq(agents.isActive, true), agentNotHiddenSql()))
    .orderBy(asc(agents.sortOrder), asc(agents.name));
  return rows.map((a) => ({
    ...a,
    email: displayAgentEmail(a),
    serviceAreas: shownServiceAreas(a.serviceAreas),
  }));
}

export const getAgentBySlug = cache(async (slug: string) => {
  const [agent] = await db
    .select()
    .from(agents)
    .where(and(eq(agents.slug, slug), eq(agents.isActive, true), agentNotHiddenSql()))
    .limit(1);
  if (!agent) return null;
  // The page and its JSON-LD show the firm's fixed email for this agent, if any.
  agent.email = displayAgentEmail(agent);
  agent.serviceAreas = shownServiceAreas(agent.serviceAreas);
  const [stats] = await db
    .select({
      active: sql<number>`count(*) filter (where ${listings.status} in ('active','coming_soon'))::int`,
      // What the sold search shows: closed sales in its window (soldWithin).
      sold: sql<number>`count(*) filter (where ${and(...soldWithin())})::int`,
    })
    .from(listings)
    .where(and(eq(listings.listAgentId, agent.id), publicListing()));
  return { agent, stats };
});
