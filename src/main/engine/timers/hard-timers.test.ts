import { afterEach, describe, expect, it } from 'vitest';
import {
  audienceTimerShows,
  audienceTimerText,
  lookOf,
} from '../../../shared/messages-and-timers/audience-timer';
import { EngineMirror } from '../../../shared/engine/mirror';
import { PageTime } from '../../../shared/engine/moments';
import type { EngineState } from '../../../shared/engine/state';
import { DEFAULT_TIMER_LOOK } from '../../../shared/messages-and-timers/timer-look';
import type { TimerDefinition } from '../../../shared/messages-and-timers/timers';
import { setWallAhead } from '../../../shared/messages-and-timers/wall-clock';
import { ClockSteps } from './clock-step';
import { MemoryPlaylistSource } from '../show/playlist-source';
import { ShowEngine } from '../show/show-engine';
import { MemorySlideSource } from '../show/slide-source';
import { RecordingTransport } from '../show/testing';

/*
 * A timer on the wall while a volunteer presses everything (alpha.31, the hard clock tests), against a reckoning of
 * the test's own: started, paused, put back, made a minute longer or shorter, taken for another, at chance moments and
 * at the very millisecond of a zero, one before and one after; two that end together; countdowns of 0 and of 1 second,
 * a count-up, one to a time of day; and the computer's clock set on and back between any two of them. What Main has and
 * what a page draws, which knows only what was sent to it, must both say what the sum says.
 */

/** Ten in the morning, wherever this runs, and the time of day one of them counts down to. */
const TEN = new Date(2026, 11, 24, 10, 0).getTime();
const OF_DAY = '11:00';
const MINUTE = 60_000;
/** The whole countdown to a time of day, by the computer's clock: to 11:00 of this day, or none after it. */
const toEleven = (wall: number): number => Math.max(0, new Date(wall).setHours(11, 0, 0, 0) - wall);

