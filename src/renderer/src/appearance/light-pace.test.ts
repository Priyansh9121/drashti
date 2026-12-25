import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialEngineState, type EngineState } from '../../../shared/engine/state';
import type { StreamStatus } from '../../../shared/stream/stream';
import { useEngine } from '../engine/engine-store';
import { useStream } from '../stream/stream-store';
import { followPace31, PACE31 } from './light-pace';
import { passOver } from './LookMotion';

/*
 * Every light that moves by itself rests while the show is on (the owner, 23 Dec 2026: "such design can cause issues while
 * live sabha, distraction"): slowed down where it is, never cut, and on from there once nothing has been live for five
 * minutes on end, as between two kirtans the sabha is still on.
 */

const show = (layers: object = {}, change: Partial<EngineState> = {}) => {
  const state = initialEngineState();
  useEngine.setState({ state: { ...state, ...change, layers: { ...state.layers, ...layers } } });
};
const stream = (live: string, recording: string) => {
  useStream.setState({
    status: { live: { state: live }, recording: { state: recording } } as unknown as StreamStatus,
  });
};
const SLIDE = { slide: {} };
const { waitMs, easeMs, stepMs, restMs } = PACE31;
/** Something up long enough for every light to have come to rest. */
const TO_REST = waitMs + easeMs + 2 * stepMs;
/** Each test its own day: what was live in the one before is long over. */
let day = Date.UTC(2026, 11, 23);

let stop: (() => void) | undefined;
beforeEach(() => {
  day += 86_400_000;
  vi.useFakeTimers({ now: day });
  useStream.setState({ status: null });
  show();
});
afterEach(() => {
  stop?.();
  stop = undefined;
  useEngine.setState({ state: null });
  useStream.setState({ status: null });
  vi.useRealTimers();
});

const follow = (): number[] => {
  const said: number[] = [];
  stop = followPace31((pace) => said.push(pace));
  return said;
};

