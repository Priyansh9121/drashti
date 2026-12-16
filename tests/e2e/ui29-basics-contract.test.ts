import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  basicsCells,
  basicsFaults,
  basicsFilter,
  basicsKey,
  type BasicsCheck,
  type BasicsObservation,
} from './ui29-basics-contract';
import prior from './ui29-basics-16-baseline.json';
import qt from './ui29-basics-qt-reference.json';

const sample = (checks: BasicsCheck[]): BasicsObservation => ({
  source: 'real-app-dom',
  scope: 'sound',
  roots: 1,
  controls: 3,
  checks,
  unmeasured: [],
});

describe('binding basics matrix, independent of production layout/schema', () => {
  it('registers all 4800 unique combinations, including both native modes', () => {
    const cells = basicsCells();
    expect(cells).toHaveLength(4800);
    expect(new Set(cells.map(basicsKey)).size).toBe(4800);
    expect(new Set(cells.map((c) => c.arrangement)).size).toBe(20);
    expect(new Set(cells.map((c) => c.core)).size).toBe(10);
    expect(cells.filter((c) => c.mode === 'simple')).toHaveLength(2400);
    expect(cells.filter((c) => c.mode === 'pro')).toHaveLength(2400);
    expect(
      cells.some(
        (c) =>
          c.arrangement === 'room-to-read' &&
          c.core === 'rich-gold' &&
          c.language === 'gu' &&
          c.motion === 'off',
      ),
    ).toBe(true);
  });
  it('preserves every previously published16 cell and its original order', () => {
    const original = basicsCells().filter((cell) => prior.arrangements.includes(cell.arrangement));
    expect(prior.baseline).toBe('f6632d8f90bdb2a398240a5ba5a1bbe805c2c3c0');
    expect(original).toHaveLength(3840);
    expect(
      createHash('sha256')
        .update(JSON.stringify(original.map(basicsKey)))
        .digest('hex'),
    ).toBe(prior.keysSha256);
  });
  it.each(qt.arrangements)('registers approved Q-T $letter/$id through the actual CLI filter', ({ id }) => {
    const filter = basicsFilter({
      UI29_BASICS_ARRANGEMENTS: id,
      UI29_BASICS_CORES: 'black',
      UI29_BASICS_SIZES: '1024x645',
      UI29_BASICS_MOTIONS: 'off',
      UI29_BASICS_LANGUAGES: 'gu',
      UI29_BASICS_MODES: 'pro',
    });
    expect(basicsCells(filter).map(basicsKey)).toEqual([`${id}/1024x645/black/off/gu/pro`]);
  });
  it('registers only the requested chunk without skipping or weakening other cases', () => {
    const cells = basicsCells({
      arrangement: ['console', 'studio'],
      core: ['black'],
      size: ['1024x645'],
      motion: ['off'],
      language: ['gu'],
      mode: ['pro'],
    });
    expect(cells.map(basicsKey)).toEqual([
      'console/1024x645/black/off/gu/pro',
      'studio/1024x645/black/off/gu/pro',
    ]);
  });
  it.each([{ core: ['teal-variant'] }, { arrangement: [] }, { motion: ['off', 'off'] }])(
    'rejects unknown, empty and repeated filter values: %j',
    (filter) => {
      expect(() => basicsCells(filter as never)).toThrow();
    },
  );
  it('keeps explicit empty filters invalid instead of silently choosing the full matrix', () => {
    expect(() => basicsFilter({ UI29_BASICS_CORES: '' })).toThrow();
    expect(basicsFilter({ UI29_BASICS_CORES: 'black,white', UI29_BASICS_MODES: 'simple' })).toEqual({
      core: ['black', 'white'],
      mode: ['simple'],
    });
  });
});

