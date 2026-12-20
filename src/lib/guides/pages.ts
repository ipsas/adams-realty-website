import { findGuide, type Guide } from "@/config/guides";
import { getIndexedPaths } from "@/lib/facets/pages";
import { resolveGuide } from "./resolve";

/** The guide as /guides/{slug} shows it now; undefined for an unknown slug. */
export async function getGuide(slug: string): Promise<Guide | undefined> {
  const guide = findGuide(slug);
  return guide && resolveGuide(guide, await getIndexedPaths());
}
