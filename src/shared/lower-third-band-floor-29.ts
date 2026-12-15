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

/**
 * One fill a band lays behind its words, bottom first: its colour, and how solid it is with the slider at 100%. It
 * follows the slider (drawn `alpha` × the slider) unless `fixed`, as the light the glass style lays over its band.
 */
export interface BandLayer29 {
  readonly colour: string;
  readonly alpha: number;
  readonly fixed?: boolean;
}

/** Whether words in `words` read over `layers` (bottom first, each at the alpha it is drawn), over anything at all. */
export function layersReadOverAnything29(words: string, layers: readonly BandLayer29[]): boolean {
  if (!HEX.test(words) || layers.length === 0) return false;
  let dark = '#000000',
    light = '#ffffff';
  for (const { colour, alpha } of layers) {
    if (!HEX.test(colour) || !Number.isFinite(alpha)) return false;
    const solid = Math.min(1, Math.max(0, alpha));
    dark = over(colour, solid, dark);
    light = over(colour, solid, light);
  }
  const ink = luminance(words);
  const oneSide = ink > luminance(light) || ink < luminance(dark);
  return oneSide && Math.min(contrastRatio(words, dark), contrastRatio(words, light)) >= WORDS_CONTRAST_MIN;
}

/** Whether words in `words` read on a ground of `ground`, drawn `alpha` solid, over anything at all. */
export function bandReadsOverAnything29(words: string, ground: string, alpha: number): boolean {
  return layersReadOverAnything29(words, [{ colour: ground, alpha }]);
}

const floors = new Map<string, number>();

/** The layers as drawn with the slider at `slider`. */
const layersAt = (layers: readonly BandLayer29[], slider: number): BandLayer29[] =>
  layers.map(({ colour, alpha, fixed }) => ({ colour, alpha: fixed ? alpha : alpha * slider }));

/**
 * The least the slider may be (0–1, in hundredths) for every one of `words` to read over `layers` over anything; 0 with
 * no words. 1 when even the slider at 100% cannot hold them, or for a colour that is not "#rrggbb": then the colours
 * (and the style) are what stand in the way, and its look at 100% is the most solid the band can give.
 */
export function layersFloor29(words: readonly string[], layers: readonly BandLayer29[]): number {
  const drawn = layers
    .map(({ colour, alpha, fixed }) => `${colour}@${String(alpha)}${fixed ? '!' : ''}`)
    .join('+');
  let floor = 0;
  for (const ink of words) {
    const key = `${ink}|${drawn}`.toLowerCase();
    let least = floors.get(key);
    if (least === undefined) {
      least = 1;
      for (
        let step = STEPS;
        step >= 0 && layersReadOverAnything29(ink, layersAt(layers, step / STEPS));
        step--
      )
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
 * The least a ground of `ground` may be solid (0–1, in hundredths) for every one of `words` on it to read over
 * anything; 0 with no words on it. A solid ground (1) when even that cannot hold them, or for a colour that is not
 * "#rrggbb": then the colours chosen are what stand in the way, and solid is the most the band can give.
 */
export function bandFloor29(words: readonly string[], ground: string): number {
  return layersFloor29(words, [{ colour: ground, alpha: 1 }]);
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

/*
 * The older styles (lower-third-styles.ts: a box, a band across, a pill, glass, two colours and the rest, and the
 * designs drawn in them) and the 48 alpha.29 motions' reading grounds (--lt29-ground) take the same floor. They write
 * a fill as hexAlpha always did, "#rrggbbaa" with the alpha rounded to the nearest 255th; only where the floor binds
 * is it rounded UP to it instead. A fill a step of paint or more above its floor is written exactly as before, and a
 * band at 100% ("ff") is unchanged in every style.
 */

/** `colour` at `alpha` ("#rrggbbaa", as hexAlpha writes it), never under `floor`. */
export function flooredHexAlpha29(colour: string, alpha: number, floor: number): string {
  const chosen = Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1;
  const least = Number.isFinite(floor) ? Math.min(1, Math.max(0, floor)) : 1;
  const byte = Math.max(Math.round(chosen * 255), Math.ceil(least * 255 - 1e-9));
  return `${colour}${byte.toString(16).padStart(2, '0')}`;
}

/** An older style's fill of `colour` behind words in `words`: as solid as the slider says, never under its floor. */
export function lookFill29(colour: string, bandOpacity: number, words: string): string {
  return flooredHexAlpha29(colour, bandOpacity, bandFloor29([words], colour));
}

/**
 * The floor of a fill that runs from `from` to `to` and back (a sweep of the band's colour and the second colour, at
 * one alpha): the most any of its colours needs, taken at the ends and at every quarter between.
 */
export function blendFloor29(words: string, from: string, to: string): number {
  if (!HEX.test(from) || !HEX.test(to)) return 1;
  return Math.max(...[0, 0.25, 0.5, 0.75, 1].map((t) => bandFloor29([words], over(to, t, from))));
}
