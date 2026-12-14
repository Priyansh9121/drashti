import { describe, expect, it } from 'vitest';
import { basicsFaults, type BasicsCheck, type BasicsObservation } from './ui29-basics-contract';

// Unit observations exercise the QA verdict. They are never real-App/mock measurements or fixture PASS evidence.
const base = () => ({
  element: '#native-strip',
  arrangement: 'big-live',
  nativeHost: true,
  clientWidth: 300,
  scrollWidth: 900,
  clientHeight: 100,
  scrollHeight: 100,
  cardCount: 6,
  cards: Array.from({ length: 6 }, (_, index) => ({
    element: `#card-${index}`,
    left: index * 131,
    top: 54,
    width: 123,
    height: 69,
  })),
  scrollbarCoverPx: 0,
  lastCardCutPx: 0,
  windowDriftPx: 0,
  engineUnchanged: true,
  keyboard: { initial: 100, home: 0, right: 284, end: 600, left: 316, restored: 100, focused: true },
});
const sample = (changes: Record<string, unknown> = {}) => ({
  source: 'real-app-dom' as const,
  scope: 'slides',
  roots: 1,
  controls: 1,
  checks: [{ kind: 'target-size', element: '#native-strip', actual: 24 }] as BasicsCheck[],
  unmeasured: [],
  scrollers: [{ ...base(), ...changes }],
  monitorFrames:
    changes['arrangement'] === 'video-watch'
      ? [
          {
            element: '#N-program',
            arrangement: 'video-watch',
            live: { element: '#live', width: 500, height: 281 },
            next: { element: '#next', width: 500, height: 281 },
          },
        ]
      : [],
});
const faults = (changes: Record<string, unknown> = {}) => basicsFaults(sample(changes));

describe('updated point4 permits only measured native G/N inner strips', () => {
  it.each(['big-live', 'video-watch'])('%s allows the native strip with all real evidence', (arrangement) => {
    expect(faults({ arrangement })).toEqual([]);
  });
  it.each([
    { arrangement: 'console' },
    { arrangement: null },
    { nativeHost: false },
    { clientWidth: null },
    { scrollWidth: Number.NaN },
    { cardCount: 0 },
    { scrollbarCoverPx: null },
    { lastCardCutPx: null },
    { keyboard: null },
    { keyboard: { ...base().keyboard, focused: false } },
    { keyboard: { ...base().keyboard, right: 0 } },
    { keyboard: { ...base().keyboard, left: 600 } },
    { keyboard: { ...base().keyboard, home: null } },
    { windowDriftPx: null },
    { engineUnchanged: null },
    { engineUnchanged: false },
  ])('rejects missing, misidentified or non-keyboard evidence %#', (changes) => {
    const result = faults(changes);
    expect(result.length).toBeGreaterThan(0);
    expect(result.every((fault) => fault.rule === 4)).toBe(true);
  });
  it.each([
    { changes: { scrollbarCoverPx: 4 }, measure: 'strip-scrollbar-cover', off: 4 },
    { changes: { lastCardCutPx: 0.25 }, measure: 'strip-last-card', off: 0.25 },
    { changes: { scrollHeight: 103 }, measure: 'strip-vertical-scroll', off: 3 },
    { changes: { keyboard: { ...base().keyboard, end: 585 } }, measure: 'strip-keyboard-end', off: 15 },
    { changes: { keyboard: { ...base().keyboard, home: 20 } }, measure: 'strip-keyboard-home', off: 20 },
    { changes: { keyboard: { ...base().keyboard, restored: 110 } }, measure: 'strip-restore', off: 10 },
    { changes: { windowDriftPx: 1 }, measure: 'strip-window-scroll', off: 1 },
  ])('reports exact $measure pixel shortfall', ({ changes, measure, off }) => {
    expect(faults(changes)).toContainEqual(
      expect.objectContaining({ rule: 4, element: '#native-strip', measure, offPx: off }),
    );
  });
  it('never lets an allowed strip waive sideways window overflow', () => {
    const observation = sample();
    observation.checks.push({ kind: 'horizontal-scroll', element: 'document', actual: 1 });
    expect(basicsFaults(observation)).toContainEqual(
      expect.objectContaining({ rule: 4, element: 'document', measure: 'horizontal-scroll', offPx: 1 }),
    );
  });
  it('permits only the intentional horizontal edge of a strip whose complete native probe passes', () => {
    const observation = sample();
    observation.checks.push({
      kind: 'strip-partial-horizontal',
      element: '#card',
      actual: 30,
      scrollHost: '#native-strip',
    });
    expect(basicsFaults(observation)).toEqual([]);
  });
  it('rejects a forged partial-scroll allowance without actual native probe evidence', () => {
    const observation = { ...sample(), scrollers: [] };
    observation.checks.push({
      kind: 'strip-partial-horizontal',
      element: '#card',
      actual: 30,
      scrollHost: '#native-strip',
    });
    expect(basicsFaults(observation)).toContainEqual(expect.objectContaining({ rule: 4, element: '#card' }));
  });
  it('retains ordinary clipping even when the designed strip itself passes', () => {
    const observation = sample();
    observation.checks.push({ kind: 'clipping', element: '#card-label', actual: 0.25 });
    expect(basicsFaults(observation)).toContainEqual(
      expect.objectContaining({ rule: 4, element: '#card-label', offPx: 0.25 }),
    );
  });
});

describe('mock fault mechanisms keep the real native pixel thresholds', () => {
  it.each([
    { kind: 'line-height-pixel', actual: 17.55, expected: 18, off: 0.45 },
    { kind: 'picture-height-pixel', actual: 130.5, expected: 131, off: 0.5 },
    { kind: 'bar-layout-space', actual: 1, expected: 0, off: 1 },
  ])('rejects $kind with the exact measured displacement', ({ kind, actual, expected, off }) => {
    const observation: BasicsObservation = {
      ...sample(),
      checks: [{ kind, element: '#native', actual } as BasicsCheck],
    };
    const result = basicsFaults(observation);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      rule: 10,
      element: '#native',
      measure: kind,
      actualPx: actual,
      expectedPx: expected,
    });
    expect(result[0]?.offPx).toBeCloseTo(off, 10);
  });
});
