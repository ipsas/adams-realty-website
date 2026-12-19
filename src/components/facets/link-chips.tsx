import Link from "next/link";
import { useId } from "react";
import type { PageLink } from "@/lib/facets/pages";

/** A titled row of pill links, as under an area guide; nothing without links. */
export function LinkChips({ heading, links }: { heading: string; links: readonly PageLink[] }) {
  const id = useId();
  if (!links.length) return null;
  return (
    <nav aria-labelledby={id}>
      <h2 id={id} className="text-xs font-semibold tracking-widest text-muted uppercase">
        {heading}
      </h2>
      <ul className="mt-4 flex flex-wrap gap-2">
        {links.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              className="flex h-10 items-center rounded-full border border-line bg-surface px-4 text-sm text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
            >
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
