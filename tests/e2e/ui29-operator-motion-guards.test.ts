import { describe, expect, it } from 'vitest';
import {
  caseWindowFilled,
  operatorFrameFaults,
  operatorMotionFaults,
  unseenOnlyInHoles,
  type QaOperatorEffect,
  type QaOperatorFrames,
  type QaOperatorMotionObservation,
} from './ui29-operator-motion-guards';

const flat = (): QaOperatorEffect => ({
  target: 'original tool panel',
  running: false,
  durationMs: 0,
  filter: 'none',
  backdropFilter: 'none',
  maskImage: 'none',
  perspective: 'none',
  transformIs2D: true,
});
const observation = (): QaOperatorMotionObservation => ({
  choice: 'calm',
  prefersReducedMotion: false,
  activeTimelines: 0,
  activeFrameLoops: 0,
  webglContexts: 0,
  effects: [flat()],
});
const frames = (): QaOperatorFrames => ({
  name: 'approved original tool opening',
  record: { frames: [0, 16, 32, 48, 64, 80, 96, 112], changes: [1, 2, 3, 4, 5] },
  windows: [{ pressAt: 16, until: 112 }],
  periodMs: 16,
  setMs: 80,
  reduced: false,
});

describe('operator Reduced NONE and lightweight effect guards', () => {
  it('accepts flat, idle original controls', () => {
    expect(operatorMotionFaults(observation())).toEqual([]);
  });
  it.each(['off', 'system'] as const)('Reduced %s rejects WAAPI, JS timelines and frame loops', (how) => {
    const s = observation();
    if (how === 'off') s.choice = 'off';
    else s.prefersReducedMotion = true;
    s.activeTimelines = 1;
    s.activeFrameLoops = 1;
    s.effects = [{ ...flat(), running: true, durationMs: 200 }];
    const faults = operatorMotionFaults(s);
    expect(faults).toContain('Reduced: running operator effect');
    expect(faults).toContain('Reduced: active timeline');
    expect(faults).toContain('Reduced: active frame loop');
  });
  it.each(['filter', 'backdropFilter', 'maskImage', 'perspective'] as const)(
    'rejects forbidden %s on the operator',
    (key) => {
      const s = observation();
      s.effects = [{ ...flat(), [key]: key === 'perspective' ? '800px' : 'blur(4px)' }];
      expect(operatorMotionFaults(s)).toContain(`original tool panel: forbidden ${key}`);
    },
  );
  it('rejects operator WebGL and 3D transforms in every comfort mode', () => {
    for (const choice of ['lively', 'calm', 'off'] as const) {
      const s = observation();
      s.choice = choice;
      s.webglContexts = 1;
      s.effects = [{ ...flat(), transformIs2D: false }];
      expect(operatorMotionFaults(s)).toContain('operator WebGL context');
      expect(operatorMotionFaults(s)).toContain('original tool panel: operator 3D transform');
    }
  });
  it('accepts an instantaneous final-state commit in Reduced without effect work', () => {
    const s = observation();
    s.choice = 'off';
    expect(operatorMotionFaults(s)).toEqual([]);
  });
  it('refuses malformed counters and effect observations', () => {
    const s = observation();
    s.activeFrameLoops = Number.NaN;
    s.effects = [{ ...flat(), durationMs: Infinity }];
    expect(operatorMotionFaults(s)).toContain('invalid activeFrameLoops');
    expect(operatorMotionFaults(s)).toContain('original tool panel: invalid duration');
  });
});

