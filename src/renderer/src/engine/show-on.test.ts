import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineMessage } from '../../../shared/engine/protocol';
import { ENGINE_STATE_VERSION, initialEngineState, type EngineState } from '../../../shared/engine/state';
import type { StreamStatus } from '../../../shared/stream/stream';
import { followShow31, showAsked31 } from '../motion/showpieces/show-asked';
import { useStream } from '../stream/stream-store';
import { noteCover31 } from './cover-took';
import { useEngine } from './engine-store';
import { showOn31, tellShowOn31, upBesideMusic } from './show-on';
import { showUp31 } from './show-up';
import { somethingLive } from './something-live';

/*
 * What counts as the show being on, for all that must be calm in a sabha (the owner, 23 Dec 2026: "such design can cause
 * issues while live sabha, distraction"). LIVE's own badge goes on asking somethingLive, which says what it said.
 */

const state = (change: Partial<EngineState> = {}, background: object | null = null): EngineState => {
  const from = initialEngineState();
  return {
    ...from,
    ...change,
    layers: { ...from.layers, background: background as EngineState['layers']['background'] },
  };
};
const VIDEO = { kind: 'media', media: 'video' };
const CAMERA = { kind: 'input' };

describe('the show is up', () => {
  const next = (before: EngineState, now: EngineState): EngineState => {
    noteCover31(before, now);
    return now;
  };

  it('in a Black-out, which LIVE’s badge does not say; and not under a wallpaper that stands alone', () => {
    const black = next(state(), state({ blackout: true }));
    expect(showUp31(black)).toBe(true);
    expect(somethingLive(black.layers)).toBe(false);
    expect(showUp31(state())).toBe(false);
    expect(showUp31(next(state(), state({ wallpaper: true })))).toBe(false);
    expect(showUp31(next(black, state({ wallpaper: true })))).toBe(false);
  });

  it.each([
    ['a video', VIDEO],
    ['a camera', CAMERA],
  ])('under a wallpaper pressed over %s, which it takes off, until the cover comes off', (_, playing) => {
    const up = state({}, playing);
    const covered = next(up, state({ wallpaper: true }));
    expect(showUp31(covered)).toBe(true);
    const later = next(covered, state({ wallpaper: true }));
    expect(showUp31(later)).toBe(true);
    // One cover for the other, and back.
    const black = next(later, state({ blackout: true }));
    expect(showUp31(next(black, state({ wallpaper: true })))).toBe(true);
    const off = next(later, state());
    expect(showUp31(off)).toBe(false);
    expect(showUp31(next(off, state({ wallpaper: true })))).toBe(false);
    // Cleared first and the wallpaper after it: it stands alone.
    expect(showUp31(next(next(up, state()), state({ wallpaper: true })))).toBe(false);
  });

  it('hears of the cover from the show’s own messages, as each arrives', async () => {
    vi.resetModules();
    const store = await import('./engine-store');
    const on = await import('./show-on');
    let send: (message: EngineMessage) => void = () => undefined;
    store.connectEngineSource({
      onMessage: (listener) => {
        send = listener;
      },
      resync: vi.fn(),
    });
    expect(on.showOn31(), 'not known yet').toBe(true);
    const at = { version: ENGINE_STATE_VERSION, sentAt: Date.now() };
    send({ ...at, kind: 'snapshot', rev: 1, state: state() });
    expect(on.showOn31()).toBe(false);
    send({
      ...at,
      kind: 'patch',
      baseRev: 1,
      rev: 2,
      ops: [{ path: ['layers', 'background'], value: VIDEO }],
    });
    expect(on.showOn31()).toBe(true);
    send({
      ...at,
      kind: 'patch',
      baseRev: 2,
      rev: 3,
      ops: [
        { path: ['layers', 'background'], value: null },
        { path: ['wallpaper'], value: true },
      ],
    });
    expect(on.showOn31(), 'the wallpaper pressed over the video').toBe(true);
    send({ ...at, kind: 'patch', baseRev: 3, rev: 4, ops: [{ path: ['wallpaper'], value: false }] });
    expect(on.showOn31()).toBe(false);
  });
});

