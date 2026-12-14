export interface QaOperatorBudget {
  /** Peak concurrent counts across the full observed interaction; never just the final idle snapshot. */
  transientTargets: number;
  ambientTargets: number;
  staggerMembers: number;
  staggerGroupMs: number;
  protectedMovingTargets: number;
  movingHitBoxes: number;
  nonPaintTargets: number;
  startsBeforeSettle: number;
  startsInShowQuietWindow: number;
  hiddenOrOffscreenInstances: number;
  unmountedInstances: number;
  reducedFactoriesStarted: number;
  reducedTracksCreated: number;
  reducedRafsScheduled: number;
  pointerStartsWithoutFineHover: number;
  pointerStartsFromKeyboard: number;
  persistentWillChanges: number;
  calmOrGpuFallbackAmbientTargets: number;
  transients: readonly {
    durationMs: number;
    durationToken: string;
    spring: string | null;
    overshootPercent: number;
  }[];
}
export interface QaPreviewBudget {
  playingPreviewContexts: number;
  contextsOutsideEligibleBox: number;
  undisposedClosedPreviewContexts: number;
  gpuReady: boolean;
}
/** Binding DIRECTION.md counters from actual lifecycle observations; never infer missing counts as zero. */
export function operatorBudgetFaults(sample: QaOperatorBudget): string[] {
  const faults: string[] = [];
  const limits = { transientTargets: 3, ambientTargets: 1, staggerMembers: 6, staggerGroupMs: 345 } as const;
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
    if (
      !Number.isFinite(sample[key]) ||
      sample[key] < 0 ||
      (key !== 'staggerGroupMs' && !Number.isSafeInteger(sample[key]))
    )
      faults.push(`invalid: ${key}`);
    else if (sample[key] > limits[key]) faults.push(`budget exceeded: ${key}`);
  }
  for (const key of [
    'protectedMovingTargets',
    'movingHitBoxes',
    'nonPaintTargets',
    'startsBeforeSettle',
    'startsInShowQuietWindow',
    'hiddenOrOffscreenInstances',
    'unmountedInstances',
    'reducedFactoriesStarted',
    'reducedTracksCreated',
    'reducedRafsScheduled',
    'pointerStartsWithoutFineHover',
    'pointerStartsFromKeyboard',
    'persistentWillChanges',
    'calmOrGpuFallbackAmbientTargets',
  ] as const) {
    if (!Number.isSafeInteger(sample[key]) || sample[key] < 0) faults.push(`invalid: ${key}`);
    else if (sample[key] > 0) faults.push(`forbidden: ${key}`);
  }
  for (const effect of sample.transients) {
    const maximum =
      effect.durationToken === '--dur-step' || effect.durationToken === '--dur-sweep' ? 320 : 240;
    if (!Number.isFinite(effect.durationMs) || effect.durationMs < 0)
      faults.push('invalid transient duration');
    else if (effect.durationMs > maximum) faults.push('transient duration exceeds its token allowance');
    if (effect.spring !== null && effect.spring !== 'spring-snappy')
      faults.push('unapproved operator spring');
    if (!Number.isFinite(effect.overshootPercent) || effect.overshootPercent < 0)
      faults.push('invalid operator spring overshoot');
    else if (effect.overshootPercent > 2) faults.push('operator spring overshoot exceeds2percent');
  }
  return faults;
}
/** Only an actively playing transition/LT preview box is eligible; general operator UI is never eligible. */
export function previewBudgetFaults(sample: QaPreviewBudget): string[] {
  const faults: string[] = [];
  for (const key of [
    'playingPreviewContexts',
    'contextsOutsideEligibleBox',
    'undisposedClosedPreviewContexts',
  ] as const)
    if (!Number.isSafeInteger(sample[key]) || sample[key] < 0) faults.push(`invalid: ${key}`);
  if (sample.playingPreviewContexts > 1) faults.push('more than one playing preview');
  if (sample.contextsOutsideEligibleBox > 0)
    faults.push('three context outside eligible transition/LT preview');
  if (sample.undisposedClosedPreviewContexts > 0) faults.push('closed preview context not disposed');
  if (!sample.gpuReady && sample.playingPreviewContexts > 0) faults.push('preview three context without GPU');
  return faults;
}
