import assert from 'node:assert/strict';

/** A-H from BUILD-SPEC; I-P and Q-T from the exact owner-approved source data. Runtime activation is separate. */
export const BASICS_ARRANGEMENTS = [
  'console',
  'night',
  'daylight',
  'mirror',
  'slides-first',
  'studio',
  'big-live',
  'cue-list',
  'companion-desk',
  'reading-desk',
  'media-workbench',
  'laptop-deck',
  'lyrics-desk',
  'video-watch',
  'stage-cues',
  'room-to-read',
  'cross-desk',
  'inner-spine',
  'broadcast-bridge',
  'paired-bays',
] as const;
export const BASICS_CORES = [
  'black',
  'white',
  'graphite',
  'slate',
  'ash',
  'saffron',
  'teal',
  'indigo',
  'plum',
  'rich-gold',
] as const;
export const BASICS_MOTIONS = ['lively', 'calm', 'off'] as const;
export const BASICS_LANGUAGES = ['en', 'gu'] as const;
export const BASICS_MODES = ['pro', 'simple'] as const;
export const BASICS_SIZES = ['1024x645', '1280x720'] as const;
export const BASICS_RULES = [1, 2, 3, 4, 5, 6, 7, 8, 10] as const;
export type BasicsRule = (typeof BASICS_RULES)[number];
export interface BasicsCell {
  arrangement: (typeof BASICS_ARRANGEMENTS)[number];
  core: (typeof BASICS_CORES)[number];
  motion: (typeof BASICS_MOTIONS)[number];
  language: (typeof BASICS_LANGUAGES)[number];
  mode: (typeof BASICS_MODES)[number];
  size: (typeof BASICS_SIZES)[number];
}
export type BasicsFilter = { [K in keyof BasicsCell]?: readonly BasicsCell[K][] };
export type BasicsKind =
  | 'text-centre'
  | 'placeholder-baseline'
  | 'text-inset'
  | 'label-left'
  | 'label-gap'
  | 'inline-baseline'
  | 'row-top'
  | 'row-height'
  | 'row-baseline'
  | 'icon-text-centre'
  | 'icon-centre'
  | 'icon-square'
  | 'icon-size'
  | 'clipping'
  | 'horizontal-scroll'
  | 'overlap'
  | 'spacing-grid'
  | 'equal-gap'
  | 'padding'
  | 'header-height'
  | 'header-baseline'
  | 'column-edge'
  | 'target-size'
  | 'control-height'
  | 'focus-ring'
  | 'focus-clipping'
  | 'layout-drift'
  | 'rest-pixel';
export interface BasicsCheck {
  kind: BasicsKind;
  element: string;
  actual: number;
  expected?: number;
  detail?: string;
}
export interface BasicsObservation {
  source: 'real-app-dom';
  scope: string;
  roots: number;
  controls: number;
  checks: BasicsCheck[];
  /** Missing native text metrics, unsupported clipping, lost roots, etc. Never an implicit PASS. */
  unmeasured: string[];
}
export interface BasicsFault {
  rule: BasicsRule;
  element: string;
  measure: string;
  actualPx: number | null;
  expectedPx: number | null;
  offPx: number | null;
  detail: string;
}

