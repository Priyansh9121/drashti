import { describe, expect, it } from 'vitest';
import { basicsFaults, type BasicsCheck } from './ui29-basics-contract';

// Guard inputs only; these are not real App/card/scrollbar measurements or acceptance evidence.
const cards = () =>
  Array.from({ length: 6 }, (_, index) => ({
    element: `#card-${index}`,
    left: 8 + index * 131 - 494,
    top: 54,
    width: 123,
    height: 69,
  }));
const sample = (arrangement = 'video-watch') => ({
  source: 'real-app-dom' as const,
  scope: 'slides',
  roots: 1,
  controls: 6,
  checks: [{ kind: 'target-size', element: '#card-0', actual: 24 }] as BasicsCheck[],
  unmeasured: [],
  scrollers: [
    {
      element: '#strip',
      arrangement,
      nativeHost: true,
      clientWidth: 300,
      scrollWidth: 794,
      clientHeight: 100,
      scrollHeight: 100,
      cardCount: 6,
      cards: cards(),
      scrollbarCoverPx: 0,
      lastCardCutPx: 0,
      windowDriftPx: 0,
      engineUnchanged: true,
      classicScrollbarHeight: 11,
      expectedClassicScrollbarHeight: 11,
      keyboard: { initial: 100, home: 0, right: 284, end: 494, left: 210, restored: 100, focused: true },
    },
  ],
  monitorFrames: [
    {
      element: '#N-program',
      arrangement: 'video-watch',
      live: { element: '#live', width: 500, height: 281 },
      next: { element: '#next', width: 500, height: 281 },
    },
  ],
});

describe('all fixed G/N strip cards, including offscreen geometry', () => {
  it.each(['big-live', 'video-watch'])(
    '%s accepts whole-pixel card boxes and native11px clearance',
    (arrangement) => {
      expect(basicsFaults(sample(arrangement))).toEqual([]);
    },
  );
  it.each(['left', 'top', 'width', 'height'] as const)(
    'rejects fractional %s even on the first offscreen card',
    (axis) => {
      const observation = sample('big-live');
      const card = observation.scrollers[0]?.cards[0];
      expect(card).toBeDefined();
      if (!card) throw new Error('Guard input card required');
      card[axis] += axis === 'width' ? -0.3 : 0.5;
      expect(basicsFaults(observation)).toContainEqual(
        expect.objectContaining({ rule: 10, element: '#card-0', measure: `strip-card-${axis}` }),
      );
    },
  );
  it.each([
    { axis: 'width', value: 124, expected: 123 },
    { axis: 'height', value: 70, expected: 69 },
  ] as const)('N requires exactly$expected for $axis', ({ axis, value, expected }) => {
    const observation = sample();
    const card = observation.scrollers[0]?.cards[0];
    if (!card) throw new Error('Guard input card required');
    card[axis] = value;
    expect(basicsFaults(observation)).toContainEqual(
      expect.objectContaining({
        rule: 10,
        element: '#card-0',
        measure: `n-card-${axis}`,
        actualPx: value,
        expectedPx: expected,
      }),
    );
  });
  it('rejects missing card geometry instead of inferring every box from the last card', () => {
    const observation = sample();
    observation.scrollers[0]?.cards.pop();
    expect(basicsFaults(observation)).toContainEqual(
      expect.objectContaining({ rule: 10, measure: 'unmeasured' }),
    );
  });
});

describe('fluid1fr card-box exemption is narrow', () => {
  it('does not turn an unavailable fluid-card coordinate into a pass', () => {
    const observation = sample('big-live');
    observation.checks.push({
      kind: 'rest-pixel',
      element: '#fluid-card',
      actual: Number.NaN,
      fluidGridCard: true,
    });
    expect(basicsFaults(observation)).toContainEqual(expect.objectContaining({ measure: 'unmeasured' }));
  });
  it('exempts fractional card borders, but not unrelated controls', () => {
    const observation = sample('big-live');
    observation.checks.push({
      kind: 'rest-pixel',
      element: '#fluid-card',
      actual: 122.7,
      fluidGridCard: true,
    });
    expect(basicsFaults(observation)).toEqual([]);
    observation.checks.push({ kind: 'rest-pixel', element: '#button', actual: 122.7 });
    expect(basicsFaults(observation)).toContainEqual(
      expect.objectContaining({ rule: 10, element: '#button' }),
    );
  });
  it('never exempts targets, ordinary clipping or text centring', () => {
    const observation = sample('big-live');
    observation.checks.push({ kind: 'target-size', element: '#fluid-card', actual: 23, fluidGridCard: true });
    observation.checks.push({
      kind: 'clipping',
      element: '#fluid-card-label',
      actual: 1,
      fluidGridCard: true,
    });
    observation.checks.push({
      kind: 'text-centre',
      element: '#fluid-card-label',
      actual: 20.6,
      expected: 20,
      fluidGridCard: true,
    });
    expect(basicsFaults(observation).map((fault) => fault.rule)).toEqual([7, 4, 1]);
  });
});

describe('actual N LIVE/NEXT frame equality and classic11px proof', () => {
  it.each(['width', 'height'] as const)('rejects different LIVE/NEXT %s', (axis) => {
    const observation = sample();
    const pair = observation.monitorFrames[0];
    if (!pair) throw new Error('Guard input frames required');
    pair.next[axis] -= 1;
    expect(basicsFaults(observation)).toContainEqual(
      expect.objectContaining({ rule: 10, measure: `n-frame-${axis}`, offPx: 1 }),
    );
  });
  it('does not let equal frame sizes hide a fractional height', () => {
    const observation = sample();
    const pair = observation.monitorFrames[0];
    if (!pair) throw new Error('Guard input frames required');
    pair.live.height = pair.next.height = 281.5;
    expect(basicsFaults(observation)).toContainEqual(
      expect.objectContaining({ rule: 10, measure: 'n-frame-whole-pixel' }),
    );
  });
  it('fails missing NEXT measurement', () => {
    const observation = {
      ...sample(),
      monitorFrames: [
        {
          element: '#N-program',
          arrangement: 'video-watch',
          live: { element: '#live', width: 500, height: 281 },
          next: null,
        },
      ],
    };
    expect(basicsFaults(observation)).toContainEqual(
      expect.objectContaining({ rule: 10, measure: 'unmeasured' }),
    );
  });
  it.each([0, 10, 12, Number.NaN])('requires measured classic11, not %s or an overlay', (actual) => {
    const observation = sample();
    const strip = observation.scrollers[0];
    if (!strip) throw new Error('Guard input scroller required');
    strip.classicScrollbarHeight = actual;
    expect(basicsFaults(observation).length).toBeGreaterThan(0);
  });
  it('keeps any card below the actual scrollbar boundary failing', () => {
    const observation = sample();
    const strip = observation.scrollers[0];
    if (!strip) throw new Error('Guard input scroller required');
    strip.scrollbarCoverPx = 0.25;
    expect(basicsFaults(observation)).toContainEqual(
      expect.objectContaining({ rule: 4, measure: 'strip-scrollbar-cover', offPx: 0.25 }),
    );
  });
});
