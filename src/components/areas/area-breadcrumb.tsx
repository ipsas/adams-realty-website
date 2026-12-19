import { ChevronRight } from "lucide-react";
import Link from "next/link";

/**
 * "Area guides › Royston", on the guide and on a gone listing's page. With `href` (the gone
 * page's `townGuideHref`) the town links to its guide; without it, it's the current page.
 * `current` adds the page under the town: "Area guides › Buford › No HOA homes".
 */
export function AreaBreadcrumb({
  areaName,
  href,
  current,
}: {
  areaName: string;
  href?: string | null;
  current?: string;
}) {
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
        {href ? (
          // truncate sits on the span, not the li: the li's overflow:hidden would clip the link's
          // focus outline. min-w-0 on the li and the link lets a long name shrink to an ellipsis.
          <li className="flex min-w-0 text-ink-soft">
            <Link href={href} className="inline-flex h-10 min-w-0 items-center hover:text-ink">
              <span className="truncate">{areaName}</span>
            </Link>
          </li>
        ) : (
          <li aria-current="page" className="truncate text-ink-soft">
            {areaName}
          </li>
        )}
        {current && (
          <>
            <li aria-hidden>
              <ChevronRight className="size-3.5 text-faint" />
            </li>
            <li aria-current="page" className="truncate text-ink-soft">
              {current}
            </li>
          </>
        )}
      </ol>
    </nav>
  );
}