describe('operator frame budget uses the existing motion-measure verdicts', () => {
  it('accepts real-shaped evenly spaced observations, without inventing a frame threshold', () => {
    expect(operatorFrameFaults(frames())).toEqual([]);
  });
  it('rejects empty/missing observations instead of returning runtime PASS', () => {
    const s = frames();
    s.record = { frames: [], changes: [] };
    expect(operatorFrameFaults(s)).toContain('missing or invalid frame record');
    s.record = frames().record;
    s.windows = [];
    expect(operatorFrameFaults(s)).toContain('missing case windows');
  });
  it('takes an unseen motion as in a frameless hole only when at most one frame came over its whole length (O91, O97)', () => {
    const s = frames();
    expect(unseenOnlyInHoles(s), 'seen: no hole asked').toBe(true);
    // Pressed at 16, its 80 ms set length: no frame until 96 (16 + 80) and none moved: a hole over all of it.
    s.record = { frames: [0, 16, 96, 112], changes: [] };
    expect(operatorFrameFaults(s)).toContain('required motion not observed');
    expect(unseenOnlyInHoles(s)).toBe(true);
    // One frame inside its length (at 49), then none until past it: that frame draws the motion where it starts, and no
    // second one could show it on its way (O97, GA29t's D-01 Bold): a hole.
    s.record = { frames: [0, 16, 49, 112], changes: [] };
    expect(operatorFrameFaults(s)).toContain('required motion not observed');
    expect(unseenOnlyInHoles(s)).toBe(true);
    // Two frames inside its length (at 49 and 95) that show no motion: not a hole, so the fault stands everywhere.
    s.record = { frames: [0, 16, 49, 95, 112], changes: [] };
    expect(unseenOnlyInHoles(s)).toBe(false);
    // Frames all through its length and none moved: not a hole.
    s.record = { ...frames().record, changes: [] };
    expect(unseenOnlyInHoles(s)).toBe(false);
  });
  it('rejects an action whose required effect was never observed', () => {
    const s = frames();
    s.record = { ...s.record, changes: [] };
    expect(operatorFrameFaults(s)).toContain('required motion not observed');
  });
  it('uses the retained one-frame-plus16ms start allowance exactly', () => {
    const s = frames();
    s.record = { ...s.record, changes: [4, 5, 6] };
    expect(operatorFrameFaults(s)).toContain('late by existing motion-measure rule');
  });
  it('rejects an interval over the retained two-period maximum', () => {
    const s = frames();
    s.record = { frames: [0, 16, 32, 80, 96, 112], changes: [1, 2, 3, 4] };
    expect(operatorFrameFaults(s)).toContain('uneven by existing motion-measure rule');
  });
  it('accepts at most one instantaneous Reduced commit and rejects animated frames', () => {
    const s = frames();
    s.reduced = true;
    s.record = { ...s.record, changes: [1] };
    expect(operatorFrameFaults(s)).toEqual([]);
    s.record = frames().record;
    expect(operatorFrameFaults(s)).toContain('Reduced: decorative motion spans multiple frames');
  });
  it('refuses invalid period, unsorted frames and out-of-range changes', () => {
    const s = frames();
    s.periodMs = 0;
    expect(operatorFrameFaults(s)).toContain('invalid measured frame period');
    s.periodMs = 16;
    s.record = { frames: [0, 32, 16], changes: [8] };
    expect(operatorFrameFaults(s)).toContain('missing or invalid frame record');
  });
});

/*
 * Enough frames to judge a case (the lead, 16 Dec): a runner that draws no frame for a while is waited for, and the bar
 * is unchanged. The records are GitHub's Mac runner's, round A3 (job 153118750830), in ms from each press.
 */
describe('a case window filled before it is judged', () => {
  const at = (...ms: number[]) => ms.map((m) => 5000 + m);
  const press = 5000;

  it('M1-07, 160 ms: one frame from its press, 228 ms on, is not enough', () => {
    expect(caseWindowFilled(at(-92, -74, -38, -23, -6, 228), press, 160)).toBe(false);
  });

  it('M1-08, 260 ms: the record ending 2 ms after its press is not enough', () => {
    expect(caseWindowFilled(at(-31, -14, 2), press, 260)).toBe(false);
  });

  it('two frames from the press that stop short of the set length are not enough', () => {
    expect(caseWindowFilled(at(0, 17, 33), press, 160)).toBe(false);
  });

  it('the frames drawn once the runner draws again fill it', () => {
    expect(caseWindowFilled(at(-92, -74, -38, -23, -6, 228, 245), press, 160)).toBe(true);
    expect(caseWindowFilled(at(-31, -14, 2, 280), press, 260)).toBe(true);
  });

  it('the same cases’ passing tries were filled as they ended', () => {
    const steady = (from: number, to: number) =>
      Array.from({ length: (to - from) / 17 + 1 }, (_, i) => from + i * 17);
    expect(caseWindowFilled(at(-79, -29, -14, ...steady(2, 404)), press, 160)).toBe(true);
    expect(caseWindowFilled(at(-53, -22, ...steady(26, 410)), press, 260)).toBe(true);
  });

  it('a press never recorded is never filled, so the wait runs to its limit', () => {
    expect(caseWindowFilled(at(0, 17, 300), Number.NaN, 160)).toBe(false);
    expect(caseWindowFilled([], press, 0)).toBe(false);
  });

  it('the bar is unchanged: a record judged as it stands past the wait fails as before', () => {
    const s = frames();
    s.record = { frames: at(-92, -74, -38, -23, -6, 228), changes: [4] };
    s.windows = [{ pressAt: press, until: 5000 + 228 + 2 * 17.5 }];
    s.periodMs = 17.5;
    s.setMs = 160;
    expect(operatorFrameFaults(s)).toContain('missing or invalid case window');
  });
});
