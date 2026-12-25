import { describe, expect, it } from 'vitest';
import { contrastRatio, over, WORDS_CONTRAST_MIN } from '../../words/contrast';
import {
  type BandLayer29,
  cappedHexAlpha29,
  inkCap29,
  layersReadOverAnything29,
  lookFill29,
} from './lower-third-band-floor';
import {
  groundUnder,
  hexAlpha,
  LOWER_THIRD_MOTIONS,
  LOWER_THIRD_STYLES,
  type LowerThirdMotion,
  motionIsFill,
  motionPieces,
  motionWordsShare,
  styleDrawing,
} from '../templates/lower-third-styles';
import { LEGACY_LOWER_THIRD_TEMPLATES } from '../templates/lower-third-templates';
import { DEFAULT_LOWER_THIRD_LOOK, type LowerThirdLook } from '../lower-thirds';

/*
 * The floor under the moving backgrounds over an older lower third's band (the lead's ruling, 16 Dec): "Colours
 * changing gently" never brings the second colour so far over the band that the words stop reading over the mix, and
 * light or the second colour passing behind the words keeps over their box only as much of its strength as leaves
 * them at 4.5:1 over any picture, at every moment. Placeholder colours and the shipped looks only.
 */

const look = (more: Partial<LowerThirdLook>): LowerThirdLook => ({ ...DEFAULT_LOWER_THIRD_LOOK, ...more });
/** Backgrounds across the range: a 6×6×6 grid of colours and every grey. */
const BACKGROUNDS = [
  ...[0, 51, 102, 153, 204, 255].flatMap((r) =>
    [0, 51, 102, 153, 204, 255].flatMap((g) => [0, 51, 102, 153, 204, 255].map((b) => [r, g, b] as const)),
  ),
  ...Array.from({ length: 256 }, (_, v) => [v, v, v] as const),
].map((rgb) => `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`);
/**
 * Each of BACKGROUNDS under `layers` (bottom first) as drawn, each colour once. Every background is drawn through every
 * layer; one that comes out a colour another already did reads the same, so it is read once. Kept per set of layers.
 */
const drawnOver = new Map<string, readonly string[]>();
const composites = (layers: readonly BandLayer29[]): readonly string[] => {
  const key = layers.map(({ colour, alpha }) => `${colour} ${String(alpha)}`).join(', ');
  let drawn = drawnOver.get(key);
  if (!drawn) {
    const top = layers.at(-1);
    drawn = top
      ? [...new Set(composites(layers.slice(0, -1)).map((under) => over(top.colour, top.alpha, under)))]
      : [...new Set(BACKGROUNDS)];
    drawnOver.set(key, drawn);
  }
  return drawn;
};
/** Whether `words` read on `colour`, kept: the same two colours meet again and again. */
const readOn = new Map<string, boolean>();
const readsOn = (words: string, colour: string): boolean => {
  const key = `${words} ${colour}`;
  let reads = readOn.get(key);
  if (reads === undefined) {
    reads = contrastRatio(words, colour) >= WORDS_CONTRAST_MIN;
    readOn.set(key, reads);
  }
  return reads;
};
/** Whether `words` read over `layers` (bottom first) over every one of BACKGROUNDS. */
const readsOverAll = (words: string, layers: readonly BandLayer29[]) => {
  // The layers under the last one are the band's own, read again and again: their composites are kept.
  const top = layers.at(-1);
  return composites(top ? layers.slice(0, -1) : layers).every((under) =>
    readsOn(words, top ? over(top.colour, top.alpha, under) : under),
  );
};
/** A "#rrggbbaa" colour's alpha. */
const alphaOf = (fill: string) => parseInt(fill.slice(7, 9), 16) / 255;

/** Every colour a piece is drawn in and how solid, read here on its own (not by the code under test). */
const inksIn = (piece: object) => {
  const css = JSON.stringify(piece);
  return [
    ...[...css.matchAll(/rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/gu)].map((m) => ({
      colour: `#${[m[1], m[2], m[3]].map((c) => Number(c).toString(16).padStart(2, '0')).join('')}`,
      alpha: Number(m[4]),
    })),
    ...[...css.matchAll(/(#[\da-f]{6})([\da-f]{2})?(?![\da-f])/gu)].map((m) => ({
      colour: m[1] ?? '',
      alpha: m[2] === undefined ? 1 : parseInt(m[2], 16) / 255,
    })),
  ];
};
/** How solid a background's pieces may be at one place: all of them there, each at its strongest. */
const strongest = (motion: LowerThirdMotion, l: LowerThirdLook) =>
  1 -
  motionPieces(motion, l).reduce(
    (clear, piece) => clear * (1 - Math.max(0, ...inksIn(piece).map((i) => i.alpha))),
    1,
  );
