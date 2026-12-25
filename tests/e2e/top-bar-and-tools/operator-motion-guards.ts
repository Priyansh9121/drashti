import {
  caseRow,
  measureRun,
  type CaseWindow,
  type MotionRecord,
} from '../../../src/shared/slides/motion-measure';

export interface QaOperatorEffect {
  target: string;
  running: boolean;
  durationMs: number;
  filter: string;
  backdropFilter: string;
  maskImage: string;
  perspective: string;
  transformIs2D: boolean;
}
export interface QaOperatorMotionObservation {
  choice: 'lively' | 'calm' | 'off';
  prefersReducedMotion: boolean;
  activeTimelines: number;
  activeFrameLoops: number;
  /** General operator UI only; eligible playing transition/LT preview boxes use previewBudgetFaults. */
  webglContexts: number;
  effects: readonly QaOperatorEffect[];
}
export interface QaOperatorFrames {
  name: string;
  record: MotionRecord;
  windows: readonly CaseWindow[];
  periodMs: number;
  setMs: number;
  reduced: boolean;
}

/** Pure test-side guards. Fixtures validate these guards, never claim runtime/performance PASS. */
export function operatorMotionFaults(observation: QaOperatorMotionObservation): string[] {
  const faults: string[] = [];
  const reduced = observation.choice === 'off' || observation.prefersReducedMotion;
  for (const key of ['activeTimelines', 'activeFrameLoops', 'webglContexts'] as const) {
    if (!Number.isSafeInteger(observation[key]) || observation[key] < 0) faults.push(`invalid ${key}`);
  }
  if (observation.webglContexts > 0) faults.push('operator WebGL context');
  if (reduced && observation.activeTimelines > 0) faults.push('Reduced: active timeline');
  if (reduced && observation.activeFrameLoops > 0) faults.push('Reduced: active frame loop');
  for (const effect of observation.effects) {
    if (!Number.isFinite(effect.durationMs) || effect.durationMs < 0)
      faults.push(`${effect.target}: invalid duration`);
    if (reduced && effect.running && effect.durationMs > 0) faults.push('Reduced: running operator effect');
    for (const key of ['filter', 'backdropFilter', 'maskImage', 'perspective'] as const)
      if (effect[key].trim().toLowerCase() !== 'none') faults.push(`${effect.target}: forbidden ${key}`);
    if (!effect.transformIs2D) faults.push(`${effect.target}: operator 3D transform`);
  }
  return faults;
}
export function operatorFrameFaults(sample: QaOperatorFrames): string[] {
  const faults: string[] = [];
  const { frames, changes } = sample.record;
  if (
    frames.length < 2 ||
    frames.some((at, i) => !Number.isFinite(at) || (i > 0 && at <= (frames[i - 1] ?? at))) ||
    changes.some(
      (at, i) =>
        !Number.isSafeInteger(at) || at < 0 || at >= frames.length || (i > 0 && at <= (changes[i - 1] ?? at)),
    )
  )
    faults.push('missing or invalid frame record');
  if (!Number.isFinite(sample.periodMs) || sample.periodMs <= 0) faults.push('invalid measured frame period');
  if (!Number.isFinite(sample.setMs) || sample.setMs < 0) faults.push('invalid approved duration');
  if (sample.windows.length === 0) faults.push('missing case windows');
  if (
    sample.windows.some(
      (window) =>
        !Number.isFinite(window.pressAt) ||
        !Number.isFinite(window.until) ||
        window.until <= window.pressAt ||
        frames.filter((at) => at >= window.pressAt && at < window.until).length < 2,
    )
  )
    faults.push('missing or invalid case window');
  if (faults.length > 0) return faults;
  const runs = sample.windows.map((window) => measureRun(sample.record, window, sample.periodMs));
  if (sample.reduced) {
    if (runs.some((run) => run.moved > 1)) faults.push('Reduced: decorative motion spans multiple frames');
    return faults;
  }
  const row = caseRow(sample.name, sample.setMs, runs, sample.periodMs);
  if (row.seen !== row.runs) faults.push('required motion not observed');
  if (row.late) faults.push('late by existing motion-measure rule');
  if (row.uneven) faults.push('uneven by existing motion-measure rule');
  return faults;
}

/**
 * Whether every run whose required motion was not observed fell in a frameless hole (O91 and O97, the lead's rulings of
 * 18 Dec 2026): the screen drew at most one frame from its press until its approved length had passed, so no frame
 * could show it moving (a motion's first frame draws it where it starts; only a second shows it on its way). CI's
 * virtual Mac's holes after a press (0.4-1.6 s, ALPHA30-DEFERRED "the CI Mac's frameless holes") do that: GA29t's D-01
 * Bold, one frame 33 ms after its press, then none for 1.38 s against its 180 ms. The items spec takes such a run as
 * unjudged there alone. A run with two frames or more inside its length and no motion is not one.
 */
export function unseenOnlyInHoles(sample: QaOperatorFrames): boolean {
  const { frames } = sample.record;
  return sample.windows.every((window) => {
    if (measureRun(sample.record, window, sample.periodMs).delay !== null) return true;
    const inside = frames.filter((at) => at > window.pressAt && at < window.pressAt + sample.setMs);
    return inside.length <= 1;
  });
}

/**
 * Whether a case's frames are enough to judge it (the lead, 16 Dec: a measure that waits for enough frames, not a lower
 * bar): at least two from its press, the last of them past the press by its approved set length, so the frame guard's
 * window (from the press to a frame past the last, operatorFrameFaults) covers the motion. A press never recorded is
 * never filled. The items spec waits for this before its evidence ends, a while at most; then the record is judged as
 * it stands, and fails as before.
 */
export function caseWindowFilled(frames: readonly number[], pressAt: number, setMs: number): boolean {
  const from = frames.filter((at) => at >= pressAt);
  return from.length >= 2 && (from.at(-1) ?? Number.NEGATIVE_INFINITY) >= pressAt + setMs;
}
