import { describe, expect, it } from 'vitest';
import { operatorBudgetFaults, previewBudgetFaults, type QaOperatorBudget } from './ui29-operator-budget';
const sample = (): QaOperatorBudget => ({
  transientTargets: 3,
  ambientTargets: 1,
  staggerMembers: 6,
  staggerGroupMs: 345,
  protectedMovingTargets: 0,
  movingHitBoxes: 0,
  nonPaintTargets: 0,
  startsBeforeSettle: 0,
  startsInShowQuietWindow: 0,
  hiddenOrOffscreenInstances: 0,
  unmountedInstances: 0,
  reducedFactoriesStarted: 0,
  reducedTracksCreated: 0,
  reducedRafsScheduled: 0,
  pointerStartsWithoutFineHover: 0,
  pointerStartsFromKeyboard: 0,
  persistentWillChanges: 0,
  calmOrGpuFallbackAmbientTargets: 0,
  transients: [{ durationMs: 240, durationToken: '--dur-panel', spring: null, overshootPercent: 0 }],
});
describe('binding operator DIRECTION budgets, without runtime PASS from fixtures', () => {
  it('accepts the adopted upper bounds exactly', () => {
    expect(operatorBudgetFaults(sample())).toEqual([]);
  });
  it.each([
    ['transientTargets', 4],
    ['ambientTargets', 2],
    ['staggerMembers', 7],
    ['staggerGroupMs', 346],
  ] as const)('rejects %s overflow', (key, value) => {
    const s = sample();
    s[key] = value;
    expect(operatorBudgetFaults(s)).toContain(`budget exceeded: ${key}`);
  });
  it.each([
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
  ] as const)('rejects forbidden %s', (key) => {
    const s = sample();
    s[key] = 1;
    expect(operatorBudgetFaults(s)).toContain(`forbidden: ${key}`);
  });
  it('rejects missing/malformed observations, never defaults them to zero', () => {
    const s = sample();
    s.transientTargets = NaN;
    expect(operatorBudgetFaults(s)).toContain('invalid: transientTargets');
  });
  it('permits320ms only for the exact existing step/sweep tokens', () => {
    for (const token of ['--dur-step', '--dur-sweep']) {
      const s = sample();
      s.transients = [{ durationMs: 320, durationToken: token, spring: null, overshootPercent: 0 }];
      expect(operatorBudgetFaults(s)).toEqual([]);
    }
    const s = sample();
    s.transients = [{ durationMs: 241, durationToken: '--dur-panel', spring: null, overshootPercent: 0 }];
    expect(operatorBudgetFaults(s)).toContain('transient duration exceeds its token allowance');
  });
  it('requires the sole operator spring and at most2percent overshoot', () => {
    const s = sample();
    s.transients = [
      { durationMs: 180, durationToken: '--dur-move', spring: 'spring-soft', overshootPercent: 3 },
    ];
    const faults = operatorBudgetFaults(s);
    expect(faults).toContain('unapproved operator spring');
    expect(faults).toContain('operator spring overshoot exceeds2percent');
  });
});
describe('three preview exception stays inside one playing transition/LT box', () => {
  it('allows one eligible playing preview', () => {
    expect(
      previewBudgetFaults({
        playingPreviewContexts: 1,
        contextsOutsideEligibleBox: 0,
        undisposedClosedPreviewContexts: 0,
        gpuReady: true,
      }),
    ).toEqual([]);
  });
  it('rejects a second preview, outside/UI contexts, retained closed contexts and no-GPU use', () => {
    const faults = previewBudgetFaults({
      playingPreviewContexts: 2,
      contextsOutsideEligibleBox: 1,
      undisposedClosedPreviewContexts: 1,
      gpuReady: false,
    });
    expect(faults).toContain('more than one playing preview');
    expect(faults).toContain('three context outside eligible transition/LT preview');
    expect(faults).toContain('closed preview context not disposed');
    expect(faults).toContain('preview three context without GPU');
  });
});
