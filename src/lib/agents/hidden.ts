import { sql, type SQL } from "drizzle-orm";
import { type HiddenAgent, hiddenAgents } from "@/config/hidden-agents";

/**
 * Agents kept off the public site (src/config/hidden-agents.ts): the pure test, the SQL the
 * public queries filter with, and the profile redirect. Staff pages don't use these.
 */

/** Lowercase, each run of anything but a-z and 0-9 one space, trimmed. As normalizedNameSql. */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Each configured name's first and last word: a name holding both (any order) matches. */
function nameWordPairs(list: readonly HiddenAgent[]): [string, string][] {
  return list.flatMap((h) =>
    h.names.flatMap((n) => {
      const words = normalizeName(n).split(" ").filter(Boolean);
      return words.length ? [[words[0], words[words.length - 1]] as [string, string]] : [];
    }),
  );
}

/**
 * Whether an agent (an agents row, or just a listing's agent name) is hidden: by slug (any
 * case), by MLS agent ID (any case, trimmed), or by a name holding the first and last word of
 * a configured name ("Lane, Erika", "ERIKA M. LANE"; not "Erika Smith" or "Jane Lane").
 */
export function isHiddenAgent(
  agent: { slug?: string | null; name?: string | null; mlsAgentId?: string | null },
  list: readonly HiddenAgent[] = hiddenAgents,
): boolean {
  const slug = agent.slug?.trim().toLowerCase();
  const mls = agent.mlsAgentId?.trim().toUpperCase();
  const words = new Set(normalizeName(agent.name ?? "").split(" "));
  return (
    list.some(
      (h) =>
        (!!slug && h.slug.toLowerCase() === slug) ||
        (!!mls && h.mlsAgentIds.some((id) => id.trim().toUpperCase() === mls)),
    ) || nameWordPairs(list).some(([first, last]) => words.has(first) && words.has(last))
  );
}

/** `name` (a text column, null as '') normalized as normalizeName does. */
function normalizedNameSql(name: SQL): SQL {
  return sql`regexp_replace(lower(coalesce(${name}, '')), '[^a-z0-9]+', ' ', 'g')`;
}

/** isHiddenAgent's name rule in SQL: whole-word matches on the normalized name. Never null. */
function nameMatchSql(name: SQL, list: readonly HiddenAgent[]): SQL {
  const pairs = nameWordPairs(list);
  if (!pairs.length) return sql`false`;
  const normalized = normalizedNameSql(name);
  // The words are a-z and 0-9 only, so they need no escaping in the pattern.
  const word = (w: string) => sql`${normalized} ~ ${`(^| )${w}( |$)`}`;
  return sql`(${sql.join(
    pairs.map(([first, last]) => sql`(${word(first)} and ${word(last)})`),
    sql` or `,
  )})`;
}

/**
 * Whether the agents row `table` names (its alias, or "agents") is hidden, as isHiddenAgent
 * decides: slug, MLS agent ID or name. Columns are qualified with `table`, so it works in
 * select fields and correlated subqueries too. Never null.
 */
export function hiddenAgentSql(table = "agents", list: readonly HiddenAgent[] = hiddenAgents): SQL {
  const col = (c: string) => sql`${sql.identifier(table)}.${sql.identifier(c)}`;
  const params = (values: string[]) =>
    sql.join(
      values.map((v) => sql`${v}`),
      sql`, `,
    );
  const slugs = list.map((h) => h.slug.toLowerCase());
  const ids = list.flatMap((h) => h.mlsAgentIds.map((id) => id.trim().toUpperCase()));
  const conditions = [
    ...(slugs.length ? [sql`lower(${col("slug")}) in (${params(slugs)})`] : []),
    ...(ids.length ? [sql`upper(trim(${col("mls_agent_id")})) in (${params(ids)})`] : []),
    nameMatchSql(col("name"), list),
  ];
  return sql`coalesce((${sql.join(conditions, sql` or `)}), false)`;
}

/** The public agent reads' condition: the agents row isn't hidden. */
export function agentNotHiddenSql(
  table = "agents",
  list: readonly HiddenAgent[] = hiddenAgents,
): SQL {
  return sql`not ${hiddenAgentSql(table, list)}`;
}

/**
 * Whether a listing's agent is hidden: its list_agent_id is a hidden agents row, or its own
 * list_agent_name matches (which also catches a listing whose MLS agent ID never matched a
 * row, so list_agent_id is null). For select fields: explicit "listings" refs. Never null.
 */
export function listingAgentHiddenSql(list: readonly HiddenAgent[] = hiddenAgents): SQL<boolean> {
  return sql<boolean>`(exists (
    select 1 from agents ha where ha.id = "listings"."list_agent_id" and ${hiddenAgentSql("ha", list)}
  ) or ${nameMatchSql(sql`"listings"."list_agent_name"`, list)})`;
}

/**
 * A hidden agent's profile, /agents/<slug> (any case, a trailing slash, percent-encoded or
 * not), is a 301 to /agents without the query: the URL to redirect to, else null. Page loads
 * only (GET, HEAD), as the alias redirect: a 301 would turn a form post into a GET (the page
 * itself is a 404 for them). Database-free: src/proxy.ts runs it behind the preview gate.
 */
export function hiddenAgentRedirect(
  request: { method: string; url: string },
  list: readonly HiddenAgent[] = hiddenAgents,
): URL | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  const segment = /^\/agents\/([^/]+)\/?$/i.exec(url.pathname)?.[1];
  if (!segment) return null;
  let slug: string;
  try {
    slug = decodeURIComponent(segment).trim().toLowerCase();
  } catch {
    return null;
  }
  return list.some((h) => h.slug.toLowerCase() === slug) ? new URL("/agents", url) : null;
}
