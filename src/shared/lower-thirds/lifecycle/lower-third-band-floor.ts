import { contrastRatio, luminance, over, WORDS_CONTRAST_MIN } from '../../words/contrast';

/*
 * How solid an alpha.29 template's reading grounds are: the Studio's "How solid the band is" (look.bandOpacity), never
 * under the least at which the words on each ground still read at WORDS_CONTRAST_MIN (4.5:1, shared/words/contrast.ts's rule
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

/*
 * The moving backgrounds over a band (lower-third-styles.ts) lay pieces over it, behind the words: light (white), the
 * second colour, or a blend of the two, each at its own strength. Over the band they make one layer, its colour among
 * those inks and their mixes, never more solid than its strongest place. The words read over every moment of it when
 * they read over the band with each ink (and each two mixed at every quarter) laid over it at every hundredth up to how
 * solid it gets: the cap is the last hundredth at which they all still do, a step of 8-bit paint past it included, so
 * paint rounding a shade up never takes them under.
 */

const caps = new Map<string, number>();

/**
 * Whether words in `words` read over `below` (bottom first) with a layer of `colour` at `alpha` laid over both the
 * words and the band, over anything at all: an ornament drawn above the words tints them as well as what is behind.
 */
export function readsUnderLayer29(
  words: string,
  below: readonly BandLayer29[],
  colour: string,
  alpha: number,
): boolean {
  if (!HEX.test(words) || !HEX.test(colour) || !Number.isFinite(alpha)) return false;
  const solid = Math.min(1, Math.max(0, alpha));
  let dark = '#000000',
    light = '#ffffff';
  for (const layer of below) {
    if (!HEX.test(layer.colour) || !Number.isFinite(layer.alpha)) return false;
    const a = Math.min(1, Math.max(0, layer.alpha));
    dark = over(layer.colour, a, dark);
    light = over(layer.colour, a, light);
  }
  dark = over(colour, solid, dark);
  light = over(colour, solid, light);
  const tinted = over(colour, solid, words);
  const ink = luminance(tinted);
  const oneSide = ink > luminance(light) || ink < luminance(dark);
  return oneSide && Math.min(contrastRatio(tinted, dark), contrastRatio(tinted, light)) >= WORDS_CONTRAST_MIN;
}

/** Every colour a layer of `inks` may be: each ink, and each two of them mixed at every quarter. */
function inkMixes(inks: readonly string[]): string[] {
  const hex = [...new Set(inks.map((c) => c.toLowerCase()))].filter((c) => HEX.test(c));
  const mixes = [...hex];
  for (const [i, a] of hex.entries())
    for (const b of hex.slice(i + 1)) for (const t of [0.25, 0.5, 0.75]) mixes.push(over(b, t, a));
  return mixes;
}

/**
 * The most a layer of `inks` may be solid over `below` (a band's fills as drawn, bottom first), in hundredths up to
 * `most`, for words in `words` to read over anything at every strength from none up to it and a step of paint past it.
 * `above`: the layer is drawn over the words too (readsUnderLayer29), not only behind them.
 * `most` where nothing need
 * give way, and where the band alone cannot hold the words: then the colours and the style stand in the way, and the
 * background is drawn as designed, as such a band keeps its look at 100%.
 */
export function inkCap29(
  words: string,
  below: readonly BandLayer29[],
  inks: readonly string[],
  most: number,
  above = false,
): number {
  const top = Number.isFinite(most) ? Math.min(1, Math.max(0, most)) : 1;
  const key = [
    words,
    below.map(({ colour, alpha }) => `${colour}@${String(alpha)}`).join('+'),
    inks.join(','),
    String(top),
    above ? 'above' : 'behind',
  ]
    .join('|')
    .toLowerCase();
  const known = caps.get(key);
  if (known !== undefined) return known;
  let cap = top;
  if (layersReadOverAnything29(words, below)) {
    const mixes = inkMixes(inks);
    for (let step = 1; step <= STEPS; step++) {
      const alpha = Math.min(top, step / STEPS);
      const painted = Math.min(1, alpha + 1 / 255);
      // Over the words, 8-bit rounding makes their contrast jag near the line: the step itself must read too.
      const reads = (colour: string) =>
        above
          ? readsUnderLayer29(words, below, colour, painted) && readsUnderLayer29(words, below, colour, alpha)
          : layersReadOverAnything29(words, [...below, { colour, alpha: painted }]);
      if (!mixes.every(reads)) {
        cap = (step - 1) / STEPS;
        break;
      }
      if (alpha >= top) break;
    }
  }
  if (caps.size >= 512) caps.clear();
  caps.set(key, cap);
  return cap;
}

