import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { initialEngineState } from '../../../../shared/engine/state';
import { DEFAULT_LIVE_GROUP_LOOK } from '../../../../shared/controls/looks';
import type { Size } from '../../../../shared/screens/scaling';
import { StageScreen, standardDesign } from './StageScreen';

/*
 * alpha.27 (ui-output12): the Standard stage screen is drawn for a 1080-line screen of its canvas's shape and scaled
 * to the canvas, as a layout is. Its sizes are set for 1080 lines (the clock 120 px in the right two fifths): drawn
 * straight onto a 1280 x 720 canvas the clock ("10:45 PM", about 500 px) ran past a 454 px column and was cut at the
 * screen's edge, more so at 1024 x 768 (352 px), and on a 3840 x 2160 canvas everything was half its size. Rendered
 * without a page: what the Standard stage screen is placed in.
 */

/** The box the Standard stage screen is drawn in: its style, or null when drawn straight on the canvas. */
function placedIn(canvas: Size): string | null {
  const html = renderToStaticMarkup(
    createElement(StageScreen, { state: initialEngineState(), look: DEFAULT_LIVE_GROUP_LOOK, canvas }),
  );
  const view = html.indexOf('data-testid="stage-view"');
  expect(view, 'the Standard stage screen drawn').toBeGreaterThanOrEqual(0);
  const before = html.slice(0, view);
  const open = before.lastIndexOf('<div');
  // Drawn first, straight on the canvas: nothing it is placed in.
  if (open <= 0) return null;
  const parent = before.lastIndexOf('<div', open - 1);
  return before.slice(parent, before.indexOf('>', parent));
}

describe('the Standard stage screen on any canvas', () => {
  it('is drawn for 1080 lines of the canvas’s shape', () => {
    expect(standardDesign({ width: 1280, height: 720 })).toEqual({ width: 1920, height: 1080 });
    expect(standardDesign({ width: 3840, height: 2160 })).toEqual({ width: 1920, height: 1080 });
    expect(standardDesign({ width: 1024, height: 768 })).toEqual({ width: 1440, height: 1080 });
    expect(standardDesign({ width: 1920, height: 1080 })).toEqual({ width: 1920, height: 1080 });
  });

  it.each([
    { canvas: { width: 1280, height: 720 }, width: 1920, scale: 1280 / 1920 },
    { canvas: { width: 1024, height: 768 }, width: 1440, scale: 1024 / 1440 },
    { canvas: { width: 3840, height: 2160 }, width: 1920, scale: 2 },
  ])('is scaled to a $canvas.width x $canvas.height canvas', ({ canvas, width, scale }) => {
    const box = placedIn(canvas);
    expect(box).toContain(`width:${String(width)}px;height:1080px`);
    expect(box).toContain(`scale(${String(scale)}, `);
  });

  it('is drawn straight on a 1080-line canvas, as it always was', () => {
    expect(placedIn({ width: 1920, height: 1080 })).toBeNull();
  });
});
