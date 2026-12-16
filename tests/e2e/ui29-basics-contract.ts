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
  | 'line-height-pixel'
  | 'picture-height-pixel'
  | 'bar-layout-space'
  | 'strip-partial-horizontal'
  | 'rest-pixel';
export interface BasicsCheck {
  kind: BasicsKind;
  element: string;
  actual: number;
  expected?: number;
  detail?: string;
  /** Intentional horizontal strip clipping is accepted only with a successful matching native probe. */
  scrollHost?: string;
  /** Actual authored1fr native card border box only; never a text, target or focus exception. */
  fluidGridCard?: boolean;
}
export interface BasicsObservation {
  source: 'real-app-dom';
  scope: string;
  roots: number;
  controls: number;
  checks: BasicsCheck[];
  /** Missing native text metrics, unsupported clipping, lost roots, etc. Never an implicit PASS. */
  unmeasured: string[];
  /** Real native inner-scroller evidence. No metadata-only allowance or inferred keyboard PASS. */
  scrollers?: BasicsScrollerObservation[];
  monitorFrames?: BasicsMonitorFrames[];
}
export interface BasicsCardBox {
  element: string;
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface BasicsMonitorFrames {
  element: string;
  arrangement: string | null;
  live: { element: string; width: number; height: number } | null;
  next: { element: string; width: number; height: number } | null;
}
export interface BasicsScrollerObservation {
  element: string;
  arrangement: string | null;
  nativeHost: boolean;
  clientWidth: number | null;
  scrollWidth: number | null;
  clientHeight: number | null;
  scrollHeight: number | null;
  cardCount: number;
  cards?: BasicsCardBox[] | null;
  classicScrollbarHeight?: number | null;
  expectedClassicScrollbarHeight?: number;
  scrollbarCoverPx: number | null;
  lastCardCutPx: number | null;
  windowDriftPx: number | null;
  engineUnchanged: boolean | null;
  keyboard: {
    initial: number;
    home: number;
    right: number;
    end: number;
    left: number;
    restored: number;
    focused: boolean;
  } | null;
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
    'line-height-pixel': 10,
    'picture-height-pixel': 10,
    'bar-layout-space': 10,
    'strip-partial-horizontal': 4,
    'rest-pixel': 10,
  };
  const zero = new Set<BasicsKind>([
    'clipping',
    'horizontal-scroll',
    'overlap',
    'focus-clipping',
    'layout-drift',
    'bar-layout-space',
  ]);
  const partial: BasicsCheck[] = [];
  for (const check of observation.checks) {
    if (check.kind === 'rest-pixel' && check.fluidGridCard === true && Number.isFinite(check.actual))
      continue;
    if (check.kind === 'strip-partial-horizontal') {
      partial.push(check);
      continue;
    }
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
    } else if (['rest-pixel', 'line-height-pixel', 'picture-height-pixel'].includes(check.kind)) {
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
  const verifiedStrips = new Set<string>();
  for (const scroller of observation.scrollers ?? []) {
    const before = faults.length;
    const measured = (value: number | null): value is number =>
      typeof value === 'number' && Number.isFinite(value);
    const issue = (
      measure: string,
      actual: number | null,
      expected: number | null,
      detail: string,
      off = actual !== null && expected !== null ? Math.abs(actual - expected) : null,
    ) =>
      faults.push({
        rule: 4,
        element: scroller.element,
        measure,
        actualPx: actual,
        expectedPx: expected,
        offPx: off,
        detail,
      });
    const unknown = (detail: string) => issue('unmeasured', null, null, detail);
    if (
      !measured(scroller.clientWidth) ||
      scroller.clientWidth <= 0 ||
      !measured(scroller.scrollWidth) ||
      scroller.scrollWidth < scroller.clientWidth ||
      !measured(scroller.clientHeight) ||
      scroller.clientHeight <= 0 ||
      !measured(scroller.scrollHeight) ||
      scroller.scrollHeight < scroller.clientHeight
    ) {
      unknown('native scroller dimensions unavailable or inconsistent');
      continue;
    }
    const maximum = scroller.scrollWidth - scroller.clientWidth;
    if (!scroller.nativeHost || !['big-live', 'video-watch'].includes(scroller.arrangement ?? '')) {
      if (maximum > 0)
        issue('horizontal-scroll', maximum, 0, 'only the actual native G/N slide strip may scroll sideways');
      continue;
    }
    if (scroller.expectedClassicScrollbarHeight !== undefined) {
      if (
        scroller.expectedClassicScrollbarHeight !== 11 ||
        !measured(scroller.classicScrollbarHeight ?? null)
      )
        unknown('actual classic11px scrollbar measurement unavailable');
      else if (scroller.classicScrollbarHeight !== 11)
        issue(
          'strip-classic-scrollbar',
          scroller.classicScrollbarHeight ?? null,
          11,
          'classic11 requires the measured native gutter, not an overlay or padding',
        );
      if (maximum === 0) unknown('classic11 coverage requires an overflowing native strip');
    }
    if (!Number.isInteger(scroller.cardCount) || scroller.cardCount < 1) {
      if (maximum > 0) unknown('overflowing native strip has no measured actual cards');
      continue;
    }
    if (scroller.cards?.length !== scroller.cardCount) {
      faults.push({
        rule: 10,
        element: scroller.element,
        measure: 'unmeasured',
        actualPx: null,
        expectedPx: null,
        offPx: null,
        detail: 'every actual native strip card requires its own unrounded bounds',
      });
    } else
      for (const card of scroller.cards) {
        for (const axis of ['left', 'top', 'width', 'height'] as const) {
          const actual = card[axis],
            expected = Math.round(actual);
          if (!Number.isFinite(actual))
            faults.push({
              rule: 10,
              element: card.element,
              measure: 'unmeasured',
              actualPx: null,
              expectedPx: null,
              offPx: null,
              detail: `strip card ${axis} unavailable`,
            });
          else if (actual !== expected)
            faults.push({
              rule: 10,
              element: card.element,
              measure: `strip-card-${axis}`,
              actualPx: actual,
              expectedPx: expected,
              offPx: Math.abs(actual - expected),
              detail: 'fixed G/N card boxes stay on whole pixels',
            });
        }
        if (scroller.arrangement === 'video-watch')
          for (const [axis, expected] of [
            ['width', 123],
            ['height', 69],
          ] as const) {
            const actual = card[axis];
            if (Number.isFinite(actual) && actual !== expected)
              faults.push({
                rule: 10,
                element: card.element,
                measure: `n-card-${axis}`,
                actualPx: actual,
                expectedPx: expected,
                offPx: Math.abs(actual - expected),
                detail: 'N native card must be exactly123x69',
              });
          }
      }
    for (const [name, value] of [
      ['strip-scrollbar-cover', scroller.scrollbarCoverPx],
      ['strip-last-card', scroller.lastCardCutPx],
      ['strip-window-scroll', scroller.windowDriftPx],
      ['strip-vertical-scroll', scroller.scrollHeight - scroller.clientHeight],
    ] as const) {
      if (!measured(value) || value < 0) unknown(`${name}: actual pixel measurement unavailable`);
      else if (value > 0) issue(name, value, 0, 'native cards stay whole and the window stays still');
    }
    if (maximum === 0) continue; // This state has no horizontal scrolling to exercise; it is not overflow-coverage proof.
    const key = scroller.keyboard;
    if (!key || ![key.initial, key.home, key.right, key.end, key.left, key.restored].every(Number.isFinite)) {
      unknown('actual Home/Right/End/Left keyboard positions unavailable');
      continue;
    }
    if (!key.focused)
      issue('strip-keyboard-focus', 0, 1, 'the native strip itself must hold real keyboard focus');
    if (key.home !== 0) issue('strip-keyboard-home', key.home, 0, 'actual Home key must reach the start');
    if (key.end !== maximum)
      issue(
        'strip-keyboard-end',
        key.end,
        maximum,
        'actual End key must reach the entire native scroll range',
      );
    if (!(key.right > key.home && key.right <= maximum))
      issue('strip-keyboard-right', key.right, null, 'actual ArrowRight must move inside the native strip');
    if (!(key.left < key.end && key.left >= 0))
      issue('strip-keyboard-left', key.left, null, 'actual ArrowLeft must move inside the native strip');
    if (key.restored !== key.initial)
      issue('strip-restore', key.restored, key.initial, 'restore only the test-owned view position');
    if (scroller.engineUnchanged === null) unknown('actual show snapshot comparison unavailable');
    else if (!scroller.engineUnchanged)
      issue('strip-show-change', 0, 1, 'strip keys must never dispatch a show change');
    if (faults.length === before) verifiedStrips.add(scroller.element);
  }
  const monitors = observation.monitorFrames ?? [];
  if (
    observation.scrollers?.some((strip) => strip.nativeHost && strip.arrangement === 'video-watch') &&
    !monitors.some((pair) => pair.arrangement === 'video-watch')
  ) {
    faults.push({
      rule: 10,
      element: 'N LIVE/NEXT',
      measure: 'unmeasured',
      actualPx: null,
      expectedPx: null,
      offPx: null,
      detail: 'actual N LIVE/NEXT frame sizes required',
    });
  }
  for (const pair of monitors) {
    if (pair.arrangement !== 'video-watch') continue;
    if (
      !pair.live ||
      !pair.next ||
      ![pair.live.width, pair.live.height, pair.next.width, pair.next.height].every(
        (value) => Number.isFinite(value) && value > 0,
      )
    ) {
      faults.push({
        rule: 10,
        element: pair.element,
        measure: 'unmeasured',
        actualPx: null,
        expectedPx: null,
        offPx: null,
        detail: 'actual N LIVE/NEXT frame dimensions unavailable',
      });
      continue;
    }
    for (const frame of [pair.live, pair.next])
      for (const axis of ['width', 'height'] as const) {
        if (!Number.isInteger(frame[axis]))
          faults.push({
            rule: 10,
            element: frame.element,
            measure: 'n-frame-whole-pixel',
            actualPx: frame[axis],
            expectedPx: Math.round(frame[axis]),
            offPx: Math.abs(frame[axis] - Math.round(frame[axis])),
            detail: axis,
          });
      }
    for (const axis of ['width', 'height'] as const)
      if (pair.next[axis] !== pair.live[axis]) {
        faults.push({
          rule: 10,
          element: pair.element,
          measure: `n-frame-${axis}`,
          actualPx: pair.next[axis],
          expectedPx: pair.live[axis],
          offPx: Math.abs(pair.next[axis] - pair.live[axis]),
          detail: 'N actual LIVE/NEXT frames must have the same size',
        });
      }
  }
  for (const check of partial) {
    if (
      Number.isFinite(check.actual) &&
      check.actual >= 0 &&
      (check.actual === 0 || (check.scrollHost && verifiedStrips.has(check.scrollHost)))
    )
      continue;
    faults.push({
      rule: 4,
      element: check.element,
      measure: 'strip-partial-horizontal',
      actualPx: Number.isFinite(check.actual) ? check.actual : null,
      expectedPx: 0,
      offPx: Number.isFinite(check.actual) ? Math.abs(check.actual) : null,
      detail: 'intentional horizontal clipping requires complete matching G/N native probe evidence',
    });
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