describe('the show is on', () => {
  const stream = (live: string, recording: string) => {
    useStream.setState({
      status: { live: { state: live }, recording: { state: recording } } as unknown as StreamStatus,
    });
  };
  beforeEach(() => {
    useEngine.setState({ state: state() });
    useStream.setState({ status: null });
  });
  afterEach(() => {
    useEngine.setState({ state: null });
    useStream.setState({ status: null });
  });

  it('with the stream on air, from its start to its end, and with a recording running', () => {
    expect(showOn31()).toBe(false);
    stream('off', 'off');
    expect(showOn31()).toBe(false);
    for (const live of ['starting', 'live', 'reconnecting', 'ending']) {
      stream(live, 'off');
      expect(showOn31(), live).toBe(true);
    }
    for (const recording of ['starting', 'recording']) {
      stream('off', recording);
      expect(showOn31(), recording).toBe(true);
    }
  });

  it('says so at once, whatever brings it on, and no more once let go (words that unfold end by it)', () => {
    const told = vi.fn();
    // Followed before the window has said how to ask, as a movement set up first is: it hears all the same.
    const leave = followShow31(() => {
      if (showAsked31()) told();
    });
    expect(showAsked31(), 'never said how to ask').toBe(true);
    tellShowOn31();
    expect(showAsked31()).toBe(false);
    useEngine.setState({ state: state({ wallpaper: true }) });
    stream('off', 'off');
    expect(told).not.toHaveBeenCalled();
    useEngine.setState({ state: state({}, VIDEO) });
    expect(told).toHaveBeenCalledTimes(1);
    useEngine.setState({ state: state() });
    expect(told).toHaveBeenCalledTimes(1);
    stream('starting', 'off');
    expect(told).toHaveBeenCalledTimes(2);
    leave();
    useEngine.setState({ state: state({ blackout: true }) });
    expect(told).toHaveBeenCalledTimes(2);
  });

  it('until the show is known', () => {
    useEngine.setState({ state: null });
    expect(showOn31()).toBe(true);
  });
});

/** Each window's own start, as written. */
const STARTS = import.meta.glob<string>(
  [
    '../operator/main.tsx',
    '../lower-thirds/studio/main.tsx',
    '../tools/main.tsx',
    '../pip/main.tsx',
    '../editor/window/main.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
);
describe('each window that has the engine and small movements says how to ask for the show, before they are set up', () => {
  it.each([
    ['operator/main.tsx', 'tellShowOn31();'],
    ['lower-thirds/studio/main.tsx', 'tellShowUp31();'],
    ['tools/main.tsx', 'tellShowUp31();'],
    ['pip/main.tsx', 'tellShowUp31();'],
    ['editor/window/main.tsx', 'tellShowUp31();'],
  ])('%s', (entry, says) => {
    const text = STARTS[`../${entry}`] ?? '';
    const at = text.indexOf(`\n${says}\n`);
    expect(at).toBeGreaterThan(0);
    for (const later of ['\ninstallCardTilt31(', '\ncreateRoot(']) {
      const it = text.indexOf(later);
      if (it >= 0) expect(at, later).toBeLessThan(it);
    }
  });
});

describe('beside the music, whose player may turn before a sabha', () => {
  const music = (change: Partial<EngineState> = {}, background: object | null = null) => {
    const from = state(change, background);
    return { ...from, layers: { ...from.layers, audio: { music: {} } as never } };
  };

  it('music alone is no show, and whatever comes up beside it is', () => {
    expect(somethingLive(music().layers)).toBe(true);
    expect(upBesideMusic(music())).toBe(false);
    expect(upBesideMusic(state())).toBe(false);
    expect(upBesideMusic(music({}, VIDEO))).toBe(true);
    expect(upBesideMusic(music({ blackout: true }))).toBe(true);
    expect(upBesideMusic({ ...music(), layers: { ...music().layers, slide: {} as never } })).toBe(true);
  });

  it('stands still until the show has said what is up', () => {
    expect(upBesideMusic(null)).toBe(true);
  });
});
