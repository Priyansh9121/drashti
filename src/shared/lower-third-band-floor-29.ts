import { contrastRatio, luminance, over, WORDS_CONTRAST_MIN } from './contrast';

/*
 * How solid an alpha.29 template's reading grounds are: the Studio's "How solid the band is" (look.bandOpacity), never
 * under the least at which the words on each ground still read at WORDS_CONTRAST_MIN (4.5:1, shared/contrast.ts's rule
 * for words, the one BASICS point 9 holds every word to) over ANY background: a light slide, a dark one, a video, the
 * template's own ornaments.
 *
 * Whatever is behind a ground lies between black and white in every channel, so the ground drawn over it lies between
 * the ground over black and the ground over white (luminance rises with every channel). The words read over all of it
 * when they are lighter than both, or darker than both, by 4.5:1 or more. A colour in between (a middle grey can be
 * 4.5:1 from black and from white alike) would meet a background as light as itself, so it never passes.
 */

const HEX = /^#[\da-f]{6}$/iu;
/** The floor is found in hundredths: the slider moves in twentieths, and a hundredth is under a step of 8-bit paint. */
const STEPS = 100;

/** Whether words in `words` read on a ground of `ground`, drawn `alpha` solid, over anything at all. */
export function bandReadsOverAnything29(words: string, ground: string, alpha: number): boolean {
  if (!HEX.test(words) || !HEX.test(ground) || !Number.isFinite(alpha)) return false;
  const solid = Math.min(1, Math.max(0, alpha));
  const dark = over(ground, solid, '#000000'),
    light = over(ground, solid, '#ffffff');
  const ink = luminance(words);
  const oneSide = ink > luminance(light) || ink < luminance(dark);
  return oneSide && Math.min(contrastRatio(words, dark), contrastRatio(words, light)) >= WORDS_CONTRAST_MIN;
}

const floors = new Map<string, number>();

/**
 * The least a ground of `ground` may be solid (0–1, in hundredths) for every one of `words` on it to read over
 * anything; 0 with no words on it. A solid ground (1) when even that cannot hold them, or for a colour that is not
 * "#rrggbb": then the colours chosen are what stand in the way, and solid is the most the band can give.
 */
export function bandFloor29(words: readonly string[], ground: string): number {
  let floor = 0;
  for (const ink of words) {
    const key = `${ink}|${ground}`.toLowerCase();
    let least = floors.get(key);
    if (least === undefined) {
      least = 1;
      for (let step = STEPS; step >= 0 && bandReadsOverAnything29(ink, ground, step / STEPS); step--)
        least = step / STEPS;
      // Colours are few (each template's own and what the Studio's pickers give): a small cache, never a growing one.
      if (floors.size >= 512) floors.clear();
      floors.set(key, least);
    }
    floor = Math.max(floor, least);
  }
  return floor;
}

/**
 * How solid a template's reading ground is drawn: the look's bandOpacity, as the slider sets it (every one of the 200
 * templates' own looks is 1, solid, as their designs draw), never under bandFloor29 for the words on it.
 */
export function templateBandAlpha29(bandOpacity: number, words: readonly string[], ground: string): number {
  const chosen = Number.isFinite(bandOpacity) ? Math.min(1, Math.max(0, bandOpacity)) : 1;
  return Math.max(chosen, bandFloor29(words, ground));
}

/**
 * The ground's CSS colour at `alpha`: the colour itself when solid (as the designs draw it), else "#rrggbbaa" with the
 * alpha rounded UP to the next 255th, so 8-bit paint never draws a ground a shade under its floor.
 */
export function templateBandFill29(ground: string, alpha: number): string {
  if (!(alpha < 1)) return ground;
  const byte = Math.min(255, Math.max(0, Math.ceil(alpha * 255 - 1e-9)));
  return `${ground}${byte.toString(16).padStart(2, '0')}`;
}
