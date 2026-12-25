/*
 * Two pictures of one audience screen, near or changed (appearance.spec, alpha.29 as29k-proof). Choosing an
 * appearance must change nothing on the audience screens, and a change does show: another colour set's colours are
 * tens of values off. But a screen's words can be drawn again a value or two apart with nothing changed: Monsoon
 * Glass's stage screen once had 11,314 of its 1.95 M pixels differ, all in its words (almost all in the dimmed grey
 * ones: NOW, NEXT and the next slide; its white words 0–4 pixels), none by more than 2/255. That is antialiasing
 * rounding, never seen; up to NEAR_MAX_DELTA a picture is near, said, not failed, and anything more fails as before.
 */

/** The most one red, green or blue value may be off for two pictures to be near: antialiasing rounding. */
export const NEAR_MAX_DELTA = 2;

export interface PictureDelta {
  /** Both pictures the same size. */
  sameSize: boolean;
  /** Pixels whose red, green or blue differ at all (alpha is not compared: the screens are opaque). */
  differing: number;
  /** The largest difference in any one red, green or blue value, 0–255. */
  maxDelta: number;
  /** The smallest box holding every differing pixel, its edges included; null when none differ. */
  bbox: { x0: number; y0: number; x1: number; y1: number } | null;
  /** The same size, and no value off by more than NEAR_MAX_DELTA. */
  near: boolean;
}

/** How two raw RGBA (or BGRA) pictures `width` pixels wide differ. */
export function pictureDelta(before: Buffer, after: Buffer, width: number): PictureDelta {
  if (before.length !== after.length || width <= 0) {
    return {
      sameSize: false,
      differing: Math.max(before.length, after.length) / 4,
      maxDelta: 255,
      bbox: null,
      near: false,
    };
  }
  let differing = 0;
  let maxDelta = 0;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (let i = 0; i + 3 < before.length; i += 4) {
    const delta = Math.max(
      Math.abs((before[i] ?? 0) - (after[i] ?? 0)),
      Math.abs((before[i + 1] ?? 0) - (after[i + 1] ?? 0)),
      Math.abs((before[i + 2] ?? 0) - (after[i + 2] ?? 0)),
    );
    if (delta === 0) continue;
    differing += 1;
    maxDelta = Math.max(maxDelta, delta);
    const pixel = i / 4;
    const x = pixel % width;
    const y = Math.floor(pixel / width);
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return {
    sameSize: true,
    differing,
    maxDelta,
    bbox: differing === 0 ? null : { x0, y0, x1, y1 },
    near: maxDelta <= NEAR_MAX_DELTA,
  };
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** A PNG's width in pixels, from its header (IHDR, always first). */
export function pngWidth(png: Buffer): number {
  if (
    png.length < 24 ||
    !png.subarray(0, 8).equals(PNG_SIGNATURE) ||
    png.toString('latin1', 12, 16) !== 'IHDR'
  ) {
    throw new Error('not a PNG: no IHDR header');
  }
  return png.readUInt32BE(16);
}
