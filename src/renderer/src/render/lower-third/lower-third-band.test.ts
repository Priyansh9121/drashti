import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { type EngineState, initialEngineState, type LowerThirdLayer } from '../../../../shared/engine/state';
import { DEFAULT_LIVE_GROUP_LOOK } from '../../../../shared/controls/looks';
import { DEFAULT_LOWER_THIRD_LOOK, NEW_LOWER_THIRD } from '../../../../shared/lower-thirds/lower-thirds';
import { MESSAGE_BAND } from '../../../../shared/screens/safe-areas';
import { Scene } from '../Scene';

/*
 * alpha.27 (ui-output12): a lower third (the Lower Thirds panel's) keeps clear of the standard messages' band along the
 * bottom: it sits at its own height, or just above the band when the band reaches higher. Before, at its standard 8%
 * (86 px up on a 1080-line screen) its lower part was under the band (115 px, more with two lines). Rendered without
 * a page, where one line's height stands for the band (on a screen, as tall as it is drawn).
 */

const CANVAS = { width: 1920, height: 1080 };
const BAND = Math.round(CANVAS.height * MESSAGE_BAND);
const GAP = Math.round(CANVAS.height * 0.02);

function up(bottom: number, message: boolean): EngineState {
  const state = initialEngineState();
  const lowerThird: LowerThirdLayer = {
    ...NEW_LOWER_THIRD,
    id: 'lt1',
    lines: ['Placeholder name', 'Placeholder title', ''],
    look: { ...DEFAULT_LOWER_THIRD_LOOK, bottom },
    shownAt: 1,
  };
  return {
    ...state,
    layers: {
      ...state.layers,
      lowerThird,
      messages: message ? [{ id: 'm1', text: 'Placeholder message' }] : [],
    },
  };
}

/** The lower third's distance from the bottom, as drawn. */
function bottomOf(state: EngineState): number {
  const html = renderToStaticMarkup(
    createElement(Scene, { state, canvas: CANVAS, scaling: 'fit', look: DEFAULT_LIVE_GROUP_LOOK }),
  );
  const from = html.indexOf('data-testid="lower-third-layer"');
  expect(from, 'the lower third drawn').toBeGreaterThanOrEqual(0);
  const tag = html.slice(from, html.indexOf('>', from));
  return Number(/bottom:([\d.]+)px/.exec(tag)?.[1]);
}

describe('a lower third and the standard messages’ band along the bottom', () => {
  it('sits just above the band when its own height is under it', () => {
    expect(bottomOf(up(8, true))).toBe(BAND + GAP);
  });

  it('keeps its own height when that is clear of the band, and with no message up', () => {
    expect(bottomOf(up(8, false))).toBeCloseTo(86.4, 5);
    expect(bottomOf(up(20, true))).toBe(216);
  });
});
