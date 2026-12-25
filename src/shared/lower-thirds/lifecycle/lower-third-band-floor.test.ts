import { describe, expect, it } from 'vitest';
import { contrastRatio, over, WORDS_CONTRAST_MIN } from '../../words/contrast';
import {
  bandFloor29,
  bandReadsOverAnything29,
  templateBandAlpha29,
  templateBandFill29,
} from './lower-third-band-floor';
import { TEMPLATE_DESIGNS_29 } from '../templates/lower-third-template-data';
import type { SceneRect29, SceneWords29 } from '../templates/lower-third-template-types';

/*
 * The Studio's "How solid the band is" on the 200 alpha.29 templates (SC-SCOPE row 3, the lead's ruling: wire it, with a
 * readability floor). The floor is shared/words/contrast.ts's rule for words, 4.5:1, over ANY background.
 */

const hex = (n: number) => n.toString(16).padStart(2, '0');
/** Backgrounds to try: a 6×6×6 grid of the colour cube, and every grey. */
const BACKGROUNDS = [
  ...[0, 51, 102, 153, 204, 255].flatMap((r) =>
    [0, 51, 102, 153, 204, 255].flatMap((g) =>
      [0, 51, 102, 153, 204, 255].map((b) => `#${hex(r)}${hex(g)}${hex(b)}`),
    ),
  ),
  ...Array.from({ length: 256 }, (_, v) => `#${hex(v)}${hex(v)}${hex(v)}`),
];
const worstOver = (words: string, ground: string, alpha: number) =>
  Math.min(...BACKGROUNDS.map((behind) => contrastRatio(words, over(ground, alpha, behind))));

/** Each design's reading grounds with the colours of the words on them, as the reading plane draws them. */
const GROUNDS = TEMPLATE_DESIGNS_29.flatMap((design) => {
  const words = design.scene.nodes.filter((node): node is SceneWords29 => node.kind === 'text');
  return design.scene.nodes
    .filter((node): node is SceneRect29 => node.kind === 'rect' && node.role === 'opaque-reading-ground')
    .map((ground) => ({
      id: `${design.id} ${ground.id}`,
      ground: ground.fill,
      words: words.filter((word) => word.ground === ground.id).map((word) => word.fill),
    }))
    .filter(({ words: on }) => on.length > 0);
});

describe('words read on a ground over anything', () => {
  it('light words on a dark ground: solid yes, not there at all no (a white slide behind)', () => {
    expect(bandReadsOverAnything29('#ffffff', '#000000', 1)).toBe(true);
    expect(bandReadsOverAnything29('#ffffff', '#000000', 0)).toBe(false);
    expect(bandReadsOverAnything29('#f5f8ff', '#101b2c', 1)).toBe(true);
    expect(bandReadsOverAnything29('#f5f8ff', '#101b2c', 0.2)).toBe(false);
  });

  it('dark words on a light ground: solid yes, not there at all no (a black slide behind)', () => {
    expect(bandReadsOverAnything29('#111111', '#ffffff', 1)).toBe(true);
    expect(bandReadsOverAnything29('#111111', '#ffffff', 0)).toBe(false);
  });

  it('a middle grey 4.5:1 from black and from white alike still fails with no ground: a grey slide matches it', () => {
    const grey = '#757575';
    expect(contrastRatio(grey, '#000000')).toBeGreaterThanOrEqual(WORDS_CONTRAST_MIN);
    expect(contrastRatio(grey, '#ffffff')).toBeGreaterThanOrEqual(WORDS_CONTRAST_MIN);
    expect(bandReadsOverAnything29(grey, '#000000', 0)).toBe(false);
  });

  it('never for a colour that is not "#rrggbb", or an alpha that is not a number', () => {
    expect(bandReadsOverAnything29('white', '#000000', 1)).toBe(false);
    expect(bandReadsOverAnything29('#ffffff', 'rgb(0,0,0)', 1)).toBe(false);
    expect(bandReadsOverAnything29('#ffffff', '#000000', Number.NaN)).toBe(false);
  });
});