export function basicsCells(filter: BasicsFilter = {}): BasicsCell[] {
  const choose = <T extends string>(all: readonly T[], selection: readonly T[] | undefined): readonly T[] => {
    if (selection === undefined) return all;
    assert(selection.length > 0, 'basics filter cannot be empty');
    assert.equal(new Set(selection).size, selection.length, 'duplicate basics filter value');
    const allowed = new Set<string>(all);
    assert(
      selection.every((value) => allowed.has(value)),
      'unknown basics filter value',
    );
    return selection;
  };
  const arrangements = choose(BASICS_ARRANGEMENTS, filter.arrangement);
  const cores = choose(BASICS_CORES, filter.core);
  const motions = choose(BASICS_MOTIONS, filter.motion);
  const languages = choose(BASICS_LANGUAGES, filter.language);
  const modes = choose(BASICS_MODES, filter.mode);
  const sizes = choose(BASICS_SIZES, filter.size);
  const cells: BasicsCell[] = [];
  for (const arrangement of arrangements)
    for (const size of sizes)
      for (const core of cores)
        for (const motion of motions)
          for (const language of languages)
            for (const mode of modes) cells.push({ arrangement, size, core, motion, language, mode });
  return cells;
}
export function basicsFaults(observation: BasicsObservation): BasicsFault[] {
  const faults: BasicsFault[] = [];
  const missing = (detail: string) =>
    faults.push({
      rule: 1,
      element: observation.scope,
      measure: 'unmeasured',
      actualPx: null,
      expectedPx: null,
      offPx: null,
      detail,
    });
  if (!Number.isInteger(observation.roots) || observation.roots < 1) missing('no scope roots');
  if (!Number.isInteger(observation.controls) || observation.controls < 1) missing('no measured controls');
  if (observation.checks.length === 0) missing('no pixel measurements');
  for (const reason of observation.unmeasured) missing(reason);
  const rules: Record<BasicsKind, BasicsRule> = {
    'text-centre': 1,
    'placeholder-baseline': 1,
    'text-inset': 1,
    'label-left': 2,
    'label-gap': 2,
    'inline-baseline': 2,
    'row-top': 2,
    'row-height': 2,
    'row-baseline': 2,
    'icon-text-centre': 3,
    'icon-centre': 3,
    'icon-square': 3,
    'icon-size': 3,
    clipping: 4,
    'horizontal-scroll': 4,
    overlap: 5,
    'spacing-grid': 6,
    'equal-gap': 6,
    padding: 6,
    'header-height': 6,
    'header-baseline': 6,
    'column-edge': 6,
    'target-size': 7,
    'control-height': 7,
    'focus-ring': 8,
    'focus-clipping': 8,
    'layout-drift': 10,
    'rest-pixel': 10,
  };
  const zero = new Set<BasicsKind>([
    'clipping',
    'horizontal-scroll',
    'overlap',
    'focus-clipping',
    'layout-drift',
  ]);
  for (const check of observation.checks) {
    let expected = check.expected;
    let off: number;
    let tolerance = 0;
    if (zero.has(check.kind)) {
      expected = 0;
      off = Math.abs(check.actual);
    } else if (check.kind === 'target-size') {
      expected = 24;
      off = Math.max(0, 24 - check.actual);
    } else if (check.kind === 'control-height') {
      expected = [24, 28, 32].reduce((a, b) =>
        Math.abs(b - check.actual) < Math.abs(a - check.actual) ? b : a,
      );
      off = Math.abs(check.actual - expected);
    } else if (check.kind === 'focus-ring') {
      expected = 1;
      off = check.actual === 1 ? 0 : 1;
    } else if (check.kind === 'spacing-grid') {
      expected = Math.round(check.actual / 4) * 4;
      off = Math.abs(check.actual - expected);
    } else if (check.kind === 'rest-pixel') {
      expected = Math.round(check.actual);
      off = Math.abs(check.actual - expected);
    } else if (check.kind === 'text-inset') {
      off = expected === undefined ? Number.NaN : Math.max(0, expected - check.actual);
    } else {
      off = expected === undefined ? Number.NaN : Math.abs(check.actual - expected);
      if (['text-centre', 'placeholder-baseline', 'icon-centre'].includes(check.kind)) tolerance = 0.5;
      if (check.kind === 'icon-text-centre') tolerance = 1;
    }
    if (!Number.isFinite(check.actual) || !Number.isFinite(expected) || !Number.isFinite(off)) {
      missing(`${check.element}: incomplete ${check.kind} measurement`);
    } else if (off > tolerance) {
      faults.push({
        rule: rules[check.kind],
        element: check.element,
        measure: check.kind,
        actualPx: check.actual,
        expectedPx: expected ?? null,
        offPx: off,
        detail: check.detail ?? '',
      });
    }
  }
  return faults;
}

export function basicsKey(cell: BasicsCell): string {
  return [cell.arrangement, cell.size, cell.core, cell.motion, cell.language, cell.mode].join('/');
}
export function basicsFilter(env: Record<string, string | undefined>): BasicsFilter {
  const result: BasicsFilter = {};
  const names = {
    arrangement: 'ARRANGEMENTS',
    core: 'CORES',
    motion: 'MOTIONS',
    language: 'LANGUAGES',
    mode: 'MODES',
    size: 'SIZES',
  } as const;
  for (const [key, suffix] of Object.entries(names)) {
    const raw = env[`UI29_BASICS_${suffix}`];
    if (raw !== undefined) {
      const values = raw.split(',').map((s) => s.trim());
      assert(values.every(Boolean), `empty basics filter: ${suffix}`);
      Object.assign(result, { [key]: values });
    }
  }
  return result;
}
