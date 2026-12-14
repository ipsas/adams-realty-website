/**
 * Agents kept off the public site, whatever the agents table or the Georgia MLS feed says.
 * Code only: no database row is changed, so deleting an entry restores that agent (their
 * profile, team-grid place, sitemap entry and listing contact come back with no data change).
 * Applied by src/lib/agents/hidden.ts:
 *
 * - Every public agent read leaves them out (/agents, the home and about team grids, area
 *   guides, the sitemap, the agents JSON-LD), and their profile URL is a 301 to /agents
 *   (src/proxy.ts), as is each photo path (next.config.ts).
 * - Their listings stay up (MLS listings are never hidden), but name no agent: the page shows
 *   the listing office, and the contact is the office's (listingContact).
 * - Leads that would reach them go to the office inbox.
 *
 * An agent matches by slug, by Georgia MLS agent ID (any case), or by name: a name holding the
 * first and last word of any of `names`, in any order ("Lane, Erika", "ERIKA M. LANE").
 *
 * Erika Lane (formerly Erika Norris): her license is inactive, and the firm asked that her
 * profile, photo, contact and name leave the public site. Her MLS agent ID here is the seed's
 * placeholder; her slug and names still match if the live row's ID was corrected.
 */
export type HiddenAgent = {
  /** The agents row slug (/agents/<slug>), matched case-insensitively. */
  slug: string;
  /** Every name the agent goes or went by, as "First Last". */
  names: readonly string[];
  /** Georgia MLS agent IDs, matched case-insensitively. */
  mlsAgentIds: readonly string[];
  /** Public files of theirs (under public/), each a 301 to /agents. */
  photoPaths: readonly string[];
};

export const hiddenAgents: readonly HiddenAgent[] = [
  {
    slug: "erika-lane",
    names: ["Erika Lane", "Erika Norris"],
    mlsAgentIds: ["NORRISERIKA"],
    photoPaths: ["/team/erika-lane.webp"],
  },
];
