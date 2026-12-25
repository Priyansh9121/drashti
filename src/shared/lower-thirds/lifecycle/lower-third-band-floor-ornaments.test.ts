import { describe, expect, it } from 'vitest';
import { contrastRatio, over, WORDS_CONTRAST_MIN } from '../../words/contrast';
import {
  type BandLayer29,
  inkCap29,
  layersReadOverAnything29,
  lookFill29,
  readsUnderLayer29,
  stackedWordsShares29,
  type WordsOrnament29,
  wordsShare29,
} from './lower-third-band-floor';
import { groundUnder, motionWordsInks, motionWordsShare } from '../templates/lower-third-styles';
import { DEFAULT_LOWER_THIRD_LOOK, type LowerThirdLook } from '../lower-thirds';
import { ltMotion29, ltMotionIds29 } from '../motion/kit';
import { sampleLtContext29 } from '../motion/kit/conformance';

/*
 * The alpha.29 ornaments over a band's words (BAND round 4: D159, E159): an alpha.29 motion's accent plates, lights
 * and lines, an item's native faces and the Pro and Max live ray keep only the share of their strength over the
 * words' ink that leaves the words at 4.5:1 over any picture, as the moving backgrounds do (round 3), whether the
 * ornament is drawn behind the words or over them.
 */

const AMBER = '#f59e0b';
const NAVY = '#1e3a8a';
const look = (more: Partial<LowerThirdLook> = {}): LowerThirdLook => ({
  ...DEFAULT_LOWER_THIRD_LOOK,
  ...more,
});
const layerOf = (fill: string): BandLayer29 => ({
  colour: fill.slice(0, 7),
  alpha: parseInt(fill.slice(7, 9), 16) / 255,
});

/** Every colour of `inks` and each two mixed at every quarter (as the cap reads them). */
const mixesOf = (inks: readonly string[]) => {
  const out = [...inks];
  for (const [i, a] of inks.entries())
    for (const b of inks.slice(i + 1)) for (const t of [0.25, 0.5, 0.75]) out.push(over(b, t, a));
  return out;
};

/** Pictures from black to white, and coloured ones, under the band. */
const PICTURES = (() => {
  const steps = [0, 51, 102, 153, 204, 255];
  const out: string[] = [];
  for (const r of steps)
    for (const g of steps)
      for (const b of steps) out.push(`#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`);
  return out;
})();

/** The words' worst contrast with `colour` at `alpha` over them and the band, over every picture tried. */
function worstAbove(words: string, below: readonly BandLayer29[], colour: string, alpha: number): number {
  return Math.min(
    ...PICTURES.map((picture) => {
      const ground = below.reduce((under, layer) => over(layer.colour, layer.alpha, under), picture);
      return contrastRatio(over(colour, alpha, words), over(colour, alpha, ground));
    }),
  );
}

describe('an ornament drawn over the words (readsUnderLayer29)', () => {
  const below = [layerOf(lookFill29('#101828', 0.85, '#ffffff'))];

  it('tints the words as well as the band: light over light words reads as it does behind them', () => {
    for (const alpha of [0, 0.1, 0.2, 0.3, 0.5])
      expect(readsUnderLayer29('#ffffff', below, '#ffffff', alpha), String(alpha)).toBe(
        layersReadOverAnything29('#ffffff', [...below, { colour: '#ffffff', alpha }]),
      );
  });

  it('agrees with every picture tried: where it says the words read, they do', () => {
    for (const colour of ['#ffffff', AMBER, NAVY, '#fff6e2'])
      for (const alpha of [0.05, 0.1, 0.2, 0.35, 0.55]) {
        const said = readsUnderLayer29('#ffffff', below, colour, alpha);
        if (said)
          expect(
            worstAbove('#ffffff', below, colour, alpha),
            `${colour} at ${String(alpha)}`,
          ).toBeGreaterThanOrEqual(WORDS_CONTRAST_MIN);
      }
  });

  it('caps an ornament over the words no higher than one behind them where it darkens light words', () => {
    for (const bandOpacity of [0, 0.6, 0.85, 1]) {
      const ground = [layerOf(lookFill29('#101828', bandOpacity, '#ffffff'))];
      expect(inkCap29('#ffffff', ground, [AMBER], 1, true)).toBeLessThanOrEqual(
        inkCap29('#ffffff', ground, [AMBER], 1),
      );
    }
  });

  it('caps dark words under a light over them, which greys the words themselves', () => {
    const ground = [layerOf(lookFill29('#ffffff', 0.85, '#111111'))];
    const behind = inkCap29('#111111', ground, ['#fff6e2'], 0.55);
    const above = inkCap29('#111111', ground, ['#fff6e2'], 0.55, true);
    expect(above).toBeLessThan(behind);
    expect(readsUnderLayer29('#111111', ground, '#fff6e2', above + 1 / 255)).toBe(true);
  });
});

