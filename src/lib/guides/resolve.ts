import { CALL } from "@/config/facet-copy";
import { facetAt } from "@/config/facets";
import type { Guide, GuideBlock, GuideLink, GuideSection } from "@/config/guides";
import { blockLines } from "./text";

/**
 * A guide as its page shows it: without links to facet and school pages search engines may not
 * index now, nor what is empty without them. Pure and database-free (`getGuide` in ./pages.ts
 * loads which pages those are).
 */

export function guideHref(guide: Pick<Guide, "slug">): string {
  return `/guides/${guide.slug}`;
}

/** The meta description: the summary, then the call line. */
export function guideDescription(guide: Pick<Guide, "summary">): string {
  return `${guide.summary} ${CALL}`;
}

/** The block with the links that stay; null when it had links and none do. */
function resolveBlock(block: GuideBlock, keep: (l: GuideLink) => boolean): GuideBlock | null {
  if ("links" in block) {
    const links = block.links.filter(keep);
    return links.length ? { links } : null;
  }
  if ("groups" in block) {
    const groups = block.groups
      .map((g) => ({ ...g, links: g.links.filter(keep) }))
      .filter((g) => g.links.length > 0);
    return groups.length ? { groups } : null;
  }
  return block;
}

/** The section's blocks, less an emptied list and the line that introduced it ("These pages list…:"). */
function resolveSection(section: GuideSection, keep: (l: GuideLink) => boolean): GuideSection {
  const blocks: GuideBlock[] = [];
  for (const block of section.blocks) {
    const resolved = resolveBlock(block, keep);
    const before = blocks.at(-1);
    if (resolved) blocks.push(resolved);
    else if (before && "p" in before && before.p.endsWith(":")) blocks.pop();
  }
  return { ...section, blocks };
}

const linksOf = (block: GuideBlock): readonly GuideLink[] =>
  "links" in block ? block.links : "groups" in block ? block.groups.flatMap((g) => g.links) : [];

/** `indexed`: the paths of the facet and school pages that may be indexed now. */
export function resolveGuide(guide: Guide, indexed: ReadonlySet<string>): Guide {
  const keep = ({ href }: GuideLink) => !facetAt(href) || indexed.has(href);
  const sections = guide.sections
    .map((s) => resolveSection(s, keep))
    .filter((s) => s.blocks.length > 0);
  // The Lake Lanier note explains the lists behind those links.
  const lake = sections.some((s) =>
    s.blocks.some((b) => linksOf(b).some((l) => l.href.startsWith("/areas/lake-lanier"))),
  );
  return { ...guide, sections, notes: guide.notes.filter((n) => n.id !== "lake" || lake) };
}

const QUESTION = /^(Can|Do|Does|How|What|Where|Which|Who|Why)\b.*\?$/;

/** The guide's questions and answers, word for word as its page shows them. */
export function guideQuestions(guide: Pick<Guide, "sections">) {
  return guide.sections
    .filter((s) => QUESTION.test(s.heading))
    .map((s) => ({ question: s.heading, answer: s.blocks.flatMap(blockLines).join("\n") }));
}
