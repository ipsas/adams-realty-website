import Link from "next/link";
import { PhoneText } from "@/components/content/answer-intro";
import type { GuideBlock, GuideLink } from "@/config/guides";
import { spans } from "@/lib/guides/text";

/** A section's paragraphs, lists, links and tables, inside `proseClasses`. */
export function GuideBlocks({ blocks }: { blocks: readonly GuideBlock[] }) {
  return blocks.map((block, i) => <Block key={i} block={block} />);
}

function Block({ block }: { block: GuideBlock }) {
  if ("p" in block) {
    return (
      <p>
        <RichText>{block.p}</RichText>
      </p>
    );
  }
  if ("ul" in block) {
    return (
      <ul>
        {block.ul.map((item) => (
          <li key={item}>
            <RichText>{item}</RichText>
          </li>
        ))}
      </ul>
    );
  }
  if ("links" in block) {
    return (
      <ul>
        {block.links.map((l) => (
          <li key={l.href}>
            <GuideAnchor {...l} />
          </li>
        ))}
      </ul>
    );
  }
  if ("groups" in block) {
    return (
      <ul>
        {block.groups.map((g) => (
          <li key={g.label}>
            {g.label}:{" "}
            {g.links.map((l, i) => (
              <span key={l.href}>
                {i > 0 && ", "}
                <GuideAnchor {...l} />
              </span>
            ))}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <table className="w-full table-fixed border-collapse text-left text-sm sm:text-base">
      <thead>
        <tr className="border-b border-line-strong">
          {block.table.head.map((cell) => (
            <th key={cell} scope="col" className="py-3 pr-4 align-bottom font-semibold text-ink">
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {block.table.rows.map((row) => (
          <tr key={row[0]} className="border-b border-line">
            {row.map((cell) => (
              <td key={cell} className="py-3 pr-4 align-top break-words">
                <RichText>{cell}</RichText>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Text with its bold, its links and the office number as a link. */
function RichText({ children }: { children: string }) {
  return spans(children).map((s, i) =>
    s.href ? (
      <GuideAnchor key={i} href={s.href} label={s.text} />
    ) : s.bold ? (
      <strong key={i}>{s.text}</strong>
    ) : (
      <PhoneText key={i}>{s.text}</PhoneText>
    ),
  );
}

/** Another organization's page opens in a new tab. */
function GuideAnchor({ href, label }: GuideLink) {
  return href.startsWith("/") ? (
    <Link href={href}>{label}</Link>
  ) : (
    <a href={href} target="_blank" rel="noopener">
      {label}
    </a>
  );
}
