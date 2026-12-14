import { describe, expect, it } from 'vitest';
import {
  operatorFrameFaults,
  operatorMotionFaults,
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
