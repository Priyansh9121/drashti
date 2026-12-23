import { describe, expect, it } from 'vitest';
import type { RenderSlide } from '../../shared/model';
import { timerElement, type TimerLook } from '../../shared/timer-slides';
import type { TimerDefinition } from '../../shared/timers';
import { MemoryPlaylistSource } from './playlist-source';
import { ShowEngine } from './show-engine';
import { MemorySlideSource } from './slide-source';
import { RecordingTransport, textSlide } from './testing';

/*
 * Slides that go on by themselves at their countdowns' zero, against a second reckoning made here (alpha.31, the hard
 * clock tests): two countdowns on one slide, ending together or a millisecond apart, of 0 seconds and of 1, paused,
 * started again, put back and made a minute longer or shorter in their last second and at the very moment of zero.
 */

const LOOK: TimerLook = { fontFamily: null, fontSize: 80, fontWeight: 500, color: '#fde68a', shadow: true };
const FRAME = { x: 0, y: 0, width: 1920, height: 1080 };
/** The deck: the countdowns on each slide that bring the next one on. */
const DECK: string[][] = [['t1', 't2'], ['t2'], ['t1'], [], ['t2', 't1'], ['t1', 't2'], []];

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
  let clock = 1_700_000_000_000;
  const waiting: { at: number; run: () => void }[] = [];
  const engine = new ShowEngine(slides, new RecordingTransport(), () => clock, new MemoryPlaylistSource(), {
    schedule: (delay, run) => {
      const job = { at: clock + delay, run };
      waiting.push(job);
      return () => {
        const at = waiting.indexOf(job);
        if (at >= 0) waiting.splice(at, 1);
      };
    },
  });
  const set = () => {
    engine.setTimers(
      Object.entries(durations).map(([id, durationMs]): TimerDefinition => ({
        id,
        name: `Placeholder ${id}`,
        kind: 'countdown',
        durationMs,
        targetTime: null,
        allowsOverrun: true,
      })),
    );
  };
  set();
  return {
    engine,
    now: () => clock,
    set: (id: string, durationMs: number) => {
      durations[id] = durationMs;
      set();
    },
    until: (to: number) => {
      for (;;) {
        const due = waiting.filter((j) => j.at <= to).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        waiting.splice(waiting.indexOf(due), 1);
        clock = Math.max(clock, due.at);
        due.run();
      }
      clock = to;
    },
    /** The next slide's number and when it went up. */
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

  const seeds = Number(process.env['A31_SEEDS'] ?? '300');
  it(`goes on just when a countdown on the slide up comes to zero, in ${String(seeds)} shows made by chance`, () => {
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
      /** Time passes: each zero on the way that is on the slide up brings the next on, once. */
      const pass = (to: number) => {
        const from = s.now();
        s.until(to);
        for (let at = from; ;) {
          const next = Math.min(
            ...(DECK[up] ?? []).map((id) => mine[id as 't1' | 't2'].zero ?? Infinity).filter((z) => z > at),
          );
          if (next > to || up === DECK.length - 1) break;
          up += 1;
          since = at = next;
        }
      };
      for (let step = 0; step < 25; step++) {
        const id = chance(2) ? 't1' : 't2';
        const t = mine[id];
        const now = s.now();
        const what = chance(8);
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
        } else {
          // On to a zero, to the millisecond before or after one, or by a while.
          const zeros = [mine.t1.zero, mine.t2.zero].filter((z) => z !== null && z > now + 1) as number[];
          const zero = zeros[chance(Math.max(1, zeros.length))];
          pass(zero === undefined || chance(4) === 0 ? now + 1 + chance(70_000) : zero + chance(3) - 1);
        }
        said.push(`${String(what)}${id}@${String(s.now() - 1_700_000_000_000)}`);
        expect(s.up(), `seed ${String(seed)}: ${said.join(' ')}`).toEqual([up, since]);
      }
    }
  });
});
