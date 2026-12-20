import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import type { PageRef } from "@/lib/json-ld";

/**
 * "Home › Guides › …", styled like AreaBreadcrumb. The last crumb is the page itself. Pass the
 * same list to the page's JSON-LD.
 */
export function Breadcrumbs({ crumbs }: { crumbs: readonly PageRef[] }) {
  const current = crumbs[crumbs.length - 1];
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex items-center gap-1.5 text-sm text-muted">
        {crumbs.slice(0, -1).map((c) => (
          <Fragment key={c.path}>
            <li>
              <Link href={c.path} className="inline-flex h-10 items-center hover:text-ink">
                {c.name}
              </Link>
            </li>
            <li aria-hidden>
              <ChevronRight className="size-3.5 text-faint" />
            </li>
          </Fragment>
        ))}
        <li aria-current="page" className="truncate text-ink-soft">
          {current.name}
        </li>
      </ol>
    </nav>
  );
}