/** Each colour the pieces may make together: each ink, and each two mixed at every quarter. */
const mixesOf = (motion: LowerThirdMotion, l: LowerThirdLook) => {
  const inks = [...new Set(motionPieces(motion, l).flatMap((p) => inksIn(p).map((i) => i.colour)))];
  return [
    ...inks,
    ...inks.flatMap((a, i) => inks.slice(i + 1).flatMap((b) => [0.25, 0.5, 0.75].map((t) => over(b, t, a)))),
  ];
};

/** Every shipped older look, drawn in one of the twelve older styles. */
const SHIPPED = LEGACY_LOWER_THIRD_TEMPLATES.map((t) => ({ id: t.id, look: t.input.look })).filter(
  ({ look: l }) => (LOWER_THIRD_STYLES as readonly string[]).includes(l.style ?? 'box'),
);
/** Placeholder colour pairs, light words on dark and dark on light, with a second colour each. */
const PAIRS = [
  { text: '#ffffff', band: '#101828', accent: '#f59e0b' },
  { text: '#ffffff', band: '#1e3a8a', accent: '#fde047' },
  { text: '#fff7ed', band: '#7c2d12', accent: '#fbbf24' },
  { text: '#1f2937', band: '#fef3c7', accent: '#b45309' },
  { text: '#111111', band: '#ffffff', accent: '#2563eb' },
] as const;
const SLIDER = [0, 0.35, 0.6, 0.85, 1];
const PIECED = LOWER_THIRD_MOTIONS.filter((m) => m !== 'none' && m !== 'tint' && !motionIsFill(m));

describe('the cap on a layer over a band', () => {
  it('is the last hundredth at which every ink, and every two mixed, still leave the words reading, a step of paint past it too', () => {
    const cases: { words: string; band: string; inks: string[] }[] = [
      { words: '#ffffff', band: '#101828', inks: ['#ffffff'] },
      { words: '#ffffff', band: '#101828', inks: ['#ffffff', '#f59e0b'] },
      { words: '#1f2937', band: '#fef3c7', inks: ['#b45309'] },
      { words: '#111111', band: '#ffffff', inks: ['#000000', '#ffffff'] },
    ];
    for (const { words, band, inks } of cases) {
      const below = [{ colour: band, alpha: 1 }];
      const cap = inkCap29(words, below, inks, 1);
      expect(cap, `${words} on ${band}`).toBeLessThan(1);
      expect(Math.round(cap * 100) / 100).toBe(cap);
      const [a = '', b] = inks;
      const all = [...inks, ...(b === undefined ? [] : [0.25, 0.5, 0.75].map((t) => over(b, t, a)))];
      for (let step = 0; step <= Math.round(cap * 100); step++)
        for (const colour of all)
          expect(
            readsOverAll(words, [...below, { colour, alpha: Math.min(1, step / 100 + 1 / 255) }]),
            `${words} on ${band} under ${colour} at ${String(step)}%`,
          ).toBe(true);
      expect(
        all.every((colour) =>
          layersReadOverAnything29(words, [...below, { colour, alpha: cap + 0.01 + 1 / 255 }]),
        ),
      ).toBe(false);
    }
  });

  it('gives way not at all where nothing need (the most it is asked), nor where the band alone cannot hold the words', () => {
    expect(inkCap29('#ffffff', [{ colour: '#000000', alpha: 1 }], ['#202020'], 0.7)).toBe(0.7);
    expect(inkCap29('#ffffff', [{ colour: '#101828', alpha: 1 }], ['#ffffff'], 0.05)).toBe(0.05);
    // Middle grey cannot hold white words at all: the background is drawn as designed.
    expect(inkCap29('#ffffff', [{ colour: '#808080', alpha: 1 }], ['#ffffff'], 0.9)).toBe(0.9);
    expect(inkCap29('#ffffff', [], ['#ffffff'], 0.4)).toBe(0.4);
  });

  it('writes a colour as hexAlpha does under its cap, and rounded down to it over', () => {
    for (let step = 0; step <= 40; step++) {
      const alpha = step / 40;
      expect(cappedHexAlpha29('#f59e0b', alpha, 1)).toBe(hexAlpha('#f59e0b', alpha));
      expect(cappedHexAlpha29('#f59e0b', alpha, alpha)).toBe(hexAlpha('#f59e0b', alpha));
      const capped = cappedHexAlpha29('#f59e0b', 1, alpha);
      expect(alphaOf(capped)).toBeLessThanOrEqual(alpha);
      expect(alphaOf(capped)).toBeGreaterThan(alpha - 1 / 255);
    }
    expect(cappedHexAlpha29('#123456', Number.NaN, 0.5)).toBe('#1234567f');
    expect(cappedHexAlpha29('#123456', 0.5, Number.NaN)).toBe(hexAlpha('#123456', 0.5));
  });
});

