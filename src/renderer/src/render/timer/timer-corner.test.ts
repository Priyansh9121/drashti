import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { type EngineState, initialEngineState } from '../../../../shared/engine/state';
import { DEFAULT_LIVE_GROUP_LOOK, type LiveGroupLook } from '../../../../shared/controls/looks';
import { MESSAGE_BAND } from '../../../../shared/screens/safe-areas';
import {
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
} from '../../../../shared/messages-and-timers/timer-look';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { Scene } from '../Scene';
import { timerCorner } from './AudienceTimer';

/*
 * alpha.27 (ui-output12): a timer for the audience in a corner keeps clear of the standard messages' band along that
 * edge, as the messages with a look of their own do: before, the band (115 px on a 1080-line screen, more with two
 * lines) was drawn over the lower half of a timer in a bottom corner, 54 px up. Rendered without a page, where the band
 * is not measured: one line's height stands for it (on a screen, as tall as it is drawn).
 */

const CANVAS = { width: 1920, height: 1080 };
const BAND = Math.round(CANVAS.height * MESSAGE_BAND);

function withTimer(place: AudienceTimerLook['place'], message: boolean): EngineState {
  const state = initialEngineState();
  const timer = {
    id: 't1',
    name: 'Placeholder timer',
    kind: 'countdown',
    durationMs: 300_000,
    targetTime: null,
    allowsOverrun: false,
    look: { ...DEFAULT_TIMER_LOOK, place },
    startedAt: null,
    elapsedMs: 0,
  } as TimerState;
  return {
    ...state,
    timers: [timer],
    layers: {
      ...state.layers,
      timer: { timerId: 't1', shownAt: 1 },
      messages: message ? [{ id: 'm1', text: 'Placeholder message' }] : [],
    },
  };
}

const drawn = (state: EngineState, look: LiveGroupLook = DEFAULT_LIVE_GROUP_LOOK) =>
  renderToStaticMarkup(createElement(Scene, { state, canvas: CANVAS, scaling: 'fit', look }));

/** The style of the timer's corner block (the first positioned block inside its layer). */
function cornerOf(html: string): string {
  const from = html.indexOf('data-layer="timer"');
  expect(from, 'the timer drawn').toBeGreaterThanOrEqual(0);
  const inner = html.indexOf('<div style="', html.indexOf('>', from));
  return html.slice(inner, html.indexOf('>', inner));
}

describe('a timer for the audience in a corner, and the standard messages’ band', () => {
  it('sits above the band along the bottom, 5% up from it', () => {
    for (const place of ['bottom-left', 'bottom-right'] as const) {
      expect(cornerOf(drawn(withTimer(place, true))), place).toContain(`bottom:calc(5% + ${String(BAND)}px)`);
      expect(cornerOf(drawn(withTimer(place, false))), place).toContain('bottom:5%');
    }
  });

  it('keeps its place in a top corner, and goes below the band where it runs along the top (over a lower third)', () => {
    expect(cornerOf(drawn(withTimer('top-right', true)))).toContain('top:5%');
    const lowerThird: LiveGroupLook = { ...DEFAULT_LIVE_GROUP_LOOK, slides: 'lowerThird' };
    expect(cornerOf(drawn(withTimer('top-right', true), lowerThird))).toContain(
      `top:calc(5% + ${String(BAND)}px)`,
    );
    expect(cornerOf(drawn(withTimer('bottom-left', true), lowerThird))).toContain('bottom:5%');
  });

  it('puts a corner past what is kept clear along its own edge only', () => {
    expect(timerCorner('bottom-right', 182, 0)).toEqual({ bottom: 'calc(5% + 182px)', right: '5%' });
    expect(timerCorner('top-left', 182, 0)).toEqual({ top: '5%', left: '5%' });
    expect(timerCorner('top-left', 0, 116)).toEqual({ top: 'calc(5% + 116px)', left: '5%' });
  });
});
