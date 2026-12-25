import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { type EngineState, initialEngineState, type MessageItem } from '../../../../shared/engine/state';
import { DEFAULT_LIVE_GROUP_LOOK, type LiveGroupLook } from '../../../../shared/controls/looks';
import { DEFAULT_MESSAGE_LOOK, type MessageLook } from '../../../../shared/messages-and-timers/message-look';
import { MESSAGE_BAND } from '../../../../shared/screens/safe-areas';
import { Scene } from '../Scene';

/*
 * alpha.27 (ui-output12, review12 O1): the screen hands the messages with a look of their own the standard messages'
 * band to keep clear of: above it along the bottom, and below it along the top, where it runs over a lower third.
 * Before, a box in a top row was drawn over the band at the top. Rendered without a page, where the band is not
 * measured: one line's height stands for it (on a screen, as tall as it is drawn; tests/e2e/screens/output-places.spec.ts
 * measures a band of two lines).
 */

const CANVAS = { width: 1920, height: 1080 };
const EDGE = CANVAS.height * 0.05;
const BAND = Math.round(CANVAS.height * MESSAGE_BAND);
const LOWER_THIRD: LiveGroupLook = { ...DEFAULT_LIVE_GROUP_LOOK, slides: 'lowerThird' };

const box = (place: MessageLook['place']): MessageItem => ({
  id: 'box',
  text: 'Placeholder box',
  look: { ...DEFAULT_MESSAGE_LOOK, place, behind: 'box' },
});

function up(messages: MessageItem[]): EngineState {
  const state = initialEngineState();
  return { ...state, layers: { ...state.layers, messages } };
}

/** The style of a message group, as drawn on a screen with this look. */
function groupStyle(state: EngineState, key: string, look: LiveGroupLook = DEFAULT_LIVE_GROUP_LOOK): string {
  const html = renderToStaticMarkup(createElement(Scene, { state, canvas: CANVAS, scaling: 'fit', look }));
  const from = html.indexOf(`data-message-group="${key}"`);
  expect(from, `the group ${key} drawn`).toBeGreaterThanOrEqual(0);
  return html.slice(from, html.indexOf('>', from));
}

const STANDARD: MessageItem = { id: 'standard', text: 'Placeholder standard message' };

describe('messages with a look of their own, and the standard messages’ band', () => {
  it('puts a box along the bottom above the band, at its own place with no standard message', () => {
    const bottomRight = box({ row: 'bottom', column: 'right' });
    expect(groupStyle(up([STANDARD, bottomRight]), 'bottom-right-box')).toContain(
      `bottom:${String(EDGE + BAND)}px`,
    );
    expect(groupStyle(up([bottomRight]), 'bottom-right-box')).toContain(`bottom:${String(EDGE)}px`);
  });

  it('puts a box along the top below the band where the band runs along the top (over a lower third)', () => {
    const topLeft = box({ row: 'top', column: 'left' });
    expect(groupStyle(up([STANDARD, topLeft]), 'top-left-box', LOWER_THIRD)).toContain(
      `top:${String(EDGE + BAND)}px`,
    );
    expect(groupStyle(up([topLeft]), 'top-left-box', LOWER_THIRD)).toContain(`top:${String(EDGE)}px`);
    // And a box along the bottom keeps its own place there: the band is not along the bottom.
    expect(
      groupStyle(up([STANDARD, box({ row: 'bottom', column: 'right' })]), 'bottom-right-box', LOWER_THIRD),
    ).toContain(`bottom:${String(EDGE)}px`);
  });

  it('keeps a box along the top at its place while the band is along the bottom', () => {
    expect(groupStyle(up([STANDARD, box({ row: 'top', column: 'left' })]), 'top-left-box')).toContain(
      `top:${String(EDGE)}px`,
    );
  });
});
