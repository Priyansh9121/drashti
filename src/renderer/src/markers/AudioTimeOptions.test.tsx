import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EngineCommand } from '../../../shared/engine/commands';
import { initialEngineState } from '../../../shared/engine/state';
import { useEngine } from '../engine/engine-store';
import type * as EngineStoreModule from '../engine/engine-store';
import { useMode } from '../operator/mode-store';
import type * as ModeStoreModule from '../operator/mode-store';
import { AudioTimeOptions, audioTimeEntries, type AudioTimeOptionFacts } from './AudioTimeOptions';

// Zustand SSR reads its construction snapshot; use the actual store's current test fixture explicitly.
vi.mock('../engine/engine-store', async (original) => {
  const actual = await original<typeof EngineStoreModule>();
  return {
    ...actual,
    useEngine: Object.assign(
      (select: (state: ReturnType<typeof actual.useEngine.getState>) => unknown) =>
        select(actual.useEngine.getState()),
      actual.useEngine,
    ),
  };
});

vi.mock('../operator/mode-store', async (original) => {
  const actual = await original<typeof ModeStoreModule>();
  return {
    ...actual,
    useMode: Object.assign(
      (select: (state: ReturnType<typeof actual.useMode.getState>) => unknown) =>
        select(actual.useMode.getState()),
      actual.useMode,
    ),
  };
});
const previousMode = useMode.getState();
const previous = useEngine.getState();

afterEach(() => {
  useEngine.setState(previous);
  useMode.setState(previousMode);
});
const facts = (patch: Partial<AudioTimeOptionFacts> = {}): AudioTimeOptionFacts => ({
  atMs: 1234.6,
  known: true,
  markA: 100,
  repeating: true,
  mediaId: 'placeholder-audio',
  name: 'Placeholder audio',
  setMarkA: () => undefined,
  send: () => undefined,
  openInfo: () => undefined,
  ...patch,
});
describe('audio row options move intact into the secondary Audio tool', () => {
  it('retains Repeat A, B, Stop A-B and Media information without a second seek/play row', () => {
    expect(audioTimeEntries(facts()).map((entry) => entry.label)).toEqual([
      'Repeat from here (A)',
      '…to here (B)',
      'Stop repeating A-B',
      'Media information…',
    ]);
  });
  it('captures A at the existing rounded playback position', () => {
    const marks: (number | null)[] = [];
    const entry = audioTimeEntries(facts({ setMarkA: (a) => marks.push(a) }))[0];
    expect(entry).toBeDefined();
    entry?.onSelect();
    expect(marks).toEqual([1235]);
  });
  it('sends the original repeatAb/stopAb commands and clears the pending A', () => {
    const commands: EngineCommand[] = [];
    const marks: (number | null)[] = [];
    const entries = audioTimeEntries(
      facts({ send: (c) => commands.push(c), setMarkA: (a) => marks.push(a) }),
    );
    expect(entries).toHaveLength(4);
    entries[1]?.onSelect();
    entries[2]?.onSelect();
    expect(commands).toEqual([
      { type: 'repeatAb', playing: { layer: 'audio' }, fromMs: 100, toMs: 1235 },
      { type: 'stopAb', playing: { layer: 'audio' } },
    ]);
    expect(marks).toEqual([null]);
  });
  it('keeps unknown-time/A-not-picked restrictions and sends no repeat without A', () => {
    const commands: EngineCommand[] = [];
    const entries = audioTimeEntries(
      facts({ known: false, markA: null, repeating: false, send: (c) => commands.push(c) }),
    );
    expect(entries).toHaveLength(3);
    expect(entries[0]?.disabled).toBe(true);
    expect(entries[1]?.disabled).toBe(true);
    entries[1]?.onSelect();
    expect(commands).toEqual([]);
  });
  it('opens the same media information target and name', () => {
    const opened: unknown[] = [];
    const entries = audioTimeEntries(facts({ openInfo: (media) => opened.push(media) }));
    expect(entries).toHaveLength(4);
    entries.at(-1)?.onSelect();
    expect(opened).toEqual([{ id: 'placeholder-audio', name: 'Placeholder audio' }]);
  });
  it('exposes the actual More and active A-B indicator with no extra transport', () => {
    useMode.setState({ mode: 'pro' });
    const state = initialEngineState();
    state.layers.audio = {
      id: 'placeholder',
      title: 'Placeholder audio',
      mediaId: 'placeholder-audio',
      volume: 1,
      loop: true,
      startedAt: 0,
      durationMs: 90000,
      ab: { loop: true, clip: { startMs: 1000, endMs: 3000 } },
    };
    useEngine.setState({ state });
    const html = renderToStaticMarkup(createElement(AudioTimeOptions));
    expect(html).toContain('data-testid="time-bar-more"');
    expect(html).toContain('data-testid="time-bar-ab"');
    expect(html).not.toContain('type="range"');
    expect(html).not.toContain('data-testid="time-bar-play"');
    expect(html).not.toContain('data-testid="time-bar-pause"');
  });
});
