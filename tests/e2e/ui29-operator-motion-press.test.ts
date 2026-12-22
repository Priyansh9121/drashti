import { describe, expect, it } from 'vitest';
import { caseWindowFilled, operatorFrameFaults, type QaOperatorFrames } from './ui29-operator-motion-guards';
import type { NativeCall, NativeEvidence } from './ui29-operator-motion-native';
import { casePressAt, ownCalls, type CasePress } from './ui29-operator-motion-press';

const call = (over: Partial<NativeCall>): NativeCall => ({
  paintKind: null,
  beside: false,
  protected: false,
  properties: ['transform'],
  finals: {},
  durationMs: 120,
  delayMs: 0,
  easing: null,
  hostTestId: null,
  hostRole: null,
  hostId: 'h1',
  hostKey: 1,
  own: true,
  watched: true,
  connected: true,
  status: 'finished',
  opened: false,
  startedAt: 0,
  endedAt: null,
  owner: null,
  ...over,
});
type PressEvidence = Pick<NativeEvidence, 'frames' | 'presses' | 'calls'>;
/** The guard's window as the case loop makes it: from the press to two periods past the last frame (guardFaults). */
const sample = (e: PressEvidence, pressAt: number, periodMs: number, setMs: number, changes: number[] = []) =>
  ({
    name: 'replay',
    record: { frames: e.frames, changes },
    windows: [{ pressAt, until: (e.frames.at(-1) ?? Number.NaN) + 2 * periodMs }],
    periodMs,
    setMs,
    reduced: false,
  }) satisfies QaOperatorFrames;
/** Frames on a steady period from `from` (ms, relative) to at least `to`. */
const steady = (from: number, to: number, periodMs: number) =>
  Array.from({ length: Math.ceil((to - from) / periodMs) + 1 }, (_, i) => from + i * periodMs);
/** The press the old wait took for a state-started motion: no 'state' press yet, so the first frame. */
const oldPressAt = (c: CasePress, e: PressEvidence) =>
  e.presses.find((press) => press.type === c.pressType)?.at ?? e.frames[0] ?? Number.NaN;

const M1_10: CasePress = { pressType: 'state' };
const D_02: CasePress = { pressType: 'state' };

/*
 * Replays of the records that failed "missing or invalid case window" (the lead, 16 Dec): a state-started motion whose own
 * start came after the frame record stopped. The old wait took the first frame as the press, so it was filled at once
 * and the evidence ended before the motion; the case loop then took the motion's own start as the press, past the
 * window's end. The wait now takes the press the case loop takes, so it waits for frames past the motion's start.
 */
