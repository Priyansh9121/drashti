import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LiveState, RecordingState, StreamStatus } from '../../../shared/stream/stream';
import { OnAirBadges } from './OnAirBadges';
import type * as StreamStoreModule from './stream-store';
import { OnAirControls, RecordingControls } from './StreamControls';

/*
 * Rendered to static markup in Node, a Zustand store gives its first state (status null). The stream store is read
 * here from a plain state the test sets, the same first state otherwise; the rest of the module is the real one.
 */
const store = vi.hoisted(() => {
  const state: {
    status: StreamStatus | null;
    profiles: null;
    panelOpen: boolean;
    settingsOpen: boolean;
    error: null;
  } = { status: null, profiles: null, panelOpen: false, settingsOpen: false, error: null };
  return { state };
});
vi.mock('./stream-store', async (importOriginal) => ({
  ...(await importOriginal<typeof StreamStoreModule>()),
  useStream: (select: (state: typeof store.state) => unknown) => select(store.state),
}));

/*
 * endtail27 (the lead's ruling of 3 Dec 2026, 23:19): while End lets the places take what was encoded before it
 * ('ending'), End the stream… is shown but cannot be pressed again. On air it can be, as before. review11 (9 Dec):
 * meanwhile the state says plainly what is happening, never "Not on air" beside a disabled End.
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
  it('R7: is shown but disabled while ending, and the state says the places are finishing (review11)', () => {
    const markup = render('ending');
    const end = opening(markup, 'end-stream');
    expect(end).toMatch(/\sdisabled=""/u);
    expect(markup).toContain('End the stream…');
    expect(opening(markup, 'stream-live-state')).toBeTruthy();
    // The owner's ruling of 10 Dec 2026: up to 30 s, in plain words, with a way to stop waiting.
    expect(markup).toContain('Finishing the recording…');
    expect(opening(markup, 'stop-waiting')).not.toMatch(/\sdisabled=""/u);
    expect(markup).toContain('>Stop waiting<');
    expect(markup).toContain(
      'The stream’s last seconds are still going out, for up to 30 seconds. Stop waiting ends it now, without them.',
    );
    expect(markup).not.toContain('Not on air');
    expect(markup, 'no Go live while ending').not.toContain('data-testid="go-live"');
  });

  it('offers Stop waiting only while the stream ends', () => {
    for (const state of ['off', 'starting', 'live', 'reconnecting'] as const) {
      const markup = render(state);
      expect(markup, state).not.toContain('data-testid="stop-waiting"');
      expect(markup, state).not.toContain('Finishing the recording…');
    }
  });

  it('says Not on air when off, beside Go live…', () => {
    const markup = render('off');
    expect(markup).toContain('Not on air');
    expect(markup).toContain('data-testid="go-live"');
  });

  it('can be pressed on air, as before', () => {
    const end = opening(render('live'), 'end-stream');
    expect(end).not.toMatch(/\sdisabled=""/u);
  });
});

describe('a recording asked for that has not begun', () => {
  const recording = (state: RecordingState) => {
    const at = status('off');
    at.recording = { ...at.recording, state, kind: 'video', since: null, freeBytes: null };
    store.state.status = at;
    const markup = renderToStaticMarkup(createElement(RecordingControls, { status: at }));
    const rec = renderToStaticMarkup(createElement(OnAirBadges)).includes('data-testid="rec"');
    store.state.status = null;
    return { markup, rec };
  };
  const READY = 'Getting the recording ready…';
  const COST = 'Video records the stream’s layout';

  it('says so where its words stand, until REC shows', () => {
    const [off, starting, on] = (['off', 'starting', 'recording'] as const).map(recording);
    expect(off?.markup).toContain(COST);
    expect(off?.markup).not.toContain(READY);
    expect(starting?.rec).toBe(false);
    expect(starting?.markup).toContain(READY);
    expect(starting?.markup).not.toContain(COST);
    // In the one line that is read out as it changes.
    expect(opening(off?.markup ?? '', 'recording-words')).toBe(
      opening(starting?.markup ?? '', 'recording-words'),
    );
    expect(opening(starting?.markup ?? '', 'recording-words')).toContain('aria-live="polite"');
    expect(on?.rec).toBe(true);
    expect(on?.markup).not.toContain(READY);
  });
});

describe('ON AIR while the stream ends (review11)', () => {
  const badges = (state: LiveState) => {
    store.state.status = status(state);
    return renderToStaticMarkup(createElement(OnAirBadges));
  };

  it('stays until the places have their last seconds, and says it is ending', () => {
    const markup = badges('ending');
    expect(opening(markup, 'on-air')).toBeTruthy();
    expect(markup).toContain('On air · ending');
  });

  it('is On air when live, and gone when off, as before', () => {
    expect(badges('live')).toContain('>On air<');
    expect(badges('off')).not.toContain('data-testid="on-air"');
    store.state.status = null;
  });
});