/**
 * The share of an ornament's own strength kept where it passes the words (it at its strongest is `most` solid, in
 * `inks`, over `below`): 1 where nothing need give way, or where `below` is null (no band to hold the words: "Words
 * only") or cannot hold them alone; under 1, the most of it at which the words still read (inkCap29), in 255ths of
 * paint, rounded down.
 */
export function wordsShare29(
  words: string,
  below: readonly BandLayer29[] | null,
  inks: readonly string[],
  most: number,
  above = false,
): number {
  const top = Number.isFinite(most) ? Math.min(1, Math.max(0, most)) : 1;
  if (!below || top <= 0 || inks.length === 0) return 1;
  const cap = inkCap29(words, below, inks, top, above);
  if (cap >= top) return 1;
  // The cap is found in hundredths; between them 8-bit rounding can jag the words' contrast just under the line, so
  // the share kept is checked itself (a step of paint past it included), and given up a 255th at a time till it reads.
  const mixes = inkMixes(inks);
  const reads = (step: number) => {
    const painted = Math.min(1, (step / 255) * top + 1 / 255);
    return mixes.every((colour) =>
      above
        ? readsUnderLayer29(words, below, colour, painted)
        : layersReadOverAnything29(words, [...below, { colour, alpha: painted }]),
    );
  };
  let step = Math.floor((cap / top) * 255 + 1e-9);
  while (step > 0 && !reads(step)) step--;
  return step / 255;
}

/** An ornament over a band's words, in a stack of them as drawn (stackedWordsShares29). */
export interface WordsOrnament29 {
  /** Its colours. */
  readonly inks: readonly string[];
  /** How solid it is at its strongest, all of it on one place. */
  readonly most: number;
  /** Drawn over the words, not behind them: it tints them too (readsUnderLayer29). */
  readonly above?: boolean;
  /** Kept to one share over every line (the least of theirs), not each line to its own. */
  readonly together?: boolean;
  /**
   * Its share where it is settled already (a moving background's, motionWordsShare), for every line or each its own:
   * kept, and counted under the rest.
   */
  readonly share?: number | readonly number[];
}

type Rgb29 = readonly [number, number, number];

/** One way the ornaments so far may be painted on a line: the words as tinted, and the layers over black and white. */
interface Way29 {
  readonly words: Rgb29;
  readonly dark: Rgb29;
  readonly light: Rgb29;
}

/** The most ways kept for a line: the hardest for the words (least contrast) first. */
const STACK_WAYS = 64;

