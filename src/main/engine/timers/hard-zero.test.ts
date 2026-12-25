import { describe, expect, it } from 'vitest';
import type { RenderSlide } from '../../../shared/slides/model';
import { timerElement, type TimerLook } from '../../../shared/messages-and-timers/timer-slides';
import { timeAt, type TimerDefinition } from '../../../shared/messages-and-timers/timers';
import { ClockSteps } from './clock-step';
import { MemoryPlaylistSource } from '../show/playlist-source';
import { ShowEngine } from '../show/show-engine';
import { MemorySlideSource } from '../show/slide-source';
import { RecordingTransport, textSlide } from '../show/testing';

/*
 * Slides that go on by themselves at their countdowns' zero, against a second reckoning made here (alpha.31, the hard
 * clock tests): two countdowns on one slide, ending together or a millisecond apart, of 0 seconds and of 1, paused,
 * started again, put back and made a minute longer or shorter in their last second and at the very moment of zero; one to
 * a time of day beside them; and the computer's clock set on and back at any of these moments.
 */

const LOOK: TimerLook = { fontFamily: null, fontSize: 80, fontWeight: 500, color: '#fde68a', shadow: true };
const FRAME = { x: 0, y: 0, width: 1920, height: 1080 };
/** The deck: the countdowns on each slide that bring the next one on; `day` counts down to a time of day. */
const DECK: string[][] = [
  ['t1', 't2'],
  ['t2'],
  ['t1'],
  [],
  ['t2', 't1'],
  ['t1', 't2'],
  ['day', 't1'],
  ['day'],
  ['t2', 'day'],
  [],
];
const OF_DAY = '11:00';
/** Ten in the morning, wherever this runs. */
const TEN = new Date(2026, 11, 23, 10, 0).getTime();
const MINUTE = 60_000;
/** What the clock is set by, on or back (ms): the last is ten years. */
const SET_BY = [2500, 45 * MINUTE, 90 * MINUTE, 1440 * MINUTE, 5_260_320 * MINUTE];

const slide = (n: number, timers: string[]): RenderSlide => ({
  ...textSlide(`s${String(n)}`, 'Placeholder'),
  elements: timers.map((id) => ({
    ...timerElement(`s${String(n)}-${id}`, id, FRAME, LOOK, 281, 'middle'),
    atZero: 'next' as const,
  })),
});

function show(durations: Record<string, number>) {
  const slides = new MemorySlideSource();
  slides.set(
    'deck',
    DECK.map((timers, n) => slide(n, timers)),
  );
  /** A clock nobody can set, and the computer's own, which the tests set. */
  let steady = 0;
  let set = TEN;
  const wall = () => steady + set;
  const steps = new ClockSteps(wall, () => steady);
  const waiting: { at: number; run: () => void }[] = [];
  const engine = new ShowEngine(slides, new RecordingTransport(), wall, new MemoryPlaylistSource(), {
    clockStep: () => steps.take(),
    schedule: (delay, run) => {
      const job = { at: steady + delay, run };
      waiting.push(job);
      return () => {
        const at = waiting.indexOf(job);
        if (at >= 0) waiting.splice(at, 1);
      };
    },
  });
  const setTimers = () => {
    engine.setTimers([
      ...Object.entries(durations).map(([id, durationMs]): TimerDefinition => ({
        id,
        name: `Placeholder ${id}`,
        kind: 'countdown',
        durationMs,
        targetTime: null,
        allowsOverrun: true,
      })),
      {
        id: 'day',
        name: 'Placeholder day',
        kind: 'countdown_to_time',
        durationMs: 0,
        targetTime: OF_DAY,
        allowsOverrun: false,
      },
    ]);
  };
  setTimers();
  const pass = (ms: number) => {
    const to = steady + ms;
    for (;;) {
      const due = waiting.filter((j) => j.at <= to).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      waiting.splice(waiting.indexOf(due), 1);
      steady = Math.max(steady, due.at);
      due.run();
    }
    steady = to;
  };
  return {
    engine,
    now: wall,
    set: (id: string, durationMs: number) => {
      durations[id] = durationMs;
      setTimers();
    },
    pass,
    until: (to: number) => {
      pass(to - wall());
    },
    /** The computer's clock is set on or back by `by`; Main looks at it `after` ms later. */
    setClock: (by: number, after = 0) => {
      set += by;
      pass(after);
      engine.lookAtClock();
    },
    /** The slide up's number and when it went up. */
    up: () => [engine.current.live.slideIndex, engine.current.layers.slide?.shownAt] as const,
  };
}