describe('the ground under the words', () => {
  it('is each style’s fill as drawn: the band’s, glass’s under its light, two colours’ own; none for words alone', () => {
    for (const style of LOWER_THIRD_STYLES)
      for (const bandOpacity of SLIDER) {
        const l = look({ style, accent: '#fde047', bandOpacity });
        const drawn = styleDrawing(l, 50);
        if (style === 'words') {
          expect(groundUnder(l)).toBeNull();
          continue;
        }
        const ground = groundUnder(l) ?? [];
        if (style === 'glass') {
          expect(ground).toHaveLength(2);
          const byte = Math.round((ground[0]?.alpha ?? 0) * 255);
          expect(String(drawn.shape['background'])).toContain(
            `${ground[0]?.colour ?? ''}${byte.toString(16).padStart(2, '0')}`,
          );
          expect(ground[1]).toEqual({ colour: '#ffffff', alpha: 0.24 });
          continue;
        }
        const fill =
          drawn.fill === 'lines' ? String(drawn.line(0)['background']) : String(drawn.shape['background']);
        expect(ground).toEqual([{ colour: fill.slice(0, 7), alpha: alphaOf(fill) }]);
        if (style === 'split') {
          const second = String(drawn.line(1)['background']);
          expect(groundUnder(l, 1)).toEqual([{ colour: second.slice(0, 7), alpha: alphaOf(second) }]);
        }
      }
  });
});

