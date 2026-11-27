/** Display formatting for artwork specs (FR-CL-05): sizes in cm and inches, durations, ordinals. */

export const cmToIn = (cm: number): number => Math.round((cm / 2.54) * 10) / 10;

const trim = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** "45 × 45 cm (17.7 × 17.7 in)" or null when the size isn't known. */
export function dimensionsLabel(widthCm: number | null, heightCm: number | null): string | null {
  if (!widthCm || !heightCm) return null;
  return `${trim(widthCm)} × ${trim(heightCm)} cm (${trim(cmToIn(widthCm))} × ${trim(cmToIn(heightCm))} in)`;
}

/** 62 → "62 hours", 1 → "1 hour", 7.5 → "7.5 hours". */
export function hoursLabel(hours: number | null): string | null {
  if (hours === null || hours <= 0) return null;
  return `${trim(hours)} ${hours === 1 ? 'hour' : 'hours'}`;
}

/** Plain-text excerpt of rich-text HTML: first n sentences (used for cards and emails). */
export function excerpt(html: string | null, sentences = 2): string {
  if (!html) return '';
  const text = html
    .replace(/<\/p>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [text];
  return parts.slice(0, sentences).join('').trim();
}