describe('the frame wait waits from a state-started motion’s own start', () => {
  /*
   * GitHub's Windows runner, j3w (run 49744976158, job 153252260252, tree 5f6a59614e), M1-10 Bold, both tries: frames
   * every 15.6 ms that stop before the roll's own start; set length 120 ms. In ms from each record's first frame.
   */
  const J3W = [
    {
      t0: 1797408866111,
      frames: [
        0, 15.6, 31.2, 46.9, 62.5, 78.1, 93.7, 109.4, 125, 140.6, 156.3, 171.9, 187.5, 203.1, 218.7, 234.4,
        250, 265.6, 281.2, 296.9, 312.5, 328.1, 343.7, 359.4, 375, 390.6, 406.2, 421.9, 437.5, 453.2, 468.7,
        484.3, 500, 515.6, 531.2, 546.9, 562.5, 578.1,
      ],
      rollAt: 1043.4,
      logged: { pressAt: 1797408867154.4, until: 1797408866720.3003 },
    },
    {
      t0: 1797408879079.9001,
      frames: [
        0, 15.6, 31.2, 46.9, 62.4, 78.1, 93.7, 109.3, 125, 140.6, 156.2, 171.8, 187.4, 203, 218.7, 234.3,
        249.9, 265.6, 281.2, 296.9, 312.4, 328.1, 343.7, 359.3, 374.9, 390.6, 406.2, 421.8, 437.4, 453.1,
        468.7, 484.3, 499.9, 515.6, 531.2, 546.8, 562.5, 578, 593.7, 609.3, 624.9, 640.6, 656.2, 671.8, 687.5,
        703.1,
      ],
      rollAt: 1096.2,
      logged: { pressAt: 1797408880176.1, until: 1797408879814.2002 },
    },
  ];
  const PERIOD = 15.60009765625;
  const SET = 120;

  for (const [i, j] of J3W.entries()) {
    const frames = j.frames.map((at) => j.t0 + at);
    const roll = call({ paintKind: 'digit', startedAt: j.t0 + j.rollAt });
    const e: PressEvidence = {
      frames,
      presses: [],
      calls: [roll, call({ paintKind: 'digit', hostKey: 2, startedAt: j.t0 + j.rollAt + 1 })],
    };

    it(`j3w M1-10 Bold try ${String(i + 1)}: the old wait was filled at once and gave the window j3w logged`, () => {
      expect(frames).toHaveLength(i === 0 ? 38 : 46);
      expect(caseWindowFilled(frames, oldPressAt(M1_10, e), SET)).toBe(true);
      const s = sample(e, j.t0 + j.rollAt, PERIOD, SET);
      expect(s.windows[0]?.pressAt).toBeCloseTo(j.logged.pressAt, 1);
      expect(s.windows[0]?.until).toBeCloseTo(j.logged.until, 0);
      expect(j.logged.pressAt - j.logged.until).toBeGreaterThan(360);
      expect(operatorFrameFaults(s)).toContain('missing or invalid case window');
    });

    it(`j3w M1-10 Bold try ${String(i + 1)}: the wait takes the roll's own start, so it is not filled yet`, () => {
      expect(casePressAt(M1_10, e)).toBe(j.t0 + j.rollAt);
      expect(caseWindowFilled(frames, casePressAt(M1_10, e), SET)).toBe(false);
    });

    it(`j3w M1-10 Bold try ${String(i + 1)}: frames past the roll fill it, and its window is valid`, () => {
      const pressAt = casePressAt(M1_10, e);
      const back = steady(j.rollAt + 3, j.rollAt + 3 + SET, PERIOD).map((at) => j.t0 + at);
      const short = { ...e, frames: [...frames, ...back.slice(0, 4)] };
      expect(caseWindowFilled(short.frames, pressAt, SET)).toBe(false);
      const after = { ...e, frames: [...frames, ...back] };
      expect(caseWindowFilled(after.frames, pressAt, SET)).toBe(true);
      const moved = back.map((_, k) => frames.length + k).slice(0, 6);
      const faults = operatorFrameFaults(sample(after, pressAt, PERIOD, SET, moved));
      expect(faults).not.toContain('missing or invalid case window');
      expect(faults).not.toContain('missing or invalid frame record');
    });
  }

  /*
   * GitHub's Mac runner, reh1 mac-R12 (job 153213423943), D-02 Bold held, three tries: the record stopped 221, 269 and
   * 666 ms in; the sweep started 975, 1013 and 1150 ms in; set length 480 ms. In ms from each record's first frame.
   * R12 ran before the frame wait: from the first frame, a wait is filled by frames 480 ms in (try 3's record already
   * was), all before the sweep, so the window still ends before the sweep's start.
   */
  const R12 = [
    {
      t0: 1797405636453.7,
      period: 31.5,
      frames: [0, 16, 35.6, 118.8, 150.3, 187.4, 220.7],
      sweepAt: 975,
      until: 283.7,
    },
    {
      t0: 1797405647837,
      period: 18.5,
      frames: [0, 16.8, 35.3, 50.2, 66.6, 86.4, 166.7, 217.8, 269.4],
      sweepAt: 1013,
      until: 306.4,
    },
    {
      t0: 1797405660353.7,
      period: 17.199951171875,
      frames: [
        0, 16.2, 33.4, 50.5, 67.9, 83.2, 100.4, 250.3, 433.3, 467.1, 482.3, 499.4, 516.8, 616.4, 665.7,
      ],
      sweepAt: 1150,
      until: 700.1,
    },
  ];
  for (const [i, r] of R12.entries()) {
    const frames = r.frames.map((at) => r.t0 + at);
    const e: PressEvidence = {
      frames,
      presses: [],
      calls: [call({ paintKind: 'band', startedAt: r.t0 + r.sweepAt })],
    };

    it(`R12 D-02 Bold held, try ${String(i + 1)}: frames before the sweep filled the old wait, not the new one`, () => {
      const last = r.frames.at(-1) ?? 0;
      const on = last >= 480 ? [] : steady(last + r.period, 480, r.period).map((at) => r.t0 + at);
      const early = [...frames, ...on];
      expect((early.at(-1) ?? Number.NaN) - r.t0).toBeLessThan(r.sweepAt);
      expect(caseWindowFilled(early, oldPressAt(D_02, e), 480)).toBe(true);
      expect(caseWindowFilled(early, casePressAt(D_02, e), 480)).toBe(false);
      expect(caseWindowFilled(frames, oldPressAt(D_02, e), 480)).toBe(i === 2);
      const s = sample(e, r.t0 + r.sweepAt, r.period, 480);
      expect(s.windows[0]?.until).toBeCloseTo(r.t0 + r.until, 0);
      expect(operatorFrameFaults(s)).toContain('missing or invalid case window');
      expect(casePressAt(D_02, e)).toBe(r.t0 + r.sweepAt);
      expect(caseWindowFilled(frames, casePressAt(D_02, e), 480)).toBe(false);
      const back = steady(r.sweepAt + 5, r.sweepAt + 5 + 480, r.period).map((at) => r.t0 + at);
      expect(caseWindowFilled([...frames, ...back], casePressAt(D_02, e), 480)).toBe(true);
    });
  }
});

describe('a case’s press, unchanged for every other case', () => {
  const frames = [1000, 1017, 1033, 1050];

  it('a press event’s case takes its press event, whatever its own calls', () => {
    const e: PressEvidence = {
      frames,
      presses: [{ type: 'pointerdown', at: 1020 }],
      calls: [call({ startedAt: 1040 })],
    };
    expect(casePressAt({ pressType: 'pointerdown' }, e)).toBe(1020);
  });

  it('a press never recorded, and a state-started motion with no own call (a roll refused, Reduced), take the first frame', () => {
    expect(casePressAt({ pressType: 'pointerdown' }, { frames, presses: [], calls: [] })).toBe(1000);
    const notOwn = call({ own: false, startedAt: 1040 });
    expect(casePressAt({ pressType: 'state' }, { frames, presses: [], calls: [notOwn] })).toBe(1000);
    expect(casePressAt({ pressType: 'state' }, { frames: [], presses: [], calls: [] })).toBeNaN();
  });

  it('a state-started motion takes its first own call of its own paint kinds', () => {
    const calls = [
      call({ own: false, startedAt: 1005 }),
      call({ paintKind: 'digit', startedAt: 1010 }),
      call({ paintKind: 'band', startedAt: 1030 }),
    ];
    expect(casePressAt({ pressType: 'state' }, { frames, presses: [], calls })).toBe(1010);
    expect(casePressAt({ pressType: 'state', kinds: ['band'] }, { frames, presses: [], calls })).toBe(1030);
    expect(ownCalls({ pressType: 'state', kinds: ['band'] }, calls).map((c) => c.startedAt)).toEqual([1030]);
  });
});
