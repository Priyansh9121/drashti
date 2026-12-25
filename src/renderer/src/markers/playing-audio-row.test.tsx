import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AudioLayer, initialEngineState } from '../../../shared/engine/state';
import { useEngine } from '../engine/engine-store';
import type * as EngineStore from '../engine/engine-store';
import { useMode } from '../operator/top-bar/mode-store';
import type * as ModeStore from '../operator/top-bar/mode-store';
import { usePractice } from '../practice/practice-store';
import type * as PracticeStore from '../practice/practice-store';
import { holdClock } from '../render/timer/clock';
import * as Bars from './PlayingBars';

// SSR must read each real store's current fixture rather than its construction snapshot.
vi.mock('../engine/engine-store', async (original) => {
  const actual = await original<typeof EngineStore>();
  return {
    ...actual,
    useEngine: Object.assign(
      (select: (state: ReturnType<typeof actual.useEngine.getState>) => unknown) =>
        select(actual.useEngine.getState()),
      actual.useEngine,
    ),
  };
});
vi.mock('../operator/top-bar/mode-store', async (original) => {
  const actual = await original<typeof ModeStore>();
  return {
    ...actual,
    useMode: Object.assign(
      (select: (state: ReturnType<typeof actual.useMode.getState>) => unknown) =>
        select(actual.useMode.getState()),
      actual.useMode,
    ),
  };
});
vi.mock('../practice/practice-store', async (original) => {
  const actual = await original<typeof PracticeStore>();
  return {
    ...actual,
    usePractice: Object.assign(
      (select: (state: ReturnType<typeof actual.usePractice.getState>) => unknown) =>
        select(actual.usePractice.getState()),
      actual.usePractice,
    ),
  };
});

const previous = { engine: useEngine.getState(), mode: useMode.getState(), practice: usePractice.getState() };

function soundState() {
  const state = initialEngineState();
  const audio: AudioLayer = {
    id: 'sound',
    title: 'A sound',
    mediaId: 'tone',
    volume: 1,
    loop: true,
    startedAt: 0,
    durationMs: 90_000,
    ab: { loop: false },
    marks: [{ id: 'mark', name: 'Verse', atMs: 15_000 }],
    clip: { startMs: 5_000, endMs: 80_000 },
  };
  return { ...state, layers: { ...state.layers, audio } };
}

function audioRow() {
  expect(Bars.PlayingAudioRow, 'the canonical native audio-row export').toBeTypeOf('function');
  return renderToStaticMarkup(createElement(Bars.PlayingAudioRow));
}

function legacyFixedRows() {
  return renderToStaticMarkup(
    createElement<NonNullable<Parameters<typeof Bars.PlayingBars>[0]>>(Bars.PlayingBars, { under: null }),
  );
}

beforeEach(() => {
  holdClock(20_000);
  useMode.setState({ mode: 'pro' });
  usePractice.setState({ on: false });
  useEngine.setState({ state: soundState() });
});
afterEach(() => {
  holdClock(null);
  useEngine.setState(previous.engine);
  useMode.setState(previous.mode);
  usePractice.setState(previous.practice);
});

describe('the canonical audio row supplied to the Sound desk', () => {
  it('renders the exact original fixed row, including More before seek, A-B, clip and markers', () => {
    const html = audioRow();
    expect(legacyFixedRows()).toContain(html);
    expect(html.match(/data-testid="time-bar-row"/gu)).toHaveLength(1);
    expect(html).toContain('aria-label="Time of the sound playing"');
    expect(html).toContain('data-testid="time-bar-ab"');
    expect(html.indexOf('data-testid="time-bar-more"')).toBeLessThan(html.indexOf('data-testid="time-bar"'));
    expect(html).toContain('data-marker="mark"');
    expect(html).toContain('aria-valuemin="5"');
    expect(html).toContain('aria-valuemax="80"');
  });

  it('uses the original Music row for a playlist track and preserves paused Play', () => {
    const state = soundState();
    state.layers.audio = {
      ...state.layers.audio,
      pausedAtMs: 30_000,
      music: {
        playlistId: 'music',
        name: 'Morning music',
        tracks: [{ mediaId: 'tone', title: 'A track' }],
        index: 0,
        loop: true,
        shuffle: false,
      },
    };
    useEngine.setState({ state });
    const html = audioRow();
    expect(legacyFixedRows()).toContain(html);
    expect(html).toContain('aria-label="Time of the music playing"');
    expect(html).toContain('data-testid="time-bar-play"');
    expect(html).not.toContain('data-testid="time-bar-pause"');
  });

  it('does not take another layer’s transport when no audio is playing', () => {
    const state = initialEngineState();
    state.layers.background = {
      kind: 'media',
      media: 'video',
      mediaId: 'video',
      fit: 'fill',
      loop: true,
      startedAt: 0,
      durationMs: 60_000,
    };
    useEngine.setState({ state });
    expect(audioRow()).toBe('');
    expect(legacyFixedRows()).toContain('data-playing="background"');
  });

  it('retains the practice guard even while the real show has audio', () => {
    usePractice.setState({ on: true });
    expect(audioRow()).toBe('');
  });

  it('keeps Simple’s native Play and seek without introducing the Pro More menu', () => {
    useMode.setState({ mode: 'simple' });
    const html = audioRow();
    expect(legacyFixedRows()).toContain(html);
    expect(html).toContain('data-testid="time-bar-pause"');
    expect(html).toContain('data-testid="time-bar"');
    expect(html).not.toContain('data-testid="time-bar-more"');
  });
});