describe('wordsShare29: the share an ornament keeps over the words', () => {
  const ground = (l: LowerThirdLook, line = 0) => groundUnder(l, line);

  it('keeps all of it where nothing need give way, where there is no band, and for no ink', () => {
    const navy = look({ accent: NAVY, bandOpacity: 1 });
    expect(wordsShare29(navy.text, ground(navy), [NAVY], 1)).toBe(1);
    expect(wordsShare29('#ffffff', null, [AMBER], 1)).toBe(1);
    expect(wordsShare29('#ffffff', ground(look()), [], 1)).toBe(1);
    expect(wordsShare29('#ffffff', ground(look()), [AMBER], 0)).toBe(1);
    // "Words only": no band to hold the words; the ornament is drawn as designed.
    expect(wordsShare29('#ffffff', ground(look({ style: 'words' })), [AMBER], 1)).toBe(1);
  });

  it('keeps under all of an amber plate or white light behind light words, at every slider value', () => {
    for (const bandOpacity of [0, 0.35, 0.6, 0.85, 1]) {
      const l = look({ bandOpacity, accent: AMBER });
      for (const inks of [[AMBER], ['#ffffff'], [AMBER, '#ffffff']]) {
        const share = wordsShare29(l.text, ground(l), inks, 1);
        expect(share, `${inks.join('+')} at ${String(bandOpacity)}`).toBeLessThan(1);
        expect(share).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('leaves the words reading over every mix of the inks at the share kept, a step of paint past it included', () => {
    let capped = 0;
    for (const bandOpacity of [0, 0.35, 0.6, 0.85, 1])
      for (const accent of [AMBER, NAVY, '#ff9900', '#e11d48'])
        for (const text of ['#ffffff', '#111111'])
          for (const band of ['#101828', '#ffffff', '#1e3a8a'])
            for (const most of [1, 0.55, 0.08]) {
              const l = look({ bandOpacity, accent, text, band });
              const below = ground(l);
              if (!below || !layersReadOverAnything29(text, below)) continue;
              for (const inks of [[accent], [text], [accent, text], ['#fff6e2']])
                for (const above of [false, true]) {
                  const share = wordsShare29(text, below, inks, most, above);
                  if (share >= 1) continue;
                  capped++;
                  const painted = Math.min(1, share * most + 1 / 255);
                  for (const mix of mixesOf(inks))
                    expect(
                      above
                        ? readsUnderLayer29(text, below, mix, painted)
                        : layersReadOverAnything29(text, [...below, { colour: mix, alpha: painted }]),
                      `${text} on ${band} at ${String(bandOpacity)}, ${mix} ${above ? 'over' : 'behind'}`,
                    ).toBe(true);
                }
            }
    expect(capped).toBeGreaterThan(100);
  });
});

/**
 * Whether the words read on one line with each ornament at its share and a step of paint past it, every mix of its
 * inks over every way those before it may be painted (one ink of each), by contrast.ts's own sums.
 */
function stackHolds(
  words: string,
  ground: readonly BandLayer29[],
  stack: readonly WordsOrnament29[],
  shares: number[],
) {
  let ways: { words: string; below: BandLayer29[] }[] = [{ words, below: [...ground] }];
  for (const [i, ornament] of stack.entries()) {
    const share = shares[i] ?? 1;
    if (share <= 0) continue;
    const alpha = Math.min(1, share * ornament.most + 1 / 255);
    for (const way of ways)
      for (const colour of mixesOf([...new Set(ornament.inks)]))
        if (
          !(ornament.above
            ? readsUnderLayer29(way.words, way.below, colour, alpha)
            : layersReadOverAnything29(way.words, [...way.below, { colour, alpha }]))
        )
          return false;
    ways = ways.flatMap((way) =>
      [...new Set(ornament.inks)].map((colour) => ({
        words: ornament.above ? over(colour, alpha, way.words) : way.words,
        below: [...way.below, { colour, alpha }],
      })),
    );
  }
  return true;
}

describe('ornaments stacked over the same words (stackedWordsShares29)', () => {
  const RAY = 0.4 * 0.2;
  const GLINT: WordsOrnament29 = { inks: ['#fff6e2'], most: 0.55, together: true };
  const stackOf = (accent: string): WordsOrnament29[] => [
    { inks: [accent, '#ffffff'], most: 1 },
    { inks: ['#ffffff'], most: RAY, together: true },
    GLINT,
  ];

  it('the red: capped each as if alone, an amber plate, the live ray and a glint over the same words go under 4.5:1', () => {
    const l = look({ accent: AMBER, bandOpacity: 0.85 });
    const ground = groundUnder(l) ?? [];
    const alone = stackOf(AMBER).map((o) => wordsShare29(l.text, ground, o.inks, o.most));
    expect(alone.every((share) => share > 0)).toBe(true);
    expect(stackHolds(l.text, ground, stackOf(AMBER), alone)).toBe(false);
  });

  it('keeps a lone ornament to what it keeps alone (wordsShare29), and a harmless one whole', () => {
    for (const bandOpacity of [0, 0.6, 0.85, 1]) {
      const l = look({ accent: AMBER, bandOpacity });
      const ground = groundUnder(l);
      for (const ornament of stackOf(AMBER))
        expect(stackedWordsShares29(l.text, [ground], [ornament])).toEqual([
          [wordsShare29(l.text, ground, ornament.inks, ornament.most)],
        ]);
      const navy = look({ accent: NAVY, bandOpacity });
      expect(
        stackedWordsShares29(
          navy.text,
          [groundUnder(navy)],
          [
            { inks: [NAVY], most: 1 },
            { inks: ['#ffffff'], most: RAY },
          ],
        )[0],
      ).toEqual([1]);
    }
  });

  it('leaves none of them out: each keeps some of what it keeps alone, and none could keep a 255th more', () => {
    const l = look({ accent: AMBER, bandOpacity: 0.85 });
    const ground = groundUnder(l) ?? [];
    const stack = stackOf(AMBER);
    const shares = stackedWordsShares29(l.text, [ground], stack).map((line) => line[0] ?? 1);
    expect(stackHolds(l.text, ground, stack, shares)).toBe(true);
    for (const [i, ornament] of stack.entries()) {
      const alone = wordsShare29(l.text, ground, ornament.inks, ornament.most);
      expect(shares[i], String(i)).toBeGreaterThan(0);
      expect(shares[i], String(i)).toBeLessThan(alone);
      const more = shares.map((share, k) => (k === i ? share + 1 / 255 : share));
      expect(stackHolds(l.text, ground, stack, more), `${String(i)} a 255th more`).toBe(false);
    }
  });

  it('leaves the words reading under every way the whole stack may be painted, at every slider value and look', () => {
    let checked = 0;
    for (const bandOpacity of [0, 0.35, 0.6, 0.85, 1])
      for (const accent of [AMBER, NAVY, '#e11d48'])
        for (const text of ['#ffffff', '#111111'])
          for (const band of ['#101828', '#ffffff', '#1e3a8a'])
            for (const above of [false, true]) {
              const l = look({ bandOpacity, accent, text, band });
              const grounds = [groundUnder(l), groundUnder(l, 1)];
              const stack: WordsOrnament29[] = [
                { inks: [accent, text], most: 1 },
                { inks: [accent], most: 1 },
                { inks: ['#ffffff'], most: RAY, together: true },
                { inks: ['#c2a26c'], most: 1, together: true },
                { ...GLINT, above },
              ];
              const shares = stackedWordsShares29(text, grounds, stack);
              for (const [line, ground] of grounds.entries()) {
                if (!ground || !layersReadOverAnything29(text, ground)) {
                  for (const ornament of shares) expect(ornament[line]).toBe(1);
                  continue;
                }
                checked++;
                expect(
                  stackHolds(
                    text,
                    ground,
                    stack,
                    shares.map((ornament) => ornament[line] ?? 1),
                  ),
                  `${text} on ${band} at ${String(bandOpacity)}, ${accent}, faces ${above ? 'over' : 'under'}`,
                ).toBe(true);
              }
            }
    expect(checked).toBeGreaterThan(150);
  });

  it('gives an ornament masked as one the least of its lines’ shares, and keeps a settled share as it is', () => {
    const l = look({ accent: AMBER, style: 'split', bandOpacity: 0.85 });
    const grounds = [groundUnder(l), groundUnder(l, 1)];
    const [apart] = stackedWordsShares29(l.text, grounds, [{ inks: ['#ffffff'], most: 0.5 }]);
    const [together] = stackedWordsShares29(l.text, grounds, [
      { inks: ['#ffffff'], most: 0.5, together: true },
    ]);
    expect(apart?.[0]).not.toBe(apart?.[1]);
    expect(together).toEqual([Math.min(...(apart ?? [])), Math.min(...(apart ?? []))]);
    // A settled share is kept on each line that can hold the words (each its own where given per line); the second
    // line here, white words on the amber band, cannot, and keeps all of it.
    expect(layersReadOverAnything29(l.text, grounds[1] ?? [])).toBe(false);
    const [settled] = stackedWordsShares29(l.text, grounds, [{ inks: ['#ffffff'], most: 0.5, share: 0.4 }]);
    expect(settled).toEqual([0.4, 1]);
    const box = look({ accent: AMBER, bandOpacity: 0.85 });
    const [each] = stackedWordsShares29(
      box.text,
      [groundUnder(box), groundUnder(box, 1)],
      [{ inks: ['#ffffff'], most: 0.5, share: [0.4, 0.2] }],
    );
    expect(each).toEqual([0.4, 0.2]);
  });

  it('keeps all of every ornament where the band alone cannot hold the words, or there is none', () => {
    for (const style of ['words', 'glass'] as const) {
      const l = look({ accent: AMBER, style });
      const ground = groundUnder(l);
      if (ground) expect(layersReadOverAnything29(l.text, ground)).toBe(false);
      expect(stackedWordsShares29(l.text, [ground], [{ inks: [AMBER], most: 1 }, GLINT])).toEqual([[1], [1]]);
    }
  });

  it('counts a moving background, at the share round 3 settled, under every ornament after it', () => {
    const l = look({ accent: AMBER, motion: 'shine', bandOpacity: 0.85 });
    const pieces = motionWordsInks('shine', l);
    if (!pieces) throw new Error('Expected the light passing over');
    const share = motionWordsShare('shine', l);
    expect(share).toBe(wordsShare29(l.text, groundUnder(l), pieces.inks, pieces.most));
    const [kept, after] = stackedWordsShares29(
      l.text,
      [groundUnder(l)],
      [
        { ...pieces, share, together: true },
        { inks: [AMBER], most: 1 },
      ],
    );
    expect(kept).toEqual([share]);
    expect(after?.[0]).toBeLessThan(wordsShare29(l.text, groundUnder(l), [AMBER], 1));
    expect(
      stackHolds(
        l.text,
        groundUnder(l) ?? [],
        [
          { ...pieces, share, together: true },
          { inks: [AMBER], most: 1 },
        ],
        [share, after?.[0] ?? 1],
      ),
    ).toBe(true);
    expect(motionWordsInks('none', l)).toBeNull();
  });
});

describe('the 48 alpha.29 motions over the default band (the red this fixes)', () => {
  const ctx = sampleLtContext29({ movement: 'bold' });
  const inkOf = (l: LowerThirdLook, ink: string | undefined) =>
    ink === 'accent' || ink === 'fromAccent'
      ? (l.accent ?? AMBER)
      : ink === 'text' || ink === 'fromText'
        ? l.text
        : null;

  it('lay accent and text-ink parts over the band that would take light words under 4.5:1 at full strength', () => {
    const l = look({ accent: AMBER });
    const below = groundUnder(l) ?? [];
    let under = 0;
    for (const id of ltMotionIds29())
      for (const node of ltMotion29(id)?.scene(ctx) ?? []) {
        const colour = inkOf(l, node.fill) ?? inkOf(l, node.stroke);
        if (colour && !layersReadOverAnything29(l.text, [...below, { colour, alpha: 1 }])) under++;
      }
    expect(under, 'parts in the accent or the words’ colour').toBeGreaterThan(48);
    expect(contrastRatio('#ffffff', AMBER)).toBeLessThan(WORDS_CONTRAST_MIN);
  });

  it('keep, over the words, a share at which every run of them reads, light and the accent mixed', () => {
    for (const bandOpacity of [0, 0.85, 1]) {
      const l = look({ accent: AMBER, bandOpacity });
      const below = groundUnder(l) ?? [];
      for (const id of ltMotionIds29()) {
        const inks = [
          ...new Set(
            (ltMotion29(id)?.scene(ctx) ?? []).flatMap((node) =>
              node.fill === 'ground' || node.fill === 'fromGround'
                ? []
                : [inkOf(l, node.fill), inkOf(l, node.stroke)].filter((c): c is string => c !== null),
            ),
          ),
        ];
        if (inks.length === 0) continue;
        const share = wordsShare29(l.text, below, inks, 1);
        expect(share, `${id} at ${String(bandOpacity)}`).toBeLessThan(1);
        for (const mix of mixesOf(inks))
          expect(
            layersReadOverAnything29(l.text, [...below, { colour: mix, alpha: share + 1 / 255 }]),
            id,
          ).toBe(true);
      }
    }
  });
});
