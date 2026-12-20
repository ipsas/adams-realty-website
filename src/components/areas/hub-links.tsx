import Link from "next/link";
import { LinkChips } from "@/components/facets/link-chips";
import { Container } from "@/components/ui/section";
import { SCHOOL_ZONE_NOTE } from "@/config/facet-copy";
import { type HubCopy, NEARBY_HEADING, NEARBY_INTRO } from "@/config/hub-copy";
import type { PageLink } from "@/lib/facets/pages";

/** A corridor hub's links to its indexed feature and school pages; Hall County's cities first. */
export function HubLinks({
  areaName,
  copy,
  links: { features, schools },
}: {
  areaName: string;
  copy: HubCopy;
  links: { features: readonly PageLink[]; schools: readonly PageLink[] };
}) {
  const { county } = copy;
  if (!county && !features.length && !schools.length) return null;
  return (
    <Container className="space-y-10 pb-16 sm:pb-20">
      {county && (
        <>
          <LinkChips {...county.cities} />
          <LinkChips
            {...county.land}
            links={features.filter((l) => /-acres?-plus$/.test(l.href))}
          />
        </>
      )}
      <LinkChips
        heading={`${areaName} homes by feature`}
        intro={copy.featureIntro}
        links={features}
      />
      <LinkChips {...copy.schools} links={schools}>
        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted">{SCHOOL_ZONE_NOTE.text}</p>
      </LinkChips>
    </Container>
  );
}

/** The neighboring hubs, then the place's seller page. */
export function HubNearby({ copy }: { copy: HubCopy }) {
  return (
    <LinkChips heading={NEARBY_HEADING} intro={NEARBY_INTRO} links={copy.nearby}>
      <p className="mt-4 text-sm leading-relaxed text-ink-soft">
        Thinking of selling? See{" "}
        <Link href={copy.sell.href} className="font-medium text-brand-700 hover:underline">
          {copy.sell.label}
        </Link>
        .
      </p>
    </LinkChips>
  );
}
