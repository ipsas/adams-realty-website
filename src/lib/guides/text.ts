import type { GuideBlock } from "@/config/guides";

/** A run of a guide's text: plain, bold or a link. */
export type Span = { text: string; bold?: true; href?: string };

const MARK = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\)/g;

/** Splits text at its `**bold**` and `[label](href)` marks. */
export function spans(text: string): Span[] {
  const out: Span[] = [];
  let end = 0;
  for (const m of text.matchAll(MARK)) {
    if (m.index > end) out.push({ text: text.slice(end, m.index) });
    out.push(m[1] === undefined ? { text: m[2], href: m[3] } : { text: m[1], bold: true });
    end = m.index + m[0].length;
  }
  if (end < text.length) out.push({ text: text.slice(end) });
  return out;
}

/** The text as a reader sees it, without its marks. */
export function plainText(text: string): string {
  return spans(text)
    .map((s) => s.text)
    .join("");
}

/** One line of text per paragraph, list item and table cell, word for word as the page shows them. */
export function blockLines(block: GuideBlock): string[] {
  if ("p" in block) return [plainText(block.p)];
  if ("ul" in block) return block.ul.map(plainText);
  if ("links" in block) return block.links.map((l) => l.label);
  if ("groups" in block) {
    return block.groups.map((g) => `${g.label}: ${g.links.map((l) => l.label).join(", ")}`);
  }
  return [block.table.head, ...block.table.rows].flat().map(plainText);
}
