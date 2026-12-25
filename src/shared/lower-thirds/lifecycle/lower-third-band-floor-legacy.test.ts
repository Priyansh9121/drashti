import { describe, expect, it } from 'vitest';
import { contrastRatio, over, WORDS_CONTRAST_MIN } from '../../words/contrast';
import {
  bandFloor29,
  bandReadsOverAnything29,
  blendFloor29,
  flooredHexAlpha29,
  layersFloor29,
  layersReadOverAnything29,
  lookFill29,
} from './lower-third-band-floor';
import {
  DEFAULT_ACCENT,
  hexAlpha,
  LOWER_THIRD_STYLES,
  motionPieces,
  styleDrawing,
} from '../templates/lower-third-styles';
import { LEGACY_LOWER_THIRD_TEMPLATES } from '../templates/lower-third-templates';
import { DEFAULT_LOWER_THIRD_LOOK, type LowerThirdLook } from '../lower-thirds';

/*
 * The band floor on the older lower-third styles and the 48 alpha.29 motions' reading grounds (the lead's ruling, 16
 * Dec): "How solid the band is" never takes their words under 4.5:1 over any picture, and a band at 100% is drawn
 * exactly as before. Placeholder colours and the shipped looks only.
 */

const look = (more: Partial<LowerThirdLook>): LowerThirdLook => ({ ...DEFAULT_LOWER_THIRD_LOOK, ...more });
/** A "#rrggbbaa" fill's colour and alpha. */
const parts = (fill: string) => {
  expect(fill).toMatch(/^#[\da-f]{8}$/u);
  return { colour: fill.slice(0, 7), alpha: parseInt(fill.slice(7), 16) / 255 };
};
/** Backgrounds across the range: a 6×6×6 grid of colours and every grey. */
const BACKGROUNDS = [
  ...[0, 51, 102, 153, 204, 255].flatMap((r) =>
    [0, 51, 102, 153, 204, 255].flatMap((g) => [0, 51, 102, 153, 204, 255].map((b) => [r, g, b] as const)),
  ),
  ...Array.from({ length: 256 }, (_, v) => [v, v, v] as const),
].map((rgb) => `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`);
/** Whether `words` read on `fill` ("#rrggbbaa") over every one of BACKGROUNDS. */
const readsOverAll = (words: string, fill: string) => {
  const { colour, alpha } = parts(fill);
  return BACKGROUNDS.every((bg) => contrastRatio(words, over(colour, alpha, bg)) >= WORDS_CONTRAST_MIN);
};

/** Every shipped older look, drawn in one of the twelve older styles. */
const SHIPPED = LEGACY_LOWER_THIRD_TEMPLATES.map((t) => ({ id: t.id, look: t.input.look })).filter(
  ({ look }) => (LOWER_THIRD_STYLES as readonly string[]).includes(look.style ?? 'box'),
);
/** Each fill an older style lays behind its words, as styleDrawing writes it. */
const fills = (drawn: ReturnType<typeof styleDrawing>) => {
  if (drawn.fill === 'none') return [];
  if (drawn.fill === 'lines') return [0, 1, 2].map((i) => String(drawn.line(i)['background']));
  return [String(drawn.shape['background'])];
};

describe('the band floor, over layers', () => {
  it('one layer reads exactly as a single ground does', () => {
    for (const [words, ground] of [
      ['#ffffff', '#101828'],
      ['#1f2937', '#fef3c7'],
      ['#ffffff', '#757575'],
      ['#fff7ed', '#7c2d12'],
    ] as const)
      for (let step = 0; step <= 20; step++)
        expect(
          layersReadOverAnything29(words, [{ colour: ground, alpha: step / 20 }]),
          `${words} ${ground}`,
        ).toBe(bandReadsOverAnything29(words, ground, step / 20));
  });

  it('a light laid over the band counts: white words under glass’s light never read over a white picture', () => {
    const glass = [
      { colour: '#0f172a', alpha: 0.6 },
      { colour: '#ffffff', alpha: 0.24 },
    ];
    expect(layersReadOverAnything29('#ffffff', glass)).toBe(false);
    // Over white, the picture shows through the band and the light lightens it: well under 4.5:1.
    expect(contrastRatio('#ffffff', over('#ffffff', 0.24, over('#0f172a', 0.6, '#ffffff')))).toBeLessThan(
      WORDS_CONTRAST_MIN,
    );
    // Without the light, at 100%, the same band holds.
    expect(layersReadOverAnything29('#ffffff', [{ colour: '#0f172a', alpha: 1 }])).toBe(true);
  });

  it('the floor of layers is the least hundredth of the slider that reads, a fixed layer staying as it is', () => {
    const layers = [
      { colour: '#101828', alpha: 1 },
      { colour: '#ffffff', alpha: 0.05, fixed: true },
    ];
    const floor = layersFloor29(['#ffffff'], layers);
    expect(floor).toBeGreaterThan(0.5);
    expect(floor).toBeLessThan(1);
    const at = (slider: number) => [
      { colour: '#101828', alpha: slider },
      { colour: '#ffffff', alpha: 0.05 },
    ];
    expect(layersReadOverAnything29('#ffffff', at(floor))).toBe(true);
    expect(layersReadOverAnything29('#ffffff', at(floor - 0.01))).toBe(false);
    // The light makes it need more than the band alone.
    expect(floor).toBeGreaterThan(bandFloor29(['#ffffff'], '#101828'));
    // Out of reach even at 100%: the slider at 100%.
    expect(
      layersFloor29(
        ['#ffffff'],
        [
          { colour: '#0f172a', alpha: 0.6 },
          { colour: '#ffffff', alpha: 0.24, fixed: true },
        ],
      ),
    ).toBe(1);
    expect(layersFloor29([], layers)).toBe(0);
    expect(layersFloor29(['#ffffff'], [])).toBe(1);
    expect(layersFloor29(['#ffffff'], [{ colour: 'white', alpha: 1 }])).toBe(1);
  });
});

describe('an older style’s fill', () => {
  it('is written as hexAlpha wrote it wherever the slider is a step of paint or more above the floor', () => {
    for (const floor of [0, 0.3, 0.54, 0.62, 0.99])
      for (let step = 0; step <= 100; step++) {
        const alpha = step / 100;
        if (alpha >= floor + 1 / 255)
          expect(flooredHexAlpha29('#101828', alpha, floor)).toBe(hexAlpha('#101828', alpha));
      }
  });

  it('is never under its floor, rounded up to the next 255th where the floor binds', () => {
    for (const floor of [0, 0.31, 0.54, 0.62, 0.66, 1])
      for (let step = 0; step <= 100; step++) {
        const { alpha } = parts(flooredHexAlpha29('#101828', step / 100, floor));
        expect(alpha).toBeGreaterThanOrEqual(floor);
        expect(alpha).toBeGreaterThanOrEqual(Math.round((step / 100) * 255) / 255);
      }
    expect(flooredHexAlpha29('#000000', 0.35, 0.54)).toBe('#0000008a');
    expect(flooredHexAlpha29('#000000', 0, 0.54)).toBe('#0000008a');
  });

  it('at 100% is "ff", whatever the floor; out of range or not a number, it is solid', () => {
    for (const floor of [0, 0.5, 1]) expect(flooredHexAlpha29('#123456', 1, floor)).toBe('#123456ff');
    expect(flooredHexAlpha29('#123456', 1.5, 0)).toBe('#123456ff');
    expect(flooredHexAlpha29('#123456', -1, 0)).toBe('#12345600');
    expect(flooredHexAlpha29('#123456', Number.NaN, 0)).toBe('#123456ff');
    expect(flooredHexAlpha29('#123456', 0, Number.NaN)).toBe('#123456ff');
  });

  it('reads over every picture once floored, and is the 100% fill where the floor is out of reach', () => {
    for (const [words, colour] of [
      ['#ffffff', '#101828'],
      ['#ffffff', '#000000'],
      ['#fff7ed', '#7c2d12'],
      ['#1f2937', '#ffffff'],
      ['#1f2937', '#fef3c7'],
    ] as const) {
      const fill = lookFill29(colour, 0, words);
      expect(parts(fill).alpha, `${words} on ${colour}`).toBeGreaterThanOrEqual(bandFloor29([words], colour));
      expect(readsOverAll(words, fill), `${words} on ${colour}`).toBe(true);
      expect(lookFill29(colour, 1, words)).toBe(hexAlpha(colour, 1));
    }
    // White on orange is under 4.5:1 even solid: the floor is 100%.
    expect(lookFill29('#ff9900', 0.2, '#ffffff')).toBe('#ff9900ff');
  });

  it('a sweep of two colours takes the floor its most demanding colour needs, ends and every quarter between', () => {
    const floor = blendFloor29('#fffaf0', '#7c2d12', '#b45309');
    for (const t of [0, 0.25, 0.5, 0.75, 1])
      expect(floor).toBeGreaterThanOrEqual(bandFloor29(['#fffaf0'], over('#b45309', t, '#7c2d12')));
    expect(floor).toBeGreaterThanOrEqual(bandFloor29(['#fffaf0'], '#7c2d12'));
    expect(floor).toBeGreaterThanOrEqual(bandFloor29(['#fffaf0'], '#b45309'));
    expect(blendFloor29('#ffffff', 'navy', '#b45309')).toBe(1);
  });
});

describe('the older styles, with the floor', () => {
  it('ships older looks in every style that has a fill', () => {
    expect(SHIPPED.length).toBeGreaterThan(80);
    const styles = new Set(SHIPPED.map(({ look }) => look.style ?? 'box'));
    for (const style of ['box', 'band', 'pill', 'ribbon', 'outline', 'glass', 'split', 'stacked'])
      expect(styles, style).toContain(style);
  });

  it('every style at 100% draws every fill exactly as hexAlpha did: the band, the second colour, glass at 0.6', () => {
    for (const { id, look: shipped } of SHIPPED) {
      const at100 = { ...shipped, bandOpacity: 1 };
      const drawn = styleDrawing(at100, 50);
      const accent = shipped.accent ?? DEFAULT_ACCENT;
      if (drawn.style === 'glass')
        expect(String(drawn.shape['background']), id).toBe(
          `linear-gradient(180deg, rgba(255, 255, 255, 0.24), rgba(255, 255, 255, 0.06)), ${hexAlpha(shipped.band, 0.6)}`,
        );
      else if (drawn.style === 'split')
        expect(fills(drawn), id).toEqual([
          hexAlpha(shipped.band, 1),
          hexAlpha(accent, 1),
          hexAlpha(accent, 1),
        ]);
      else for (const fill of fills(drawn)) expect(fill, id).toBe(hexAlpha(shipped.band, 1));
    }
  });

  it('every style at 0% keeps each fill at its floor, where its words read over any picture', () => {
    for (const style of LOWER_THIRD_STYLES)
      for (const [text, band, accent] of [
        ['#ffffff', '#101828', '#1e3a8a'],
        ['#fff7ed', '#7c2d12', '#7c2d12'],
        ['#1f2937', '#fef3c7', '#ffffff'],
      ] as const) {
        const drawn = styleDrawing(look({ style, text, band, accent, bandOpacity: 0 }), 50);
        if (style === 'glass' || style === 'words') continue;
        for (const fill of fills(drawn)) {
          const { colour } = parts(fill);
          expect(parts(fill).alpha, `${style} ${fill}`).toBeGreaterThanOrEqual(bandFloor29([text], colour));
          expect(readsOverAll(text, fill), `${style} ${text} on ${fill}`).toBe(true);
        }
      }
  });

  it('glass, its light out of reach of 4.5:1 over a white picture, holds at 100% however low the slider', () => {
    const glass = (bandOpacity: number) =>
      String(styleDrawing(look({ style: 'glass', band: '#0f172a', bandOpacity }), 50).shape['background']);
    expect(glass(1)).toContain(hexAlpha('#0f172a', 0.6));
    for (const bandOpacity of [0, 0.35, 0.6, 0.85]) expect(glass(bandOpacity)).toBe(glass(1));
  });

  it('a shipped look under its floor is drawn at it: the Outline template, saved at 35%, at 54%', () => {
    const outline = SHIPPED.find(({ id }) => id === 'outline');
    expect(outline?.look.bandOpacity).toBe(0.35);
    expect(bandFloor29([outline?.look.text ?? ''], '#000000')).toBe(0.54);
    expect(styleDrawing(outline?.look ?? DEFAULT_LOWER_THIRD_LOOK, 50).shape['background']).toBe('#0000008a');
  });

  it('a shipped look above its floor is drawn exactly as before', () => {
    let kept = 0;
    for (const { id, look: shipped } of SHIPPED) {
      if (shipped.style === 'glass' || shipped.style === 'words') continue;
      const floors = [bandFloor29([shipped.text], shipped.band)];
      if (shipped.style === 'split')
        floors.push(bandFloor29([shipped.text], shipped.accent ?? DEFAULT_ACCENT));
      if (shipped.bandOpacity < Math.max(...floors) + 1 / 255) continue;
      kept += 1;
      const drawn = styleDrawing(shipped, 50);
      expect(fills(drawn)[0], id).toBe(hexAlpha(shipped.band, shipped.bandOpacity));
    }
    expect(kept).toBeGreaterThan(60);
  });

  it('the sweep, the band itself: as before at 100%, and at 0% each colour at the floor of the two', () => {
    const swept = (bandOpacity: number) =>
      String(
        motionPieces(
          'sweep',
          look({ text: '#fffaf0', band: '#7c2d12', accent: '#b45309', motion: 'sweep', bandOpacity }),
        )[0]?.['background'],
      );
    expect(swept(1)).toBe(
      'linear-gradient(90deg, #7c2d12ff 0%, #b45309ff 25%, #7c2d12ff 50%, #b45309ff 75%, #7c2d12ff 100%)',
    );
    const floor = blendFloor29('#fffaf0', '#7c2d12', '#b45309');
    const alphas = [...swept(0).matchAll(/#[\da-f]{6}([\da-f]{2})/gu)].map(
      ([, a]) => parseInt(a ?? '', 16) / 255,
    );
    expect(alphas).toHaveLength(5);
    for (const alpha of alphas) expect(alpha).toBeGreaterThanOrEqual(floor);
  });
});
