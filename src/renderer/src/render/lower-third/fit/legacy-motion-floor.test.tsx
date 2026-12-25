import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../../shared/engine/state';
import {
  hexAlpha,
  LOWER_THIRD_STYLES,
  motionPieces,
  motionWordsShare,
} from '../../../../../shared/lower-thirds/templates/lower-third-styles';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  type LowerThirdLook,
} from '../../../../../shared/lower-thirds/lower-thirds';
import { LowerThirdView } from '../LowerThirdView';

vi.mock('../max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

/*
 * The floor under the moving backgrounds where the older lower thirds are drawn (the lead's ruling, 16 Dec): light or
 * the second colour passing behind the words keeps over their box only the share of its strength that leaves them
 * reading (a mask over the pieces' own layer, whole outside the box), the colours changing gently come only as far as
 * the words read over, and a lower third with no moving background, or with one that needs no cap, is drawn exactly as
 * before. On the screens and in the operator's and Studio's previews alike (the phone's and remote's pages draw through
 * the same Scene and this same view: tests/rules/look/lists-and-live/lt-pages-one-view.test.ts). Placeholder words only.
 */

const layer = (look: Partial<LowerThirdLook>, animation = 'slide-left-steady'): LowerThirdLayer => ({
  id: 'motion-floor',
  lines: ['Placeholder name', 'Placeholder role'],
  look: { ...DEFAULT_LOWER_THIRD_LOOK, ...look },
  where: 'both',
  animation,
  shownAt: 0,
});
const draw = (shown: LowerThirdLayer, preview = false) =>
  renderToStaticMarkup(
    createElement(LowerThirdView, {
      layer: shown,
      off: null,
      canvas: { width: 1920, height: 1080 },
      place: 'hall',
      frozenAt: 5000,
      preview,
    }),
  );
/** The first line's size at 5% of a 1080 canvas, and its band's padding and a line block's (lower-third-styles.ts). */
const SIZE = 54;
const px = (n: number) => `${String(Math.round(n * 100) / 100)}px`;
/** Each masked layer of pieces: how much they keep, its CSS, and the pieces inside it. */
const caps = (html: string) =>
  [
    ...html.matchAll(
      /<div data-lt-words-cap="([\d.]+)" style="([^"]*)">((?:<div data-lt-piece[^>]*><\/div>)*)<\/div>/gu,
    ),
  ].map((m) => ({
    share: Number(m[1]),
    css: m[2] ?? '',
    pieces: (m[3] ?? '').match(/data-lt-piece=/gu)?.length ?? 0,
  }));
/** The mask a layer keeping `share` over a box `inset` (top, right, bottom, left) inside it is drawn with. */
const mask = (share: number, [top, right, bottom, left]: readonly number[]) => {
  const veil = `rgba(0, 0, 0, ${String(Math.round((1 - share) * 10000) / 10000)})`;
  return [
    `mask-image:linear-gradient(#000, #000), linear-gradient(${veil}, ${veil})`,
    `mask-size:100% 100%, max(0px, calc(100% - ${px((left ?? 0) + (right ?? 0))})) max(0px, calc(100% - ${px((top ?? 0) + (bottom ?? 0))}))`,
    `mask-position:0 0, ${px(left ?? 0)} ${px(top ?? 0)}`,
    'mask-repeat:no-repeat',
    'mask-composite:subtract, add',
  ];
};

