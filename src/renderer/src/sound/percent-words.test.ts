import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SoundLevels as Levels } from '../../../shared/video-and-sound/sound';
import { useEngine } from '../engine/engine-store';
import type * as EngineStore from '../engine/engine-store';
import { SoundStatus } from './SoundLevels';
import { useSound } from '../screens/sound-store';
import type * as SoundStore from '../screens/sound-store';
import { MutedStatus, SoundLevels } from './SoundLevels';

// Read the stores' current state in server rendering, where Zustand normally uses its initial snapshot.
vi.mock('../engine/engine-store', async (importOriginal) => {
  const actual = await importOriginal<typeof EngineStore>();
  return {
    ...actual,
    useEngine: Object.assign(
      (selector: (state: ReturnType<typeof actual.useEngine.getState>) => unknown) =>
        selector(actual.useEngine.getState()),
      actual.useEngine,
    ),
  };
});
vi.mock('../screens/sound-store', async (importOriginal) => {
  const actual = await importOriginal<typeof SoundStore>();
  return {
    ...actual,
    useSound: Object.assign(
      (selector: (state: ReturnType<typeof actual.useSound.getState>) => unknown) =>
        selector(actual.useSound.getState()),
      actual.useSound,
    ),
  };
});

/*
 * One way to write a percentage in the operator window (alpha.27, the owner's screenshot: "100 %" on LIVE's Audio and
 * Video lines, "100%" in the status bar beside them): the number and its % together, no space, as the Picture editor
 * and the slide editor's readouts write theirs. Both lines read here, as drawn: LIVE's two levels (each line's number,
 * and what a screen reader says of its slider), the status bar's Sound (the levels it says), and what it says in red
 * of a level at 0.
 */

const levels = (audio: number, video: number): Levels => ({
  audio: { level: audio, muted: false },
  video: { level: video, muted: false },
});

function drawn(at: Levels) {
  useEngine.setState({ state: { sound: { levels: at } } } as never);
  useSound.setState({ status: { chosen: null, devices: [], state: 'default', checked: true } as never });
  const live = renderToStaticMarkup(createElement(SoundLevels));
  const bar = renderToStaticMarkup(createElement(SoundStatus, { onOpen: null }));
  return {
    // LIVE's lines: each level's number, then what its slider says to a screen reader.
    shown: [...live.matchAll(/<output\b[^>]*>([^<]*)<\/output>/gu)].map((m) => m[1]),
    said: [...live.matchAll(/aria-valuetext="([^"]*)"/gu)].map((m) => m[1]),
    // The status bar's Sound: the levels it says (its description, and its title after its words).
    bar: /aria-description="([^"]*)"/u.exec(bar)?.[1] ?? '',
    silent: renderToStaticMarkup(createElement(MutedStatus)).replace(/<[^>]*>/gu, ''),
  };
}

const atStart = { engine: useEngine.getState(), sound: useSound.getState() };
afterEach(() => {
  useEngine.setState(atStart.engine, true);
  useSound.setState(atStart.sound, true);
});

describe('a percentage in the operator window, LIVE’s lines and the status bar alike: “100%”, no space', () => {
  it('both at 100: each LIVE line and its slider say 100%, as the status bar does', () => {
    const at = drawn(levels(1, 1));
    expect(at.shown).toEqual(['100%', '100%']);
    expect(at.said).toEqual(['100%', '100%']);
    expect(at.bar).toBe('Audio: 100%, Video: 100%');
    expect(at.silent).toBe('');
  });

  it('Audio at 50, Video at 0: the same numbers in the same form on both lines, and the 0 said in red the same way', () => {
    const at = drawn(levels(0.5, 0));
    expect(at.shown).toEqual(['50%', '0%']);
    expect(at.said).toEqual(['50%', '0%']);
    expect(at.bar).toBe('Audio: 50%, Video: 0%');
    expect(at.silent).toBe('Video at 0%');
  });

  it('never a number and its % apart, on either line, at any level', () => {
    for (const level of [0, 0.01, 0.07, 0.5, 0.95, 1]) {
      const at = drawn(levels(level, 1 - level));
      for (const words of [...at.shown, ...at.said, at.bar, at.silent])
        expect(words, `${String(level)}: ${String(words)}`).not.toMatch(/\d\s+%/u);
    }
  });
});