/** Each 8-bit channel's light, as contrast.ts reckons it (the same sums, so the same answers as its checks). */
const LINEAR = Array.from({ length: 256 }, (_, v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const lightOf = ([r, g, b]: Rgb29) =>
  0.2126 * (LINEAR[r] ?? 0) + 0.7152 * (LINEAR[g] ?? 0) + 0.0722 * (LINEAR[b] ?? 0);
const rgbOf = (hex: string): Rgb29 | null =>
  HEX.test(hex) && hex.length === 7
    ? [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
    : null;
/** `top` at `alpha` over `bottom`, rounded to 8 bits as contrast.ts's over() mixes it. */
const overRgb = (top: Rgb29, alpha: number, bottom: Rgb29): Rgb29 => [
  Math.round(top[0] * alpha + bottom[0] * (1 - alpha)),
  Math.round(top[1] * alpha + bottom[1] * (1 - alpha)),
  Math.round(top[2] * alpha + bottom[2] * (1 - alpha)),
];

/** How well the words read on a way, over any picture (0: not on one side of it): layersReadOverAnything29's sum. */
function wayReads(way: Way29): number {
  const ink = lightOf(way.words);
  const dark = lightOf(way.dark);
  const light = lightOf(way.light);
  if (!(ink > light || ink < dark)) return 0;
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  return Math.min(ratio(ink, dark), ratio(ink, light));
}

/** A way with a layer of `colour` at `alpha` over it, and over the words where the layer is `above` them. */
const wayUnder = (way: Way29, colour: Rgb29, alpha: number, above: boolean | undefined): Way29 => ({
  words: above ? overRgb(colour, alpha, way.words) : way.words,
  dark: overRgb(colour, alpha, way.dark),
  light: overRgb(colour, alpha, way.light),
});

/**
 * Whether the words read with every ornament at its share (and a step of paint past it, for rounding), in every way
 * they may be painted: each mix of an ornament's inks over every way of those before it (one of each one's inks). The
 * same sums as layersReadOverAnything29 and readsUnderLayer29, in numbers (a stack is tried many times).
 */
function stackReads(
  words: string,
  ground: readonly BandLayer29[],
  ornaments: readonly WordsOrnament29[],
  shares: readonly number[],
): boolean {
  const ink = rgbOf(words);
  if (!ink) return false;
  let first: Way29 = { words: ink, dark: [0, 0, 0], light: [255, 255, 255] };
  for (const layer of ground) {
    const colour = rgbOf(layer.colour);
    if (!colour || !Number.isFinite(layer.alpha)) return false;
    first = wayUnder(first, colour, Math.min(1, Math.max(0, layer.alpha)), false);
  }
  let ways: Way29[] = [first];
  for (const [i, ornament] of ornaments.entries()) {
    const inks = [...new Set(ornament.inks)];
    const top = Number.isFinite(ornament.most) ? Math.min(1, Math.max(0, ornament.most)) : 1;
    const share = shares[i] ?? 1;
    if (inks.length === 0 || top <= 0 || share <= 0) continue;
    const alpha = Math.min(1, share * top + 1 / 255);
    const mixes = inkMixes(inks).map(rgbOf);
    const pure = inks.map(rgbOf);
    if (mixes.some((c) => c === null) || pure.some((c) => c === null)) return false;
    for (const way of ways)
      for (const colour of mixes as Rgb29[])
        if (wayReads(wayUnder(way, colour, alpha, ornament.above)) < WORDS_CONTRAST_MIN) return false;
    const next = new Map<string, Way29>();
    for (const way of ways)
      for (const colour of pure as Rgb29[]) {
        const under = wayUnder(way, colour, alpha, ornament.above);
        next.set([...under.words, ...under.dark, ...under.light].join(','), under);
      }
    ways = [...next.values()]
      .map((way) => ({ way, by: wayReads(way) }))
      .sort((a, b) => a.by - b.by)
      .slice(0, STACK_WAYS)
      .map(({ way }) => way);
  }
  return true;
}

const stacks = new Map<string, number[][]>();

/** The highest of `low`..`high` (255ths) at which `reads`, given it reads at `low`. */
function highestReading(low: number, high: number, reads: (step: number) => boolean): number {
  if (reads(high)) return high;
  let a = low,
    b = high;
  while (b - a > 1) {
    const mid = Math.floor((a + b) / 2);
    if (reads(mid)) a = mid;
    else b = mid;
  }
  return a;
}

/** Each ornament's share over the `line`th line's words on `ground` (stackedWordsShares29). */
function lineShares(
  words: string,
  ground: readonly BandLayer29[] | null,
  ornaments: readonly WordsOrnament29[],
  line: number,
): number[] {
  if (!ground || !layersReadOverAnything29(words, ground)) return ornaments.map(() => 1);
  const tops = ornaments.map((o) => (Number.isFinite(o.most) ? Math.min(1, Math.max(0, o.most)) : 1));
  // The most each may keep alone (every strength up to it reading: wordsShare29); a settled share is kept as it is.
  const alone = ornaments.map((o, i) =>
    o.share !== undefined
      ? Math.min(1, Math.max(0, typeof o.share === 'number' ? o.share : (o.share[line] ?? 1)))
      : wordsShare29(words, ground, [...new Set(o.inks)], tops[i] ?? 1, o.above),
  );
  const free = ornaments.flatMap((o, i) =>
    o.share === undefined && o.inks.length > 0 && (tops[i] ?? 0) > 0 ? [i] : [],
  );
  const shares = alone.map((share, i) => (free.includes(i) ? 0 : share));
  const reads = (trial: readonly number[]) => stackReads(words, ground, ornaments, trial);
  if (free.length === 0 || !reads(shares)) return shares;
  // Every free ornament gives up the same part of what it could keep alone...
  const scaled = (step: number) =>
    shares.map((share, i) =>
      free.includes(i) ? Math.floor((step / 255) * (alone[i] ?? 1) * 255 + 1e-9) / 255 : share,
    );
  const fair = scaled(highestReading(0, 255, (step) => reads(scaled(step))));
  // ...then each, in the order drawn, keeps as much more of it as the others leave.
  for (const i of free) {
    const from = Math.round((fair[i] ?? 0) * 255);
    const to = Math.round((alone[i] ?? 1) * 255);
    if (to <= from) continue;
    const at = (step: number) => fair.map((share, k) => (k === i ? step / 255 : share));
    fair[i] = highestReading(from, to, (step) => reads(at(step))) / 255;
  }
  return fair;
}

/**
 * The shares ornaments stacked over a band's words keep there (BAND round 4: D159, E159), for each ornament (in the
 * order they are drawn, those behind the words first) and each line (its ground: groundUnder; null for a line with no
 * words, or none under them). Where they all pass the same words at their strongest, each at its share, in any of
 * their inks, the words still read at 4.5:1 over any picture: every ornament gives up the same part of what it could
 * keep there alone (wordsShare29), the least that leaves the words reading, then each in turn keeps as much more as
 * the others leave. A settled share (a moving background's) is kept, and counted under the rest. 1 for all of them on
 * a line whose band alone cannot hold the words, as wordsShare29. `together`: the least of the lines' for every line.
 */
export function stackedWordsShares29(
  words: string,
  grounds: readonly (readonly BandLayer29[] | null)[],
  ornaments: readonly WordsOrnament29[],
): number[][] {
  const key = JSON.stringify([words, grounds, ornaments]);
  const known = stacks.get(key);
  if (known) return known.map((line) => [...line]);
  const lines = grounds.map((ground, line) => lineShares(words, ground, ornaments, line));
  const shares = ornaments.map((ornament, i) => {
    const own = lines.map((line) => line[i] ?? 1);
    if (!ornament.together) return own;
    const least = Math.min(1, ...own);
    return own.map(() => least);
  });
  if (stacks.size >= 256) stacks.clear();
  stacks.set(
    key,
    shares.map((line) => [...line]),
  );
  return shares;
}

/**
 * `colour` at `alpha` ("#rrggbbaa"), never over `cap`: as hexAlpha writes it (the nearest 255th) where the cap does
 * not bind, and rounded DOWN to it where it does, so 8-bit paint never draws it a shade over its cap.
 */
export function cappedHexAlpha29(colour: string, alpha: number, cap: number): string {
  const chosen = Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1;
  const most = Number.isFinite(cap) ? Math.min(1, Math.max(0, cap)) : 1;
  const byte = chosen <= most ? Math.round(chosen * 255) : Math.floor(most * 255 + 1e-9);
  return `${colour}${byte.toString(16).padStart(2, '0')}`;
}
