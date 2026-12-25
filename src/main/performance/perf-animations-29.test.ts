import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it } from 'vitest';
import type { EngineCommand } from '../../shared/engine/commands';
import { PHASE2_TRANSITIONS } from '../../shared/decks/phase2-transition-registry';
import { ADDED_TRANSITION_KINDS, CATALOGUE_TRANSITIONS } from '../../shared/slides/transition-registry';
import { type Db, openDatabase } from '../db/base/database';
import { PresentationRepo } from '../db/library/presentations';
import {
  drawnMs29,
  TRANSITION_29_REST_MS,
  TRANSITION_29_RUNS,
  TRANSITIONS_29_COUNTER,
  transitionKept29,
  transitionRows29,
} from './perf-animations';
import { startScenario } from './perf-scenarios';
import { ffmpegHere, testFfmpeg } from '../testing/processes/ffmpeg-here';

/*
 * alpha.29’s slide transitions in Pro and Max in the Performance check (the alpha.29 scope audit’s row 13, 15 Dec
 * 2026; transitions-29, main/performance/perf-animations.ts).
 */

const ffmpeg = testFfmpeg({ linux: true });
let dir = '';
let db: Db | null = null;
afterEach(() => {
  db?.close();
  db = null;
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  dir = '';
});

describe('transitions-29: alpha.29’s Pro and Max slide transitions', () => {
  it('plays every catalogue transition that moves only in Pro or Max, once each, in the catalogue’s order', () => {
    const rows = [...transitionRows29(), ...transitionRows29(true)];
    const tierOf = (kind: string) => PHASE2_TRANSITIONS.find((p) => p.kind === kind)?.tier;
    const expected = CATALOGUE_TRANSITIONS.filter(
      (t) => t.kind !== 'dissolve' && tierOf(t.kind) !== 'standard',
    );
    expect(rows.map((r) => r.kind)).toEqual(expected.map((t) => t.kind));
    expect(new Set(rows.map((r) => r.kind)).size).toBe(rows.length);
    // The 17 camera moves (Bold only) are Pro; the catalogue's own tiers otherwise.
    for (const kind of ADDED_TRANSITION_KINDS)
      expect(rows.find((r) => r.kind === kind)?.tier, kind).toBe('pro');
    const max = rows.filter((r) => r.tier === 'max').map((r) => r.kind);
    expect(max).toEqual(PHASE2_TRANSITIONS.filter((p) => p.tier === 'max').map((p) => p.kind));
    // The seven WebGL ones among them.
    expect(max.filter((k) => k.startsWith('gl-'))).toHaveLength(7);
    // None Standard, and the Fade (the animations scenario's) not again.
    expect(rows.some((r) => tierOf(r.kind) === 'standard' || r.kind === 'dissolve')).toBe(false);
    for (const r of rows) {
      expect(r.ms).toBe(CATALOGUE_TRANSITIONS.find((t) => t.kind === r.kind)?.durationMs);
      expect(r.row).toBe(`${r.kind} ${String(r.ms)} (${r.tier === 'max' ? 'Max' : 'Pro'})`);
    }
  });

  it.each([false, true])('takes under five minutes as it presses them (the second run: %s)', (more) => {
    const ms =
      1500 +
      transitionRows29(more).reduce(
        (n, r) => n + TRANSITION_29_RUNS * (Math.max(r.ms, 500) + TRANSITION_29_REST_MS),
        0,
      );
    expect(ms).toBeLessThanOrEqual(5 * 60_000);
    expect(TRANSITION_29_RUNS).toBeGreaterThanOrEqual(3);
  });

  it('times each run as the screen drew it: its own length, or the Fade’s 500 ms where it drew the Fade instead', () => {
    expect(drawnMs29('gl-ripple', 'gl-ripple', 1000)).toBe(1000);
    expect(drawnMs29('gl-ripple', 'dissolve', 1000)).toBe(500);
    expect(drawnMs29('focus-pull', 'focus-pull', 700)).toBe(700);
    // A Bold-only move drawn as another (a non-kirtan slide's Refrain hold is a Focus pull) keeps its length.
    expect(drawnMs29('refrain-hold', 'focus-pull', 670)).toBe(670);
    // An alpha.29 one is kept between 300 and 1500 ms, as the screens keep it.
    expect(drawnMs29('gl-particles', 'gl-particles', 2000)).toBe(1500);
  });

  it('keeps 9 in 10 of a transition’s frames over its whole length on every run, and catches one cut short', () => {
    const t = { kind: 'gl-ripple' as const, ms: 1000 };
    // Three runs, every frame: 59 after the first of each of 60.
    expect(
      transitionKept29({ runs: 3, frames: 177, ms: 2950, worst: 17, drawn: { 'gl-ripple': 3 } }, t),
    ).toBeCloseTo(1, 5);
    // Drawn as the Fade (no graphics chip): measured against the Fade's 500 ms.
    expect(
      transitionKept29({ runs: 3, frames: 87, ms: 1450, worst: 17, drawn: { dissolve: 3 } }, t),
    ).toBeCloseTo(1, 5);
    // A run cut short: smooth while it ran, but half its frames over its length.
    expect(
      transitionKept29({ runs: 3, frames: 87, ms: 1450, worst: 17, drawn: { 'gl-ripple': 3 } }, t),
    ).toBeCloseTo(90 / 180, 5);
    // Dropped frames while it ran.
    expect(
      transitionKept29({ runs: 3, frames: 120, ms: 2950, worst: 80, drawn: { 'gl-ripple': 3 } }, t),
    ).toBeCloseTo(120 / (2950 / (1000 / 60)), 5);
    // The stream's page draws 30 a second.
    expect(
      transitionKept29({ runs: 3, frames: 87, ms: 2950, worst: 34, drawn: { 'gl-ripple': 3 } }, t, 30),
    ).toBeCloseTo(87 / (2950 / (1000 / 30)), 5);
    expect(transitionKept29(undefined, t)).toBeNull();
    expect(transitionKept29({ runs: 0, frames: 0, ms: 0, worst: 0, drawn: {} }, t)).toBeNull();
  });

  it('each screen counts each transition by the one it was asked for, its runs apart, and what it drew it as', () => {
    let layers: Record<string, string>[] = [];
    let tick: ((t: number) => void) | null = null;
    const window: Record<string, unknown> = {};
    const document = {
      querySelectorAll: () =>
        layers.map((attrs) => ({ getAttribute: (name: string) => attrs[name] ?? null })),
    };
    runInNewContext(TRANSITIONS_29_COUNTER, {
      window,
      document,
      requestAnimationFrame: (f: (t: number) => void) => {
        tick = f;
      },
    });
    let t = 0;
    const frames = (n: number) => {
      for (let i = 0; i < n; i++) tick?.((t += 1000 / 60));
    };
    const fading = (requested: string, drawn: string): Record<string, string>[] => [
      // The warm-up's own slide layer draws no transition asked for: never counted.
      { 'data-transition': 'cut' },
      { 'data-transition-requested': requested, 'data-transition': drawn },
    ];
    for (const drawn of ['gl-ripple', 'dissolve']) {
      layers = fading('gl-ripple', drawn);
      frames(30);
      layers = [];
      frames(10);
    }
    const s = window['drashtiTransitions29'] as Record<string, { ms: number; worst: number }>;
    expect(Object.keys(s)).toEqual(['gl-ripple']);
    expect(s['gl-ripple']).toMatchObject({ runs: 2, frames: 58, drawn: { 'gl-ripple': 1, dissolve: 1 } });
    expect(s['gl-ripple']?.ms).toBeCloseTo((2 * 29 * 1000) / 60, 6);
    expect(s['gl-ripple']?.worst).toBeCloseTo(1000 / 60, 6);
  });

  describe.skipIf(!ffmpegHere(ffmpeg))('set up on a library, with FFmpeg', () => {
    it('makes two slides for each transition, each coming on by its own at its catalogue length, over a picture background', () => {
      dir = mkdtempSync(join(tmpdir(), 'drashti-perf-transitions-29-'));
      db = openDatabase(':memory:');
      const sent: EngineCommand[] = [];
      const run = startScenario('transitions-29', {
        db,
        mediaDir: dir,
        ffmpeg,
        engine: {
          dispatch: (command: EngineCommand) => {
            sent.push(command);
            return { ok: true as const, changed: true, rev: sent.length };
          },
        },
        outputs: () => [],
      });
      expect(run.slides).toEqual({ presentationId: null, everyMs: 2000 });
      expect(sent[0]?.type).toBe('setBackground');
      const repo = new PresentationRepo(db);
      const made = repo.list().find((p) => p.name === 'Placeholder perf alpha.29 transitions');
      const slides = repo.get(made?.id ?? '')?.groups.flatMap((g) => g.slides) ?? [];
      const rows = transitionRows29();
      expect(slides).toHaveLength(rows.length * 2);
      expect(slides.map((s) => s.transition)).toEqual(
        rows.flatMap((r) => [0, 1].map(() => ({ kind: r.kind, durationMs: r.ms }))),
      );
    });
  });
});
