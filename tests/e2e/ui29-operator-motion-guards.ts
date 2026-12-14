import { caseRow, measureRun, type CaseWindow, type MotionRecord } from '../../src/shared/motion-measure';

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
