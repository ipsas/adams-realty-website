import Link from "next/link";
import { Photo } from "@/components/ui/photo";
import { areaHref, countyLabel, type Area } from "@/config/areas";
import { site } from "@/config/site";
import { cn } from "@/lib/cn";
import { formatNumber, formatPriceShort } from "@/lib/format";
import type { AreaStats } from "@/lib/areas/stats";

/**
 * "Gainesville · 5 counties" / "Hall County"; a long county list collapses to a count. The
 * county guide, already named for its county, shows the state.
 */
function placeLine(area: Area): string {
  if (area.wholeCounty) return site.market.stateName;
  const county = area.counties.length > 2 ? `${area.counties.length} counties` : countyLabel(area);
  return area.city === area.name ? county : `${area.city} · ${county}`;
}

/** Index card: photo of the area's featured home, name, and three live numbers. */
export function AreaCard({
  area,
  stats,
  priority = false,
}: {
  area: Area;
  stats: AreaStats;
  priority?: boolean;
}) {
  return (
    <Link href={areaHref(area)} className="group block rounded-[var(--radius-card)]">
      <div className="relative isolate aspect-[4/3] overflow-hidden rounded-[var(--radius-card)] bg-brand-800 shadow-card transition-shadow duration-300 group-hover:shadow-lift">
        <AreaPhoto
          stats={stats}
          priority={priority}
          sizes="(min-width: 1280px) 18vw, (min-width: 1024px) 30vw, (min-width: 640px) 45vw, 92vw"
        />
        <div className="absolute inset-x-0 bottom-0 p-4 text-white sm:p-5 xl:p-4">
          <h3 className="font-display-tight text-2xl leading-tight font-medium xl:text-[1.375rem]">
            {area.name}
          </h3>
          <p className="mt-1 truncate text-sm text-white/75">{placeLine(area)}</p>
        </div>
      </div>
      <AreaFigures stats={stats} className="mt-3" />
    </Link>
  );
}

function AreaPhoto({
  stats,
  priority,
  sizes,
}: {
  stats: AreaStats;
  priority: boolean;
  sizes: string;
}) {
  return (
    <>
      <Photo
        src={stats.photo}
        alt=""
        priority={priority}
        sizes={sizes}
        className="absolute inset-0 -z-20 size-full transition-transform duration-700 ease-out group-hover:scale-[1.04]"
        fallbackClassName="from-brand-600 via-brand-700 to-brand-900 text-brand-500"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-shade/80 via-shade/15 to-transparent" />
    </>
  );
}

function AreaFigures({ stats, className }: { stats: AreaStats; className?: string }) {
  return (
    <dl
      className={cn(
        "grid grid-cols-3 divide-x divide-line rounded-xl border border-line bg-surface py-2.5 text-center",
        className,
      )}
    >
      <Figure label="For sale" value={formatNumber(stats.forSale)} />
      <Figure
        label="Median list"
        value={stats.medianListPrice ? formatPriceShort(stats.medianListPrice) : "—"}
      />
      <Figure label="Sold · 6 mo" value={formatNumber(stats.recentSales)} />
    </dl>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse px-1">
      <dt className="truncate text-[11px] text-muted">{label}</dt>
      <dd className="text-base font-semibold text-ink tabular">{value}</dd>
    </div>
  );
}
