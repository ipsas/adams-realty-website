import { ChevronRight } from "lucide-react";
import Link from "next/link";

/**
 * "Area guides › Royston", on the guide and on a gone listing's page. With `href` (the gone
 * page's `townGuideHref`) the town links to its guide; without it, it's the current page.
 */
export function AreaBreadcrumb({ areaName, href }: { areaName: string; href?: string | null }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex items-center gap-1.5 text-sm text-muted">
        <li>
          <Link href="/areas" className="inline-flex h-10 items-center hover:text-ink">
            Area guides
          </Link>
        </li>
        <li aria-hidden>
          <ChevronRight className="size-3.5 text-faint" />
        </li>
        <li aria-current={href ? undefined : "page"} className="truncate text-ink-soft">
          {href ? (
            <Link href={href} className="inline-flex h-10 items-center hover:text-ink">
              {areaName}
            </Link>
          ) : (
            areaName
          )}
        </li>
      </ol>
    </nav>
  );
}
