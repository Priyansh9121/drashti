import { afterEach, describe, expect, it, vi } from 'vitest';
import { MUSIC_FADE_OUT_MS } from '../../../shared/music';
import { SoundDeskActions, type SoundDeskSnapshot } from './sound-desk-actions';

function setup() {
  let state: SoundDeskSnapshot = {
    key: 'placeholder-track',
    volume: 0.8,
    muted: false,
    paused: false,
    disabled: false,
  };
  const levels: number[] = [];
  const sentAt: number[] = [];
  const clearAudio = vi.fn(() => {
    state = { ...state, key: null };
    return Promise.resolve();
  });
  const changed = vi.fn();
  const actions = new SoundDeskActions({
    current: () => state,
    writeLevel: vi.fn((level: number) => {
      levels.push(level);
      sentAt.push(Date.now());
      state = { ...state, volume: level };
      return Promise.resolve(true);
    }),
    clearAudio,
    changed,
  });
  return {
    actions,
    levels,
    sentAt,
    clearAudio,
    changed,
    state: () => state,
    update: (change: Partial<SoundDeskSnapshot>) => {
      state = { ...state, ...change };
      actions.changed();
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Sounddesk requested fade through existing level and clear actions', () => {
  it('ramps to zero before clearing, then restores its owned level for the next track', async () => {
    vi.useFakeTimers();
    const s = setup();
    s.actions.fadeOut();
    expect(s.actions.fading).toBe(true);
    expect(s.clearAudio).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(MUSIC_FADE_OUT_MS);
    expect(s.levels.length).toBeGreaterThan(2);
    expect(s.levels.at(-2)).toBe(0);
    expect(s.levels.at(-1)).toBe(0.8);
    expect(s.clearAudio).toHaveBeenCalledTimes(1);
    expect(s.actions.fading).toBe(false);
  });

  it('a manual Volume move cancels the fade and cannot be overwritten later', async () => {
    vi.useFakeTimers();
    const s = setup();
    s.actions.fadeOut();
    await vi.advanceTimersByTimeAsync(200);
    s.actions.volume(0.45);
    await vi.advanceTimersByTimeAsync(MUSIC_FADE_OUT_MS);
    expect(s.levels.at(-1)).toBe(0.45);
    expect(s.clearAudio).not.toHaveBeenCalled();
    expect(s.actions.fading).toBe(false);
  });

  it('Stop cancels a fade and clears once without waiting for the ramp', async () => {
    vi.useFakeTimers();
    const s = setup();
    s.actions.fadeOut();
    await vi.advanceTimersByTimeAsync(200);
    s.actions.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.clearAudio).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(MUSIC_FADE_OUT_MS);
    expect(s.clearAudio).toHaveBeenCalledTimes(1);
    expect(s.actions.fading).toBe(false);
  });

  it.each([
    { key: 'placeholder-next' },
    { muted: true },
    { paused: true },
    { disabled: true },
    { volume: 0.25 },
  ])('a changed source or external level cancels without clearing its replacement: %j', async (change) => {
    vi.useFakeTimers();
    const s = setup();
    s.actions.fadeOut();
    await vi.advanceTimersByTimeAsync(200);
    s.update(change);
    const calls = s.levels.length;
    await vi.advanceTimersByTimeAsync(MUSIC_FADE_OUT_MS);
    expect(s.clearAudio).not.toHaveBeenCalled();
    expect(s.levels).toHaveLength(calls);
    expect(s.actions.fading).toBe(false);
  });

  it('a second fade request cannot create a second ramp and disposal ends pending work', async () => {
    vi.useFakeTimers();
    const s = setup();
    s.actions.fadeOut();
    s.actions.fadeOut();
    await vi.advanceTimersByTimeAsync(200);
    expect(s.changed.mock.calls.filter(([on]) => on === true)).toHaveLength(1);
    s.actions.dispose();
    const calls = s.levels.length;
    await vi.advanceTimersByTimeAsync(MUSIC_FADE_OUT_MS);
    expect(s.levels).toHaveLength(calls);
    expect(s.clearAudio).not.toHaveBeenCalled();
  });

  it('nothing starts without an audible running track', async () => {
    vi.useFakeTimers();
    for (const change of [
      { key: null },
      { muted: true },
      { paused: true },
      { disabled: true },
      { volume: 0 },
    ]) {
      const s = setup();
      s.update(change);
      s.actions.fadeOut();
      await vi.advanceTimersByTimeAsync(MUSIC_FADE_OUT_MS);
      expect(s.levels).toEqual([]);
      expect(s.clearAudio).not.toHaveBeenCalled();
    }
  });

  it('caps the ramp at twenty writes per second and decreases its level monotonically', async () => {
    vi.useFakeTimers();
    const s = setup();
    s.actions.fadeOut();
    await vi.advanceTimersByTimeAsync(MUSIC_FADE_OUT_MS);
    const ramp = s.levels.slice(0, -1);
    expect(ramp.length).toBeGreaterThan(2);
    for (let i = 1; i < ramp.length; i++) {
      expect(ramp[i]).toBeLessThanOrEqual(ramp[i - 1] ?? 0);
      expect((s.sentAt[i] ?? 0) - (s.sentAt[i - 1] ?? 0)).toBeGreaterThanOrEqual(50);
    }
    expect(s.levels).toHaveLength(ramp.length + 1);
    expect(s.levels.length).toBeLessThanOrEqual(20);
  });

  it('an in-flight ramp write cannot land after a newer manual volume', async () => {
    vi.useFakeTimers();
    let state: SoundDeskSnapshot = {
      key: 'placeholder-track',
      volume: 0.8,
      muted: false,
      paused: false,
      disabled: false,
    };
    const writes: number[] = [];
    let finish: (() => void) | null = null;
    const clearAudio = vi.fn(() => Promise.resolve());
    const actions = new SoundDeskActions({
      current: () => state,
      writeLevel: (level) => {
        writes.push(level);
        if (writes.length === 1)
          return new Promise<boolean>((resolve) => {
            finish = () => {
              state = { ...state, volume: level };
              resolve(true);
            };
          });
        state = { ...state, volume: level };
        return Promise.resolve(true);
      },
      clearAudio,
      changed: () => undefined,
    });
    actions.fadeOut();
    await vi.advanceTimersByTimeAsync(100);
    expect(writes).toHaveLength(1);
    actions.volume(0.35);
    const complete = finish as (() => void) | null;
    if (!complete) throw new Error('The fixture has no pending ramp write');
    complete();
    await vi.advanceTimersByTimeAsync(MUSIC_FADE_OUT_MS);
    expect(writes.at(-1)).toBe(0.35);
    expect(state.volume).toBe(0.35);
    expect(clearAudio).not.toHaveBeenCalled();
  });

  it('a track arriving while clear is pending never receives the old level restoration', async () => {
    vi.useFakeTimers();
    let state: SoundDeskSnapshot = {
      key: 'placeholder-track',
      volume: 0.8,
      muted: false,
      paused: false,
      disabled: false,
    };
    const writes: number[] = [];
    let finish: (() => void) | null = null;
    const actions = new SoundDeskActions({
      current: () => state,
      writeLevel: (level) => {
        writes.push(level);
        state = { ...state, volume: level };
        return Promise.resolve(true);
      },
      clearAudio: () => {
        state = { ...state, key: null };
        return new Promise<void>((resolve) => {
          finish = resolve;
        });
      },
      changed: () => undefined,
    });
    actions.fadeOut();
    await vi.advanceTimersByTimeAsync(MUSIC_FADE_OUT_MS);
    expect(writes.at(-1)).toBe(0);
    state = { ...state, key: 'placeholder-new-track', volume: 0.25 };
    actions.changed();
    const complete = finish as (() => void) | null;
    if (!complete) throw new Error('The fixture has no pending clear');
    complete();
    await vi.advanceTimersByTimeAsync(MUSIC_FADE_OUT_MS);
    expect(writes.at(-1)).toBe(0);
    expect(state.volume).toBe(0.25);
  });
});
