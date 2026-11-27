/** Related works (FR-CL-13): same series first, then shared palette; never the artwork itself. */
import type { Artwork } from './types';

export function relatedArtworks(current: Artwork, all: readonly Artwork[], limit = 4): Artwork[] {
  const score = (a: Artwork): number => {
    const sameSeries = current.series !== null && a.series?.slug === current.series.slug ? 10 : 0;
    const shared = a.dominantColours.filter((c) => current.dominantColours.includes(c)).length;
    return sameSeries + shared;
  };
  const time = (a: Artwork) => (a.firstPublishedAt ? Date.parse(a.firstPublishedAt) : 0);
  return all
    .filter((a) => a.slug !== current.slug)
    .map((a) => ({ a, s: score(a) }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s || time(y.a) - time(x.a) || x.a.slug.localeCompare(y.a.slug))
    .slice(0, limit)
    .map((x) => x.a);
}
