import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { placeContent, type Size } from '../../../../shared/screens/scaling';
import type { ScalingMode } from '../../../../shared/screens/screens';
import { Placed } from './Placed';
import { onWholePixels } from './whole-pixels';

/*
 * alpha.27 (ui-output12): a screen's picture fitted to its window sits on whole pixels, so a wallpaper, a Black-out's
 * picture or a white slide shows no half-drawn line or 1–2 px black gap at the window's edges. Before, a 1920 x 1080
 * picture on a 1366 x 768 screen was 1365.33 px wide starting 0.333 px in; on 1360 x 768 it started 1.5 px down.
 */

const HD = { width: 1920, height: 1080 };

/** Where a fitted picture's edges land in the window, in window pixels. */
function edges(content: Size, box: Size, mode: ScalingMode = 'fit') {
  const p = onWholePixels(placeContent(content, box, mode), content, box, mode);
  return {
    left: p.x,
    top: p.y,
    right: p.x + content.width * p.scaleX,
    bottom: p.y + content.height * p.scaleY,
  };
}

const whole = (n: number) => Math.abs(n - Math.round(n)) < 1e-6;

describe('a screen’s picture fitted on whole pixels', () => {
  it.each([
    { width: 1366, height: 768 },
    { width: 1360, height: 768 },
    { width: 1600, height: 900 },
    { width: 1280, height: 720 },
    { width: 3840, height: 2160 },
  ])('fills a $width x $height window within 1% of 16:9 to its edges', (box) => {
    const e = edges(HD, box);
    expect(e.left).toBe(0);
    expect(e.top).toBe(0);
    expect(e.right).toBeCloseTo(box.width, 6);
    expect(e.bottom).toBeCloseTo(box.height, 6);
  });

  it.each([
    { box: { width: 1680, height: 1050 }, bars: 'top and bottom' },
    { box: { width: 1280, height: 800 }, bars: 'top and bottom' },
    { box: { width: 1024, height: 768 }, bars: 'top and bottom' },
    { box: { width: 1920, height: 1200 }, bars: 'top and bottom' },
    { box: { width: 1440, height: 1080 }, bars: 'top and bottom' },
    { box: { width: 2560, height: 1080 }, bars: 'left and right' },
  ])('letterboxes a $box.width x $box.height window on whole pixels ($bars)', ({ box }) => {
    const e = edges(HD, box);
    for (const edge of Object.values(e)) expect(whole(edge), JSON.stringify(e)).toBe(true);
    // Still the whole picture, centred to a pixel, its shape kept to well under a pixel.
    expect(e.left).toBeGreaterThanOrEqual(0);
    expect(e.top).toBeGreaterThanOrEqual(0);
    expect(Math.abs(e.left - (box.width - e.right))).toBeLessThanOrEqual(1);
    expect(Math.abs(e.top - (box.height - e.bottom))).toBeLessThanOrEqual(1);
    const p = placeContent(HD, box, 'fit');
    expect(Math.abs(e.right - e.left - HD.width * p.scaleX)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(e.bottom - e.top - HD.height * p.scaleY)).toBeLessThanOrEqual(0.5);
  });

  it('leaves a placement already on whole pixels, Fill and Stretch as they were', () => {
    for (const box of [HD, { width: 960, height: 540 }]) {
      const p = placeContent(HD, box, 'fit');
      expect(onWholePixels(p, HD, box, 'fit')).toEqual(p);
    }
    for (const mode of ['fill', 'stretch'] as const) {
      const box = { width: 1366, height: 768 };
      const p = placeContent(HD, box, mode);
      expect(onWholePixels(p, HD, box, mode)).toBe(p);
    }
  });

  it('is drawn so by a Placed asked for it, and only then', () => {
    const box = { width: 1366, height: 768 };
    const drawn = (wholePixels: boolean) =>
      renderToStaticMarkup(
        createElement(Placed, { content: HD, box, mode: 'fit', wholePixels, children: 'x' }),
      );
    expect(drawn(true)).toContain(`translate(0px, 0px) scale(${String(1366 / 1920)}, ${String(768 / 1080)})`);
    const before = /translate\(([\d.]+)px/.exec(drawn(false));
    expect(whole(Number(before?.[1])), 'as fitted before: 0.333 px in').toBe(false);
  });
});