describe('slides that go on at their countdowns’ zero', () => {
  it('two that end together bring on one slide, not two', () => {
    const s = show({ t1: 5000, t2: 5000 });
    s.engine.dispatch({ type: 'goLive', presentationId: 'deck', slideIndex: 4 });
    s.engine.dispatch({ type: 'startTimer', timerId: 't1' });
    s.engine.dispatch({ type: 'startTimer', timerId: 't2' });
    const zero = s.now() + 5000;
    s.until(zero - 1);
    expect(s.up()[0]).toBe(4);
    s.until(zero + 60_000);
    expect(s.up(), 'the next slide has both too, at zero as it went up: it holds').toEqual([5, zero]);
  });

  it('a minute more in the last millisecond is a minute more', () => {
    const s = show({ t1: 60_000, t2: 0 });
    s.engine.dispatch({ type: 'goLive', presentationId: 'deck', slideIndex: 2 });
    s.engine.dispatch({ type: 'startTimer', timerId: 't1' });
    const zero = s.now() + 60_000;
    s.until(zero - 1);
    s.set('t1', 120_000);
    s.until(zero + 59_999);
    expect(s.up()[0]).toBe(2);
    s.until(zero + 60_000);
    expect(s.up()).toEqual([3, zero + 60_000]);
  });

  // x7's reader, alpha.31: the wait was forgotten before the clock was looked at, and the slide stood at 0:00 for good.
  it.each([3_600_000, -3_600_000, 3653 * 86_400_000])(
    'the clock set by %d ms in the last moment before zero: it goes on all the same, at zero',
    (by) => {
      const s = show({ t1: MINUTE, t2: 0 });
      s.engine.dispatch({ type: 'goLive', presentationId: 'deck', slideIndex: 2 });
      s.engine.dispatch({ type: 'startTimer', timerId: 't1' });
      s.pass(MINUTE - 100);
      s.setClock(by, 200);
      expect(s.up()).toEqual([3, TEN + MINUTE + by]);
    },
  );

  it('a countdown past its zero unwaited for (made shorter) brings nothing on when the clock is set', () => {
    for (const by of [600_000, -600_000]) {
      const s = show({ t1: 5 * MINUTE, t2: 3 * MINUTE });
      s.engine.dispatch({ type: 'goLive', presentationId: 'deck', slideIndex: 0 });
      s.engine.dispatch({ type: 'startTimer', timerId: 't1' });
      s.engine.dispatch({ type: 'startTimer', timerId: 't2' });
      s.pass(2 * MINUTE);
      s.set('t2', MINUTE);
      s.setClock(by);
      s.pass(2 * MINUTE);
      expect(s.up()[0], `set by ${String(by)}`).toBe(0);
      s.pass(MINUTE);
      expect(s.up()[0], `set by ${String(by)}`).toBe(1);
    }
  });

  describe('at a time of day', () => {
    const upAt = (slideIndex: number, minutes: number) => {
      const s = show({ t1: 0, t2: 0 });
      s.pass(minutes * MINUTE);
      s.engine.dispatch({ type: 'goLive', presentationId: 'deck', slideIndex });
      return s;
    };

    it('the clock set on past it: the slide goes on at once, and once', () => {
      const s = upAt(6, 10);
      s.setClock(55 * MINUTE);
      expect(s.up(), 'the next slide counts to 11:00 too: up after it, it holds').toEqual([
        7,
        TEN + 65 * MINUTE,
      ]);
      s.pass(30 * MINUTE);
      expect(s.up()[0]).toBe(7);
    });

    it('a slide that came up only after it holds, however the clock is set on', () => {
      const s = upAt(6, 61);
      s.setClock(55 * MINUTE);
      s.pass(MINUTE);
      expect(s.up()[0]).toBe(6);
    });

    it('the clock set, and the time still to come by it: the slide waits for that time', () => {
      for (const by of [30, -30, 30 - 3653 * 24 * 60]) {
        const s = upAt(6, 10);
        s.setClock(by * MINUTE);
        const comes = timeAt(OF_DAY, s.now()) ?? 0;
        s.until(comes - 1);
        expect(s.up()[0], `set by ${String(by)} minutes`).toBe(6);
        s.until(comes);
        expect(s.up(), `set by ${String(by)} minutes`).toEqual([7, comes]);
      }
    });
  });

  const seeds = Number(process.env['A31_SEEDS'] ?? '300');
  it(
    `goes on just when a countdown on the slide up comes to zero, in ${String(seeds)} shows made by chance`,
    () => {
      for (let seed = 1; seed <= seeds; seed++) {
        let s32 = seed * 0x9e3779b1;
        const chance = (below: number) => {
          s32 = Math.imul(s32 ^ (s32 >>> 15), 0x2c1b3c6d) + 0x6d2b79f5;
          const n = (s32 ^ (s32 >>> 12)) >>> 0;
          return n % below;
        };
        const lengths = [0, 1000, 59_000, 60_000, 61_000, 3_600_000];
        const some = () => lengths[chance(lengths.length)] ?? 0;
        const durations = { t1: some(), t2: some() };
        const s = show({ ...durations });
        // The second reckoning: what each countdown has left while it stands, and its zero while it runs.
        const mine = {
          t1: { whole: durations.t1, left: durations.t1, zero: null as number | null },
          t2: { whole: durations.t2, left: durations.t2, zero: null as number | null },
        };
        let up = 0;
        let since = s.now();
        const said: string[] = [];
        s.engine.dispatch({ type: 'goLive', presentationId: 'deck', slideIndex: 0 });
        const zeroOf = (id: string, at: number) =>
          (id === 'day' ? timeAt(OF_DAY, at) : mine[id as 't1' | 't2'].zero) ?? Infinity;
        /** The soonest zero after `at` that brings the slide up on. */
        const soonest = (at: number) =>
          Math.min(...(DECK[up] ?? []).map((id) => zeroOf(id, at)).filter((z) => z > at));
        /** Time passes: each zero on the way that is on the slide up brings the next on, once. */
        const reckon = (from: number, to: number) => {
          for (let at = from; ;) {
            const next = soonest(at);
            if (next > to) break;
            up += 1;
            since = at = next;
          }
        };
        const pass = (to: number) => {
          reckon(s.now(), to);
          s.until(to);
        };
        /** The clock set by `by`, and looked at `after` ms later, or at a zero that comes before. */
        const setClock = (by: number, after: number) => {
          const now = s.now();
          const zero = soonest(now);
          const was = Math.min(now + after, zero);
          const is = was + by;
          const day = DECK[up]?.includes('day') ? (timeAt(OF_DAY, was) ?? 0) : 0;
          const reached = by > 0 && day >= was && day > since && (timeAt(OF_DAY, is) ?? Infinity) <= is;
          const counted =
            was === zero && (DECK[up] ?? []).some((id) => id !== 'day' && zeroOf(id, now) === zero);
          since += by;
          for (const t of [mine.t1, mine.t2]) if (t.zero !== null) t.zero += by;
          if (reached || counted) {
            up += 1;
            since = is;
          }
          reckon(is, now + by + after);
          s.setClock(by, after);
        };
        for (let step = 0; step < 25; step++) {
          const id = chance(2) ? 't1' : 't2';
          const t = mine[id];
          const now = s.now();
          const what = chance(10);
          if (what === 0) {
            s.engine.dispatch({ type: 'startTimer', timerId: id });
            t.zero ??= now + t.left;
          } else if (what === 1) {
            s.engine.dispatch({ type: 'pauseTimer', timerId: id });
            if (t.zero !== null) t.left = t.zero - now;
            t.zero = null;
          } else if (what === 2) {
            s.engine.dispatch({ type: 'resetTimer', timerId: id });
            t.zero = null;
            t.left = t.whole;
          } else if (what === 3) {
            const by = t.whole >= 60_000 && chance(2) ? -60_000 : 60_000;
            t.whole += by;
            t.left += by;
            if (t.zero !== null) t.zero += by;
            s.set(id, t.whole);
          } else if (what === 4) {
            // The slide already up stays up, from when it came.
            const to = chance(DECK.length);
            if (to !== up) since = now;
            up = to;
            s.engine.dispatch({ type: 'goLive', presentationId: 'deck', slideIndex: up });
          } else if (what === 5 || what === 6) {
            const by = SET_BY[chance(SET_BY.length)] ?? 0;
            setClock(chance(2) ? by : -by, chance(201));
          } else {
            // On to a zero, to the millisecond before or after one, or by a while.
            const zeros = [mine.t1.zero, mine.t2.zero, timeAt(OF_DAY, now)].filter(
              (z) => z !== null && z > now + 1,
            ) as number[];
            const zero = zeros[chance(Math.max(1, zeros.length))];
            pass(zero === undefined || chance(4) === 0 ? now + 1 + chance(70_000) : zero + chance(3) - 1);
          }
          said.push(`${String(what)}${id}@${String(s.now() - TEN)}`);
          expect(s.up(), `seed ${String(seed)}: ${said.join(' ')}`).toEqual([up, since]);
        }
      }
    },
    20_000 + seeds * 50,
  );
});