describe('colours changing gently', () => {
  const tint = (l: LowerThirdLook) => String(motionPieces('tint', l)[0]?.['background']);
  const stops = (l: LowerThirdLook) =>
    [...tint(l).matchAll(/#[\da-f]{8}/gu)].map((m) => ({ colour: m[0].slice(0, 7), alpha: alphaOf(m[0]) }));

  it('is drawn exactly as before where the words read over the band and the second colour mixed', () => {
    for (const bandOpacity of [1, 0.85, 0])
      for (const accent of ['#f59e0b', '#ff9900', '#2563eb']) {
        const l = look({ motion: 'tint', accent, bandOpacity });
        expect(tint(l), `${accent} at ${String(bandOpacity)}`).toBe(
          `linear-gradient(90deg, ${hexAlpha(accent, bandOpacity)} 0%, ${hexAlpha(accent, bandOpacity * 0.3)} 100%)`,
        );
      }
  });

  it('with the slider under the band’s floor there is no room over it: a light second colour stays off; just above, a little', () => {
    const at = (bandOpacity: number) => tint(look({ motion: 'tint', accent: '#f59e0b', bandOpacity }));
    // The default band's floor for white words is about 60%: at 35% the band is drawn at it, with no room to spare.
    expect(at(0.35)).toBe('linear-gradient(90deg, #f59e0b00 0%, #f59e0b00 100%)');
    const start = alphaOf(/#[\da-f]{8}/u.exec(at(0.6))?.[0] ?? '');
    expect(start).toBeGreaterThan(0);
    expect(start).toBeLessThan(Math.round(0.6 * 255) / 255);
  });

  it('never brings the second colour so far over the band that the words stop reading over the mix, at any moment', () => {
    let capped = 0;
    for (const pair of PAIRS)
      for (const style of LOWER_THIRD_STYLES)
        for (const bandOpacity of SLIDER) {
          const l = look({ ...pair, style, motion: 'tint', bandOpacity });
          const [start, end] = stops(l);
          expect(start?.colour).toBe(pair.accent);
          // Its end is 30% of its start, as designed, however far it comes.
          expect(Math.abs((end?.alpha ?? 0) - 0.3 * (start?.alpha ?? 0))).toBeLessThanOrEqual(1 / 255);
          // Over the band at most halfway (its piece's opacity): the most it comes, at its start.
          const peak = 0.5 * (start?.alpha ?? 0);
          if ((start?.alpha ?? 0) < Math.round(bandOpacity * 255) / 255) capped += 1;
          for (const ground of [groundUnder(l), ...(style === 'split' ? [groundUnder(l, 1)] : [])]) {
            if (!ground || !readsOverAll(l.text, ground)) continue;
            for (let k = 0; k <= 10; k++)
              expect(
                readsOverAll(l.text, [...ground, { colour: pair.accent, alpha: (peak * k) / 10 }]),
                `${pair.text} on ${pair.band} with ${pair.accent}, ${style} at ${String(bandOpacity)}`,
              ).toBe(true);
          }
        }
    expect(capped, 'some colours need it').toBeGreaterThan(10);
  });
});

describe('light and the second colour passing behind the words', () => {
  it('keep all their strength for None, the colours sweeping and changing, words alone, and glass held at its 100% look', () => {
    for (const motion of LOWER_THIRD_MOTIONS)
      for (const bandOpacity of SLIDER) {
        if (motion === 'none' || motion === 'tint' || motionIsFill(motion))
          expect(motionWordsShare(motion, look({ motion, bandOpacity }))).toBe(1);
        expect(motionWordsShare(motion, look({ motion, bandOpacity, style: 'words' }))).toBe(1);
        expect(motionWordsShare(motion, look({ motion, bandOpacity, style: 'glass' }))).toBe(1);
      }
  });

  it('keep over the words’ box only as much as leaves them reading over any picture, however the pieces meet', () => {
    let capped = 0;
    for (const motion of PIECED)
      for (const pair of PAIRS)
        // The box's ground is every style's but glass's, words alone's and two colours' (their second line's own).
        for (const style of ['box', 'split'] as const)
          for (const bandOpacity of SLIDER)
            for (const line of style === 'split' ? [0, 1] : [0]) {
              const l = look({ ...pair, style, motion, bandOpacity });
              const share = motionWordsShare(motion, l, line);
              const ground = groundUnder(l, line) ?? [];
              const what = `${motion}: ${pair.text} on ${pair.band}, ${style} line ${String(line)} at ${String(bandOpacity)}`;
              expect(share, what).toBeGreaterThanOrEqual(0);
              expect(share, what).toBeLessThanOrEqual(1);
              // In 255ths of paint, as a mask draws it.
              expect(Math.abs(share * 255 - Math.round(share * 255)), what).toBeLessThan(1e-6);
              if (share === 1) continue;
              capped += 1;
              const most = strongest(motion, l);
              const mixes = mixesOf(motion, l);
              // Given way only where the pieces at full strength would take the words under the floor...
              expect(
                mixes.every((colour) =>
                  layersReadOverAnything29(l.text, [...ground, { colour, alpha: most }]),
                ),
                what,
              ).toBe(false);
              // ...and at what they keep, every ink and mix reads over every picture.
              for (const colour of mixes)
                expect(
                  readsOverAll(l.text, [...ground, { colour, alpha: most * share }]),
                  `${what}: ${colour}`,
                ).toBe(true);
            }
    expect(capped).toBeGreaterThan(100);
    // Its own bound: it reads every case over every picture (22.7 s on a loaded Mac before its reads were kept).
  }, 60_000);

  it('the band at its floor leaves no room: there the pieces keep none of their strength behind the words', () => {
    for (const motion of ['sparkles', 'shine', 'stars', 'streaks'] as const)
      expect(motionWordsShare(motion, look({ motion, bandOpacity: 0 })), motion).toBe(0);
    // ...while above it they keep some, and the band at 100% more.
    const at = (bandOpacity: number) =>
      motionWordsShare('sparkles', look({ motion: 'sparkles', bandOpacity }));
    expect(at(0.85)).toBeGreaterThan(0);
    expect(at(1)).toBeGreaterThan(at(0.85));
    expect(alphaOf(lookFill29('#101828', 0, '#ffffff'))).toBeGreaterThan(0.5);
  });

  it('on the shipped older looks: kept whole where they read, given way where a light or the second colour would take the words under', () => {
    const moving = SHIPPED.filter(({ look: l }) => l.motion !== undefined && l.motion !== 'none');
    expect(moving.length).toBeGreaterThan(20);
    let whole = 0;
    for (const { id, look: shipped } of moving)
      for (const line of shipped.style === 'split' ? [0, 1] : [0]) {
        const share = motionWordsShare(shipped.motion ?? 'none', shipped, line);
        if (share === 1) {
          whole += 1;
          continue;
        }
        const ground = groundUnder(shipped, line) ?? [];
        const most = strongest(shipped.motion ?? 'none', shipped);
        for (const colour of mixesOf(shipped.motion ?? 'none', shipped))
          expect(readsOverAll(shipped.text, [...ground, { colour, alpha: most * share }]), id).toBe(true);
      }
    expect(whole).toBeGreaterThan(5);
  });
});
