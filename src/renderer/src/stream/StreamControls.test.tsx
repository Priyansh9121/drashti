import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { LiveState, StreamStatus } from '../../../shared/stream';
import { OnAirControls } from './StreamControls';

/*
 * endtail27 (the lead's ruling of 3 Dec 2026, 23:19): while End lets the places take what was encoded before it
 * ('ending'), End the stream… is shown but cannot be pressed again; no new words. On air it can be, as before.
 */

const status = (state: LiveState): StreamStatus =>
  ({
    live: {
      state,
      since: null,
      health: state === 'live' ? 'good' : 'off',
      bitrateKbps: null,
      fps: null,
      droppedFrames: 0,
      reconnects: 0,
      retryAt: null,
      message: null,
      destinations: [],
    },
    recording: { state: 'off' },
    resume: null,
    ffmpeg: { available: true, version: null },
    encoder: null,
  }) as unknown as StreamStatus;

/** The rendered opening tag of the control with this test id. */
const opening = (markup: string, testId: string): string => {
  const tag = new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`).exec(markup)?.[0];
  if (!tag) throw new Error(`Rendered control missing: ${testId}`);
  return tag;
};

const render = (state: LiveState) =>
  renderToStaticMarkup(createElement(OnAirControls, { status: status(state) }));

describe('End the stream… while the stream ends (endtail27)', () => {
  it('R7: is shown but disabled while ending, with today’s words', () => {
    const markup = render('ending');
    const end = opening(markup, 'end-stream');
    expect(end).toMatch(/\sdisabled=""/u);
    expect(markup).toContain('End the stream…');
    expect(opening(markup, 'stream-live-state')).toBeTruthy();
    expect(markup).toContain('Not on air');
  });

  it('can be pressed on air, as before', () => {
    const end = opening(render('live'), 'end-stream');
    expect(end).not.toMatch(/\sdisabled=""/u);
  });
});