describe('the pace of the moving lights', () => {
  it('does nothing in the first half second after something goes live, then slows to rest, and then nothing runs', () => {
    const said = follow();
    expect(said).toEqual([1]);
    show(SLIDE);
    vi.advanceTimersByTime(waitMs);
    expect(said).toEqual([1]);
    vi.advanceTimersByTime(easeMs + 2 * stepMs);
    expect(said.at(-1)).toBe(0);
    // Each step is a small one, and none goes back: no jump anywhere.
    said.forEach((pace, i) => {
      const drop = (said[i - 1] ?? pace) - pace;
      expect(drop).toBeGreaterThanOrEqual(0);
      expect(drop).toBeLessThan(0.06);
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rests on when the show is over until nothing has been live for five minutes, then goes on by itself, as gently', () => {
    show(SLIDE);
    const said = follow();
    expect(said).toEqual([0]);
    expect(vi.getTimerCount()).toBe(0);
    show();
    // One timer for all of it, and nothing said: the computer is not woken meanwhile.
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(restMs - 1);
    expect(vi.getTimerCount()).toBe(1);
    expect(said).toEqual([0]);
    vi.advanceTimersByTime(1 + waitMs);
    expect(said).toEqual([0]);
    vi.advanceTimersByTime(stepMs);
    expect(said.at(-1)).toBeGreaterThan(0);
    expect(said.at(-1)).toBeLessThan(0.06);
    vi.advanceTimersByTime(easeMs + stepMs);
    expect(said.at(-1)).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('counts the five minutes from the last thing that was live, whatever comes between, and has no timer while one is', () => {
    const said = follow();
    for (let kirtan = 0; kirtan < 3; kirtan++) {
      show(SLIDE);
      vi.advanceTimersByTime(TO_REST);
      expect(said.at(-1)).toBe(0);
      expect(vi.getTimerCount()).toBe(0);
      show();
      vi.advanceTimersByTime(restMs - 1000);
    }
    // A wallpaper over the empty screens is no show, and does not begin them again.
    show({}, { wallpaper: true });
    expect(vi.getTimerCount()).toBe(1);
    const quiet = said.length;
    expect(said.slice(-1)).toEqual([0]);
    vi.advanceTimersByTime(1000 + waitMs);
    expect(said).toHaveLength(quiet);
    vi.advanceTimersByTime(easeMs + stepMs);
    expect(said.at(-1)).toBe(1);
  });

  it('comes to rest for what was up for a moment only, and does not turn round when that is cleared as it slows', () => {
    const said = follow();
    show(SLIDE);
    vi.advanceTimersByTime(200);
    show();
    vi.advanceTimersByTime(waitMs - 200 + 6 * stepMs);
    expect(said.at(-1)).toBeGreaterThan(0);
    show({ messages: [{}] });
    show();
    vi.advanceTimersByTime(TO_REST);
    expect(said.at(-1)).toBe(0);
    said.forEach((pace, i) => expect(pace).toBeLessThanOrEqual(said[i - 1] ?? 1));
    expect(vi.getTimerCount()).toBe(1);
  });

  it('turns round where it is when something goes live as it gathers way again', () => {
    show(SLIDE);
    const said = follow();
    show();
    vi.advanceTimersByTime(restMs + waitMs + 6 * stepMs);
    const high = said.at(-1) ?? 0;
    expect(high).toBeGreaterThan(0);
    show(SLIDE);
    vi.advanceTimersByTime(stepMs);
    expect(said.at(-1)).toBeLessThan(high);
    vi.advanceTimersByTime(easeMs);
    expect(said.at(-1)).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rests as long for a light that comes meanwhile: another colour, or the window seen again', () => {
    // No light at all while the slide was up: a still colour.
    show(SLIDE);
    vi.advanceTimersByTime(60_000);
    show();
    vi.advanceTimersByTime(60_000);
    follow();
    stop?.();
    expect(vi.getTimerCount(), 'none for a light that is gone').toBe(0);
    vi.advanceTimersByTime(60_000);
    const said = follow();
    expect(said).toEqual([0]);
    vi.advanceTimersByTime(restMs - 120_000 - 1);
    expect(said).toEqual([0]);
    vi.advanceTimersByTime(1 + TO_REST);
    expect(said.at(-1)).toBe(1);
    stop?.();
    // And one that comes once they are over moves at once.
    expect(follow()).toEqual([1]);
  });

  it('rests five minutes more, and no longer, should the computer’s clock be put back an hour', () => {
    show(SLIDE);
    const said = follow();
    show();
    vi.setSystemTime(day - 3_600_000);
    show({}, { wallpaper: true });
    vi.advanceTimersByTime(restMs - 1);
    expect(said).toEqual([0]);
    vi.advanceTimersByTime(1 + TO_REST);
    expect(said.at(-1)).toBe(1);
  });

  const lights: [string, () => void][] = [
    ['a slide', () => show(SLIDE)],
    ['a lower third', () => show({ lowerThird: {} })],
    ['a message', () => show({ messages: [{}] })],
    ['a camera', () => show({ background: { kind: 'input' } })],
    ['a camera in the small picture', () => show({ pip: {} })],
    ['music', () => show({ audio: {} })],
    ['the audience’s timer', () => show({ timer: {} })],
    ['Black-out', () => show({}, { blackout: true })],
    ['the stream on air', () => stream('live', 'off')],
    ['the stream reconnecting', () => stream('reconnecting', 'off')],
    ['a recording', () => stream('off', 'recording')],
  ];
  it.each(lights)('rests for %s, and five minutes after it', (_, up) => {
    const said = follow();
    up();
    vi.advanceTimersByTime(TO_REST);
    expect(said.at(-1)).toBe(0);
    show();
    stream('off', 'off');
    vi.advanceTimersByTime(restMs - 1);
    expect(said.at(-1)).toBe(0);
    vi.advanceTimersByTime(1 + TO_REST);
    expect(said.at(-1)).toBe(1);
  });

  it('moves on under a wallpaper that stands alone, and with the stream only looked at', () => {
    const said = follow();
    show({}, { wallpaper: true });
    stream('off', 'off');
    vi.advanceTimersByTime(5000);
    expect(said).toEqual([1]);
  });

  it('rests until the show is known, as after a stop in the middle of one', () => {
    useEngine.setState({ state: null });
    const said = follow();
    expect(said).toEqual([0]);
    vi.advanceTimersByTime(60_000);
    expect(said).toEqual([0]);
    expect(vi.getTimerCount()).toBe(0);
    // Nothing was live: it begins as at every start, with no five minutes.
    show();
    vi.advanceTimersByTime(TO_REST);
    expect(said.at(-1)).toBe(1);
  });
});

describe('the light over a shiny bar', () => {
  class Pass {
    playState = 'running';
    rate = 1;
    readonly calls: string[] = [];
    pause() {
      this.playState = 'paused';
      this.calls.push('pause');
    }
    play() {
      this.playState = 'running';
      this.calls.push('play');
    }
    updatePlaybackRate(rate: number) {
      this.rate = rate;
    }
    cancel() {
      this.calls.push('cancel');
    }
  }
  const bar = () => {
    const made: Pass[] = [];
    const animate = () => {
      const pass = new Pass();
      made.push(pass);
      return pass;
    };
    stop = passOver({ animate } as unknown as HTMLElement, 'linear').cancel;
    return made;
  };

  it('stands where it is in the middle of its way, and goes on from there, never from its beginning', () => {
    const made = bar();
    vi.advanceTimersByTime(2600 + 1000);
    expect(made).toHaveLength(1);
    show(SLIDE);
    vi.advanceTimersByTime(waitMs);
    expect(made[0]).toMatchObject({ playState: 'running', rate: 1, calls: [] });
    vi.advanceTimersByTime(60_000);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ playState: 'paused', calls: ['pause'] });
    expect(vi.getTimerCount()).toBe(0);
    show();
    vi.advanceTimersByTime(restMs - 1);
    expect(made[0]).toMatchObject({ playState: 'paused', calls: ['pause'] });
    vi.advanceTimersByTime(1 + TO_REST);
    expect(made[0]).toMatchObject({ playState: 'running', rate: 1, calls: ['pause', 'play'] });
  });

  it('waits out what was left of its wait once the show is over, and starts none meanwhile', () => {
    const made = bar();
    vi.advanceTimersByTime(1000);
    show(SLIDE);
    vi.advanceTimersByTime(60_000);
    expect(made).toHaveLength(0);
    show();
    // 2.6 s in all: 1 s before, half a second as the slide went up; the rest from its whole pace on.
    vi.advanceTimersByTime(restMs + TO_REST);
    expect(made).toHaveLength(0);
    vi.advanceTimersByTime(1200);
    expect(made).toHaveLength(1);
    // The next one 26 s after it, as ever.
    vi.advanceTimersByTime(25_000);
    expect(made).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(made).toHaveLength(2);
  });

  it('leaves nothing behind when it goes', () => {
    const made = bar();
    vi.advanceTimersByTime(3000);
    stop?.();
    stop = undefined;
    vi.advanceTimersByTime(60_000);
    expect(made).toHaveLength(1);
    expect(made[0]?.calls).toEqual(['cancel']);
    expect(vi.getTimerCount()).toBe(0);
  });
});