describe('the floor', () => {
  it('is the least, in hundredths: at it the words read over anything, a hundredth under it they do not', () => {
    for (const [words, ground] of [
      ['#ffffff', '#000000'],
      ['#f5f8ff', '#101b2c'],
      ['#111111', '#ffffff'],
      ['#ffe8a3', '#5c1220'],
    ] as const) {
      const floor = bandFloor29([words], ground);
      expect(floor, `${words} on ${ground}`).toBeGreaterThan(0);
      expect(floor, `${words} on ${ground}`).toBeLessThan(1);
      expect(Math.round(floor * 100) / 100).toBe(floor);
      expect(bandReadsOverAnything29(words, ground, floor)).toBe(true);
      expect(bandReadsOverAnything29(words, ground, floor - 0.01)).toBe(false);
    }
  });

  it('holds over every background tried: black, white, every grey and a grid of colours', () => {
    for (const [words, ground] of [
      ['#ffffff', '#000000'],
      ['#111111', '#ffffff'],
      ['#ffe8a3', '#5c1220'],
      ['#0b1020', '#d8e4ff'],
    ] as const) {
      const floor = bandFloor29([words], ground);
      for (const alpha of [floor, (floor + 1) / 2, 1])
        expect(
          worstOver(words, ground, alpha),
          `${words} on ${ground} at ${String(alpha)}`,
        ).toBeGreaterThanOrEqual(WORDS_CONTRAST_MIN);
    }
  });

  it('is the most any word on the ground needs', () => {
    const light = bandFloor29(['#ffffff'], '#202020'),
      dimmer = bandFloor29(['#c8c8c8'], '#202020');
    expect(dimmer).toBeGreaterThan(light);
    expect(bandFloor29(['#ffffff', '#c8c8c8'], '#202020')).toBe(dimmer);
  });

  it('is solid when even solid cannot hold the words (the colours chosen are what stand in the way), or for a colour that is not "#rrggbb"', () => {
    expect(contrastRatio('#777777', '#888888')).toBeLessThan(WORDS_CONTRAST_MIN);
    expect(bandFloor29(['#777777'], '#888888')).toBe(1);
    expect(bandFloor29(['white'], '#000000')).toBe(1);
  });

  it('is none for a ground with no words on it', () => {
    expect(bandFloor29([], '#000000')).toBe(0);
  });
});

describe('the mapping: the slider (look.bandOpacity) to how solid a ground is drawn', () => {
  const words = ['#f5f8ff'],
    ground = '#101b2c';
  const floor = bandFloor29(words, ground);

  it('draws what the slider says above the floor, and the floor under it', () => {
    expect(floor).toBeGreaterThan(0.5);
    expect(floor).toBeLessThan(0.95);
    expect(templateBandAlpha29(1, words, ground)).toBe(1);
    expect(templateBandAlpha29(0.95, words, ground)).toBe(0.95);
    expect(templateBandAlpha29(floor, words, ground)).toBe(floor);
    expect(templateBandAlpha29(0.5, words, ground)).toBe(floor);
    expect(templateBandAlpha29(0, words, ground)).toBe(floor);
  });

  it('keeps out of 0–1, and is solid for a value that is not a number', () => {
    expect(templateBandAlpha29(1.5, words, ground)).toBe(1);
    expect(templateBandAlpha29(-1, words, ground)).toBe(floor);
    expect(templateBandAlpha29(Number.NaN, words, ground)).toBe(1);
  });

  it('paints a solid ground as its own colour, and a lighter one with its alpha rounded up to the next 255th', () => {
    expect(templateBandFill29('#101b2c', 1)).toBe('#101b2c');
    // 0.62 × 255 = 158.1: rounded up to 159 (0x9f), never down to a shade under the floor.
    expect(templateBandFill29('#101b2c', 0.62)).toBe('#101b2c9f');
    expect(templateBandFill29('#101b2c', 0.6)).toBe('#101b2c99');
    expect(templateBandFill29('#101b2c', 0)).toBe('#101b2c00');
  });
});

describe('the 200 templates', () => {
  it('every one draws solid as designed until the slider moves (its own look is 1)', () => {
    expect(TEMPLATE_DESIGNS_29).toHaveLength(200);
    for (const design of TEMPLATE_DESIGNS_29)
      expect(design.template.input.look.bandOpacity, design.id).toBe(1);
  });

  it('every reading ground has room to be lighter, and at its floor its words read over every background tried', () => {
    expect(GROUNDS.length).toBeGreaterThanOrEqual(400);
    for (const { id, ground, words } of GROUNDS) {
      const floor = bandFloor29(words, ground);
      expect(floor, id).toBeLessThan(1);
      for (const ink of words)
        expect(worstOver(ink, ground, floor), id).toBeGreaterThanOrEqual(WORDS_CONTRAST_MIN);
    }
  });

  it('with the Studio’s own colours: light words on a dark band and dark words on a light band both keep a floor', () => {
    for (const [text, band] of [
      ['#ffffff', '#1e3a8a'],
      ['#1f2937', '#fef3c7'],
    ] as const) {
      const floor = templateBandAlpha29(0, [text], band);
      expect(floor).toBeGreaterThan(0);
      expect(floor).toBeLessThan(1);
      expect(worstOver(text, band, floor)).toBeGreaterThanOrEqual(WORDS_CONTRAST_MIN);
    }
  });
});
