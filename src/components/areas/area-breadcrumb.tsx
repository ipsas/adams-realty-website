import { ChevronRight } from "lucide-react";
import Link from "next/link";

/** "Area guides › Royston", on the guide and on a gone listing's page. */
export function AreaBreadcrumb({ areaName }: { areaName: string }) {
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
        <li aria-current="page" className="truncate text-ink-soft">
          {areaName}
        </li>
      </ol>
    </nav>
  );
}