describe('basics pixel verdicts retain the owner thresholds', () => {
  it.each([
    { kind: 'text-centre', actual: 20.5, expected: 20 },
    { kind: 'placeholder-baseline', actual: 20.5, expected: 20 },
    { kind: 'icon-centre', actual: 20.5, expected: 20 },
    { kind: 'icon-text-centre', actual: 21, expected: 20 },
    { kind: 'text-inset', actual: 8, expected: 8 },
    { kind: 'target-size', actual: 24 },
    { kind: 'control-height', actual: 28 },
    { kind: 'spacing-grid', actual: 12 },
    { kind: 'rest-pixel', actual: 40 },
    { kind: 'focus-ring', actual: 1 },
    { kind: 'layout-drift', actual: 0 },
  ] as const)('accepts the exact binding boundary for $kind', (check) => {
    expect(basicsFaults(sample([{ ...check, element: '#native' }]))).toEqual([]);
  });
  it.each([
    { kind: 'text-centre', actual: 20.51, expected: 20, rule: 1, off: 0.51 },
    { kind: 'placeholder-baseline', actual: 20.51, expected: 20, rule: 1, off: 0.51 },
    { kind: 'text-inset', actual: 7, expected: 8, rule: 1, off: 1 },
    { kind: 'label-left', actual: 21, expected: 20, rule: 2, off: 1 },
    { kind: 'inline-baseline', actual: 21, expected: 20, rule: 2, off: 1 },
    { kind: 'label-gap', actual: 6, expected: 8, rule: 2, off: 2 },
    { kind: 'row-top', actual: 21, expected: 20, rule: 2, off: 1 },
    { kind: 'row-height', actual: 29, expected: 28, rule: 2, off: 1 },
    { kind: 'row-baseline', actual: 21, expected: 20, rule: 2, off: 1 },
    { kind: 'icon-text-centre', actual: 21.01, expected: 20, rule: 3, off: 1.01 },
    { kind: 'icon-centre', actual: 20.51, expected: 20, rule: 3, off: 0.51 },
    { kind: 'icon-square', actual: 25, expected: 24, rule: 3, off: 1 },
    { kind: 'icon-size', actual: 15, expected: 14, rule: 3, off: 1 },
    { kind: 'clipping', actual: 0.25, rule: 4, off: 0.25 },
    { kind: 'horizontal-scroll', actual: 1, rule: 4, off: 1 },
    { kind: 'overlap', actual: 1, rule: 5, off: 1 },
    { kind: 'spacing-grid', actual: 6, rule: 6, off: 2 },
    { kind: 'equal-gap', actual: 9, expected: 8, rule: 6, off: 1 },
    { kind: 'padding', actual: 9, expected: 8, rule: 6, off: 1 },
    { kind: 'header-height', actual: 29, expected: 28, rule: 6, off: 1 },
    { kind: 'header-baseline', actual: 21, expected: 20, rule: 6, off: 1 },
    { kind: 'column-edge', actual: 21, expected: 20, rule: 6, off: 1 },
    { kind: 'target-size', actual: 23.9, rule: 7, off: 0.1 },
    { kind: 'control-height', actual: 30, rule: 7, off: 2 },
    { kind: 'focus-ring', actual: 0, rule: 8, off: 1 },
    { kind: 'focus-clipping', actual: 0.25, rule: 8, off: 0.25 },
    { kind: 'layout-drift', actual: 0.1, rule: 10, off: 0.1 },
    { kind: 'rest-pixel', actual: 40.5, rule: 10, off: 0.5 },
  ] as const)(
    'rejects $kind and reports the exact rule, element and pixel error',
    ({ rule, off, ...check }) => {
      const faults = basicsFaults(sample([{ ...check, element: '#native', detail: 'actual app' }]));
      expect(faults).toHaveLength(1);
      expect(faults[0]).toMatchObject({ rule, element: '#native', measure: check.kind });
      expect(faults[0]?.offPx).toBeCloseTo(off, 10);
    },
  );
  it('fails missing roots, empty observations and unavailable native text metrics', () => {
    expect(
      basicsFaults({
        ...sample([]),
        roots: 0,
        controls: 0,
        unmeasured: ['native input baseline unavailable'],
      }),
    ).toHaveLength(4);
  });
  it('rejects non-finite and incomplete metrics instead of treating them as aligned', () => {
    expect(
      basicsFaults(sample([{ kind: 'text-centre', element: '#native', actual: Number.NaN, expected: 20 }])),
    ).toHaveLength(1);
    expect(basicsFaults(sample([{ kind: 'label-left', element: '#native', actual: 20 }]))).toHaveLength(1);
  });
});