function seeded(seed: number): (n: number) => number {
  let a = seed;
  return (n) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

/** "1:02:03", "0:07", "-0:12", written here and not by Drashti. */
function written(ms: number, up: boolean): string {
  const s = up ? Math.floor(ms / 1000) : ms >= 0 ? Math.ceil(ms / 1000) : -Math.floor(-ms / 1000);
  const n = Math.abs(s);
  const two = (x: number) => String(x).padStart(2, '0');
  const [h, m] = [Math.floor(n / 3600), Math.floor((n % 3600) / 60)];
  return `${s < 0 ? '-' : ''}${h > 0 ? `${String(h)}:${two(m)}` : String(m)}:${two(n % 60)}`;
}

interface Sum {
  kind: 'countdown' | 'countup' | 'countdown_to_time';
  length: number;
  over: boolean;
  atZero: 'stay' | 'gone';
  /** Gone before it was last started, and when that was (null: it stands), by the clock nobody sets. */
  gone: number;
  since: number | null;
}
const start = (): Record<string, Sum> => ({
  a: { kind: 'countdown', length: 5000, over: false, atZero: 'gone', gone: 0, since: null },
  b: { kind: 'countdown', length: 5000, over: true, atZero: 'stay', gone: 0, since: null },
  c: { kind: 'countup', length: 0, over: true, atZero: 'stay', gone: 0, since: null },
  d: { kind: 'countdown_to_time', length: 0, over: false, atZero: 'stay', gone: 0, since: null },
  e: { kind: 'countdown', length: 0, over: false, atZero: 'stay', gone: 0, since: null },
});

function show(sums: Record<string, Sum>) {
  let steady = 0;
  let set = TEN;
  const wall = () => steady + set;
  const steps = new ClockSteps(wall, () => steady);
  const waiting: { at: number; run: () => void }[] = [];
  const transport = new RecordingTransport();
  const engine = new ShowEngine(new MemorySlideSource(), transport, wall, new MemoryPlaylistSource(), {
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
  const define = () => {
    engine.setTimers(
      Object.entries(sums).map(([id, s]): TimerDefinition => ({
        id,
        name: `Placeholder ${id}`,
        kind: s.kind,
        durationMs: s.length,
        targetTime: s.kind === 'countdown_to_time' ? OF_DAY : null,
        allowsOverrun: s.over,
        look: { ...DEFAULT_TIMER_LOOK, atZero: s.atZero },
      })),
    );
  };
  define();
  const mirror = new EngineMirror();
  const time = new PageTime();
  mirror.apply(structuredClone(engine.snapshot()));
  let read = transport.messages.length;
  const page = (): EngineState => {
    for (; read < transport.messages.length; read++) {
      const message = transport.messages[read];
      if (message) mirror.apply(structuredClone(message));
    }
    if (!mirror.state) throw new Error('No show on the page');
    return time.of(mirror.state, mirror.clockSet);
  };
  return {
    engine,
    define,
    page,
    ahead: () => mirror.clockSet,
    wall,
    steady: () => steady,
    setClock: (by: number) => {
      set += by;
      engine.lookAtClock();
    },
    pass: (ms: number) => {
      const to = steady + ms;
      for (;;) {
        const due = waiting.filter((j) => j.at <= to).sort((x, y) => x.at - y.at)[0];
        if (!due) break;
        waiting.splice(waiting.indexOf(due), 1);
        steady = Math.max(steady, due.at);
        due.run();
      }
      steady = to;
    },
  };
}

/** What stands on the wall in `state` at `now`: the time, or nothing. */
function onTheWall(state: EngineState, now: number): string {
  const up = state.layers.timer;
  const t = up && state.timers.find((x) => x.id === up.timerId);
  if (!t || audienceTimerShows(lookOf(t), t, now) !== 'time') return 'nothing';
  return audienceTimerText(lookOf(t), t, now, null);
}

describe('a timer on the wall, pressed at every moment', () => {
  afterEach(() => {
    setWallAhead(0);
  });

  const seeds = Number(process.env['A31_SEEDS'] ?? 300);
  it(
    `says what the sum says, in ${String(seeds)} shows made by chance`,
    () => {
      let looked = 0;
      let atZeros = 0;
      for (let seed = 1; seed <= seeds; seed++) {
        const pick = seeded(seed);
        const sums = start();
        const s = show(sums);
        const ids = Object.keys(sums);
        const said: string[] = [];
        let up: string | null = null;
        /** It went by itself at its zero, or stood at it: whether it is on the wall is not asked until shown again. */
        let went = false;
        const goneBy = (x: Sum) => x.gone + (x.since === null ? 0 : s.steady() - x.since);
        const left = (x: Sum) => (x.kind === 'countdown_to_time' ? toEleven(s.wall()) : x.length - goneBy(x));
        const check = () => {
          const x = up === null ? undefined : sums[up];
          if (x?.atZero === 'gone' && left(x) <= 0) went = true;
          let wanted = 'nothing';
          if (x && !went) {
            const ms = x.kind === 'countup' ? goneBy(x) : left(x);
            wanted = written(x.over ? ms : Math.max(0, ms), x.kind === 'countup');
          }
          const what = `seed ${String(seed)}: ${said.join(', ')}`;
          const main = onTheWall(s.engine.current, s.wall());
          const page = s.page();
          setWallAhead(s.ahead());
          const drawn = onTheWall(page, s.wall() - s.ahead());
          setWallAhead(0);
          expect(drawn, `a page, not as Main: ${what}`).toBe(main);
          // Taken for gone at its zero and put back or made longer since: up again or not, as Main says.
          if (x && went && left(x) > 0) return;
          expect(main, what).toBe(wanted);
          looked += 1;
          if (x?.kind === 'countdown' && Math.abs(left(x)) <= 1) atZeros += 1;
        };
        const send = (type: 'startTimer' | 'pauseTimer' | 'resetTimer' | 'showAudienceTimer', id: string) => {
          said.push(`${type} ${id}`);
          expect(s.engine.dispatch({ type, timerId: id })).toMatchObject({ ok: true });
        };
        for (let i = 0; i < 60; i++) {
          const id = ids[pick(ids.length)] ?? 'a';
          const x = sums[id];
          if (!x) continue;
          switch (pick(8)) {
            case 0:
            case 1:
              send('startTimer', id);
              x.since ??= s.steady();
              break;
            case 2:
              send('pauseTimer', id);
              x.gone = goneBy(x);
              x.since = null;
              break;
            case 3:
              if (pick(3) > 0) break;
              send('resetTimer', id);
              x.gone = 0;
              x.since = null;
              break;
            case 4: {
              send('showAudienceTimer', id);
              // The same one up stays as it is; one that went by itself is off, and comes up again.
              up = id;
              went = false;
              break;
            }
            case 5: {
              if (x.kind !== 'countdown') break;
              const lengths = [x.length + MINUTE, x.length - MINUTE, 0, 1000, 5000, 59_000, 3_600_000];
              x.length = Math.max(0, lengths[pick(lengths.length)] ?? 0);
              said.push(`${id} of ${String(x.length)}`);
              s.define();
              break;
            }
            case 6:
              if (pick(3) === 0) {
                const by = ([2500, 45, 90, 1440, 5_260_320][pick(5)] ?? 0) * (pick(2) ? 1 : -1);
                const ms = Math.abs(by) === 2500 ? by : by * MINUTE;
                // Never more than ten years from the right time.
                const back = Math.abs(s.wall() + ms - s.steady() - TEN) > 3653 * 1440 * MINUTE ? -ms : ms;
                said.push(`clock ${String(back)}`);
                s.setClock(back);
              }
              break;
            default:
          }
          check();
          // On to the very moment of a zero, one before or after it, or anywhere.
          const zeros = Object.values(sums)
            .filter((y) => y.kind === 'countdown' && y.since !== null)
            .map(left)
            .filter((ms) => ms > 0);
          const zero = zeros[pick(Math.max(1, zeros.length))];
          const ms =
            pick(3) > 0 && zero !== undefined ? Math.max(0, zero - 1 + pick(3)) : pick(4) * pick(1700);
          said.push(`${String(ms)} ms`);
          s.pass(ms);
          check();
        }
      }
      expect(looked).toBeGreaterThan(seeds * 80);
      expect(atZeros, 'moments at a zero').toBeGreaterThan(seeds * 2);
    },
    20_000 + seeds * 50,
  );
});
