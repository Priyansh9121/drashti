/**
 * sc-ltv2 (sweep A246): an item's native panel clip on a look drawn line by line.
 *
 * An item's panel pose clips the band's panel: `inset()` in percentages of the band. A look with no panel of its own
 * ('split', 'stacked': a ground under each line, [data-lt-design-line]) takes the panel pose on each line's ground
 * instead, and there the same percentages would be of the line's box, not the band's: letter-spread's contraction or
 * type-caret's wipe would cut each line as if it spanned the band. This moves the band's clip edges into one line's
 * own box, so every line is cut where the band's panel would be.
 */

export interface LtClipBox29 {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const INSET = /^inset\(\s*([^()]*?)\s*\)$/u;
const PERCENT = /^(?:0|[-+]?(?:\d+\.?\d*|\.\d+)%)$/u;

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const percent = (share: number): string => `${String(Math.round(share * 100_000) / 1000 || 0)}%`;

/** A band inset() clip's four edges as shares of the band (top, right, bottom, left), or null when not one. */
function insetShares(clip: string): readonly [number, number, number, number] | null {
  const match = INSET.exec(clip.trim());
  const values = match?.[1]?.split(/\s+/u) ?? [];
  if (values.length < 1 || values.length > 4 || !values.every((v) => PERCENT.test(v))) return null;
  const share = values.map((v) => Number.parseFloat(v) / 100);
  const top = share[0] ?? 0;
  const right = share[1] ?? top;
  const bottom = share[2] ?? top;
  const left = share[3] ?? right;
  return [top, right, bottom, left];
}

/**
 * The band clip `clip` as one line's own clip: `line` is the line's ground box in the band's pixels, `band` the
 * band's size. What it cannot place (no clip, a clip not an inset() in percentages, a line with no size) is as it is.
 */
export function ltLineClip29(
  clip: string,
  line: LtClipBox29,
  band: { readonly width: number; readonly height: number },
): string {
  if (line.width <= 0 || line.height <= 0) return clip;
  const shares = insetShares(clip);
  if (!shares) return clip;
  const [t, r, b, l] = shares;
  // The band clip's edges, in band pixels.
  const top = t * band.height;
  const right = band.width - r * band.width;
  const bottom = band.height - b * band.height;
  const left = l * band.width;
  return `inset(${[
    clamp01((top - line.y) / line.height),
    clamp01((line.x + line.width - right) / line.width),
    clamp01((line.y + line.height - bottom) / line.height),
    clamp01((left - line.x) / line.width),
  ]
    .map(percent)
    .join(' ')})`;
}
