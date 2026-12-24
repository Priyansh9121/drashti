/*
 * Whether a moment of a new video is what its source has there (alpha.31). What was written into it cannot tell: every
 * packet is at its time whatever was put into it (44.1 kHz sound once came from 2.6 s too early after two minutes, and a
 * film its file shows mirrored came out upside down; 24 Dec 2026). So the two are heard and seen side by side.
 */

/** The rate two sounds are compared at: what is between them shows in the low tones. */
export const HEARD_HZ = 4000;
/** How far apart they may be, in samples: 40 ms, what nobody hears. */
const APART = 0.04 * HEARD_HZ;
/** How alike they are at least (1: the same). Making a sound anew leaves 0.95 and more. */
const ALIKE = 0.8;
/** How many steps to each side tell how alike they are between two: a step is half a wave of the highest tone. */
const REACH = 8;
/** Quieter than this (of 32,768: about -50 dB) is nothing to compare. */
const QUIET = 100;

/** `pcm`: 16-bit samples at HEARD_HZ, in turn one of the new video and one of its source. */
export function sameSound(pcm: Buffer): boolean {
  const count = Math.floor(pcm.length / 4);
  const made = Float64Array.from({ length: count }, (_, n) => pcm.readInt16LE(n * 4));
  const own = Float64Array.from({ length: count }, (_, n) => pcm.readInt16LE(n * 4 + 2));
  const loud = (sound: Float64Array) => Math.sqrt(sound.reduce((sum, x) => sum + x * x, 0) / (count || 1));
  if (loud(made) < QUIET && loud(own) < QUIET) return count > 0;
  // How alike they are at each whole step apart, and a little past the last: enough to know it between two steps.
  const alike = Array.from({ length: 2 * (APART + REACH) + 1 }, (_, step) => {
    const by = step - APART - REACH;
    let [both, a, b] = [0, 0, 0];
    for (let n = Math.max(0, -by); n < Math.min(count, count - by); n++) {
      const [x, y] = [made[n] ?? 0, own[n + by] ?? 0];
      both += x * y;
      a += x * x;
      b += y * y;
    }
    return both / (Math.sqrt(a * b) || 1);
  });
  for (let at = REACH; at < alike.length - REACH; at += 0.25) {
    let between = 0;
    for (let step = Math.ceil(at - REACH); step <= at + REACH; step++) {
      const far = Math.PI * (step - at);
      const weight = far === 0 ? 1 : (Math.sin(far) / far) * Math.cos(far / (2 * REACH)) ** 2;
      between += weight * (alike[step] ?? 0);
    }
    if (between > ALIKE) return true;
  }
  return false;
}

/** The side two pictures are made for this: small, and a mirrored or turned one still differs. */
export const SEEN_SIDE = 32;
/** How far each point of the two may be apart at most, on average (of 255): a copied picture is the very same. */
const SHADE = 2;

/** `grey`: SEEN_SIDE square pictures, first the new video's, then its source's about that moment: it is one of them. */
export function samePicture(grey: Buffer): boolean {
  const size = SEEN_SIDE ** 2;
  const made = grey.subarray(0, size);
  for (let from = size; from + size <= grey.length; from += size)
    if (made.reduce((sum, shade, n) => sum + Math.abs(shade - (grey[from + n] ?? 0)), 0) <= SHADE * size)
      return true;
  return false;
}
