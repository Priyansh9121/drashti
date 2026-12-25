import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialEngineState, type AudioLayer } from '../../../shared/engine/state';
import { useEngine } from '../engine/engine-store';
import type * as EngineStore from '../engine/engine-store';
import { useMode } from '../operator/top-bar/mode-store';
import type * as ModeStore from '../operator/top-bar/mode-store';
import { usePractice } from '../practice/practice-store';
import type * as PracticeStore from '../practice/practice-store';
import { useSound } from '../screens/sound-store';
import type * as SoundStore from '../screens/sound-store';
import { holdClock } from '../render/timer/clock';
import { SoundDeskConnected } from './SoundDeskConnected';

// SSR reads the current real stores; components, selectors and original row/controls are not replaced.
vi.mock('../engine/engine-store', async (original) => {
  const actual = await original<typeof EngineStore>();
  return {
    ...actual,
    useEngine: Object.assign(
      (select: (s: ReturnType<typeof actual.useEngine.getState>) => unknown) =>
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
      (select: (s: ReturnType<typeof actual.useMode.getState>) => unknown) =>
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
      (select: (s: ReturnType<typeof actual.usePractice.getState>) => unknown) =>
        select(actual.usePractice.getState()),
      actual.usePractice,
    ),
  };
});
vi.mock('../screens/sound-store', async (original) => {
  const actual = await original<typeof SoundStore>();
  return {
    ...actual,
    useSound: Object.assign(
      (select: (s: ReturnType<typeof actual.useSound.getState>) => unknown) =>
        select(actual.useSound.getState()),
      actual.useSound,
    ),
  };
});

const previous = {
  engine: useEngine.getState(),
  mode: useMode.getState(),
  practice: usePractice.getState(),
  sound: useSound.getState(),
};
beforeEach(() => {
  holdClock(20_000);
  const state = initialEngineState();
  const audio: AudioLayer = {
    id: 'native-sound',
    title: 'Native sound',
    mediaId: 'native-media',
    volume: 1,
    loop: true,
    startedAt: 0,
    seek: { at: 20_000, toMs: 30_000, paused: true },
    durationMs: 90_000,
    clip: { startMs: 5_000, endMs: 80_000 },
    marks: [{ id: 'verse', name: 'Verse', atMs: 15_000 }],
    ab: { loop: false },
  };
  useEngine.setState({ state: { ...state, layers: { ...state.layers, audio } } });
  useMode.setState({ mode: 'pro' });
  usePractice.setState({ on: false });
  useSound.setState({ status: { chosen: null, devices: [], state: 'default', checked: true } });
});
afterEach(() => {
  holdClock(null);
  useEngine.setState(previous.engine, true);
  useMode.setState(previous.mode, true);
  usePractice.setState(previous.practice, true);
  useSound.setState(previous.sound, true);
});

const draw = (onOpenSound: (() => void) | null = () => undefined) =>
  renderToStaticMarkup(createElement(SoundDeskConnected, { onOpenSound }));

describe('the connected native Sound desk', () => {
  it('mounts the canonical audio row with original paused Play, seek bounds, marker, More and A-B', () => {
    const html = draw();
    expect(html.match(/data-testid="time-bar-row"/gu)).toHaveLength(1);
    expect(html).toContain('data-playing="audio"');
    expect(html).toContain('aria-label="Time of the sound playing"');
    expect(html).toContain('data-testid="time-bar-play"');
    expect(html).toContain('data-testid="time-bar-more"');
    expect(html).toContain('data-testid="time-bar-ab"');
    expect(html).toContain('data-marker="verse"');
    expect(html).toContain('aria-valuemin="5"');
    expect(html).toContain('aria-valuemax="80"');
    for (const id of [
      'sound-desk-stop',
      'sound-desk-play',
      'sound-desk-volume',
      'sound-desk-fade',
      'sound-desk-effects',
      'sound-desk-meter',
    ])
      expect(html).not.toContain(`data-testid="${id}"`);
  });
  it('keeps the single original Screens opener beside Audio, with both native levels and mutes', () => {
    const html = draw();
    const levels = html.indexOf('data-testid="sound-levels"'),
      audio = html.indexOf('data-testid="sound-level-audio"'),
      video = html.indexOf('data-testid="sound-level-video"'),
      output = html.indexOf('data-testid="sound-status"');
    expect(levels).toBeGreaterThan(-1);
    expect(audio).toBeGreaterThan(levels);
    expect(output).toBeGreaterThan(audio);
    expect(output).toBeLessThan(video);
    expect(html.match(/data-testid="sound-status"/gu)).toHaveLength(1);
    expect(html).toContain('Choose the sound output in Screens');
    for (const id of [
      'sound-level-audio-slider',
      'sound-level-video-slider',
      'sound-mute-audio',
      'sound-mute-video',
    ])
      expect(html.match(new RegExp(`data-testid="${id}"`, 'gu'))).toHaveLength(1);
  });
  it('keeps native levels/output while idle without an invented empty transport', () => {
    useEngine.setState({ state: initialEngineState() });
    const html = draw();
    expect(html).not.toContain('data-testid="time-bar-row"');
    expect(html).not.toContain('Nothing playing');
    expect(html).toContain('data-testid="sound-level-audio-slider"');
    expect(html).toContain('data-testid="sound-status"');
  });
  it('preserves the native practice and Simple More guards', () => {
    usePractice.setState({ on: true });
    expect(draw()).not.toContain('data-testid="time-bar-row"');
    usePractice.setState({ on: false });
    useMode.setState({ mode: 'simple' });
    const html = draw(null);
    expect(html).toContain('data-testid="time-bar-row"');
    expect(html).toContain('data-testid="time-bar-play"');
    expect(html).not.toContain('data-testid="time-bar-more"');
    expect(html).toContain('disabled="" aria-label="Sound: System default"');
    expect(html).not.toContain('Choose the sound output in Screens');
  });
});