describe('the moving backgrounds over an older lower third’s band', () => {
  it('with no moving background, every style draws its band exactly as before, at 100% and under it', () => {
    for (const style of LOWER_THIRD_STYLES)
      for (const bandOpacity of [1, 0.85, 0]) {
        const html = draw(layer({ style, bandOpacity }));
        expect(html, style).not.toContain('data-lt-words-cap');
        expect(html, style).not.toContain('mask-');
        expect(html, style).not.toContain('data-lt-piece');
      }
    expect(draw(layer({ style: 'box', bandOpacity: 1 }))).toContain(
      `<div aria-hidden="true" data-lt-shape="" style="position:absolute;inset:0;overflow:hidden;background:${hexAlpha('#101828', 1)};border-radius:${String(SIZE * 0.12)}px"></div>`,
    );
  });

  it('a background that needs no cap is drawn as before: its pieces right in the band’s shape, no mask', () => {
    const l = { motion: 'stripes' as const, accent: '#ff9900' };
    expect(motionWordsShare('stripes', layer(l).look)).toBe(1);
    const html = draw(layer(l));
    expect(caps(html)).toEqual([]);
    expect(html).toMatch(/data-lt-shape="" style="[^"]*"><div data-lt-piece="0" data-lt-panel="0"/u);
  });

  it.each([false, true])(
    'light passing behind the words keeps over their box only what leaves them reading, whole outside it (preview %s)',
    (preview) => {
      for (const motion of ['sparkles', 'shine', 'stars', 'mist'] as const) {
        const shown = layer({ motion });
        const share = motionWordsShare(motion, shown.look);
        expect(share, motion).toBeLessThan(1);
        const [cap, ...more] = caps(draw(shown, preview));
        expect(more, motion).toEqual([]);
        expect(cap?.share, motion).toBe(share);
        // Every piece inside the one masked layer: they are capped together, however they meet.
        expect(cap?.pieces, motion).toBe(motionPieces(motion, shown.look).length);
        // The box is the band inside its padding (0.3 and 0.6 of the first line's size).
        for (const part of mask(share, [SIZE * 0.3, SIZE * 0.6, SIZE * 0.3, SIZE * 0.6]))
          expect(cap?.css, motion).toContain(part);
      }
    },
  );

  it('the words’ box is inside an outline’s border, across an edge-to-edge band’s whole room, and in each line’s own block', () => {
    const outline = layer({ motion: 'sparkles', style: 'outline' });
    const border = Math.max(2, Math.round(SIZE * 0.07));
    for (const part of mask(motionWordsShare('sparkles', outline.look), [
      SIZE * 0.3 - border,
      SIZE * 0.6 - border,
      SIZE * 0.3 - border,
      SIZE * 0.6 - border,
    ]))
      expect(caps(draw(outline))[0]?.css).toContain(part);

    const band = layer({ motion: 'sparkles', style: 'band' });
    const side = 1920 * 0.05 + SIZE * 0.6;
    for (const part of mask(motionWordsShare('sparkles', band.look), [SIZE * 0.3, side, SIZE * 0.3, side]))
      expect(caps(draw(band))[0]?.css).toContain(part);

    for (const style of ['stacked', 'split'] as const) {
      // Two colours' second line on its own colour, dark enough under white words for the floor to hold.
      const lines = layer({ motion: 'sparkles', style, accent: '#1e3a8a' });
      const drawn = caps(draw(lines));
      expect(drawn, style).toHaveLength(2);
      for (const [i, cap] of drawn.entries()) {
        const share = motionWordsShare('sparkles', lines.look, i);
        expect(cap.share, `${style} line ${String(i)}`).toBe(share);
        for (const part of mask(share, [SIZE * 0.16, SIZE * 0.6, SIZE * 0.16, SIZE * 0.6]))
          expect(cap.css, `${style} line ${String(i)}`).toContain(part);
      }
    }
  });

  it('a design’s panel and lines take the same cap', () => {
    for (const style of ['box', 'stacked'] as const) {
      const shown = layer({ motion: 'stars', style }, 'design-draw-rise');
      const html = draw(shown);
      expect(html).toContain('data-lt-design-');
      const drawn = caps(html);
      expect(drawn.length, style).toBe(style === 'box' ? 1 : 2);
      for (const cap of drawn) expect(cap.share).toBe(motionWordsShare('stars', shown.look));
    }
  });

  it('nothing is capped over words alone, over glass held at its 100% look, or where the slider leaves room enough', () => {
    for (const style of ['words', 'glass'] as const)
      expect(caps(draw(layer({ motion: 'sparkles', style }))), style).toEqual([]);
    // Light pieces faint enough for the band at 100% to hold the words under them.
    expect(motionWordsShare('mist', layer({ motion: 'mist', bandOpacity: 1 }).look)).toBe(1);
    expect(caps(draw(layer({ motion: 'mist', bandOpacity: 1 })))).toEqual([]);
  });

  it.each([false, true])(
    'the colours changing gently come only as far as the words read over the mix, as before where they always did (preview %s)',
    (preview) => {
      const before = (l: LowerThirdLook) =>
        `linear-gradient(90deg, ${hexAlpha(l.accent ?? '', l.bandOpacity)} 0%, ${hexAlpha(l.accent ?? '', l.bandOpacity * 0.3)} 100%)`;
      const kept = layer({ motion: 'tint', accent: '#ff9900', bandOpacity: 1 });
      expect(draw(kept, preview)).toContain(`background:${before(kept.look)}`);
      const pale = layer({ motion: 'tint', band: '#1e3a8a', accent: '#fde047', bandOpacity: 1 });
      const html = draw(pale, preview);
      expect(html).not.toContain(before(pale.look));
      expect(html).toContain(`background:${String(motionPieces('tint', pale.look)[0]?.['background'])}`);
      // Its gradient is the piece itself: never masked as well.
      expect(caps(html)).toEqual([]);
    },
  );
});
