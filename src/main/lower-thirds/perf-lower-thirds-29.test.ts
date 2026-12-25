import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { animationById } from '../../shared/lower-thirds/designs/lower-third-animations';
import { NEW_LOWER_THIRD_TEMPLATES_29 } from '../../shared/lower-thirds/designs/lower-third-designs-29';
import { templateDesign29 } from '../../shared/lower-thirds/templates/lower-third-template-data';
import { REVIEWED_LOWER_THIRD_TIERS_29 } from '../../shared/lower-thirds/lifecycle/lower-third-tier-data';
import { resolveLowerThirdTier } from '../../shared/lower-thirds/lifecycle/lower-third-tier';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdSchema } from '../../shared/lower-thirds/lower-thirds';
import { ltMotion29 } from '../../shared/lower-thirds/motion/kit';
import { isPerfScenario, PERF_SCENARIOS, startScenario } from '../performance/perf-scenarios';
import {
  COUNT,
  drawnLine,
  LOOP_HOLD_MS,
  lowerThirdsScenario,
  playedRows,
  rowRange,
  rowsIn,
  rowVerdict,
  scheduledMs,
  TAKEOVER_PAIRS,
  takeoverSeen,
} from './perf-lower-thirds';

/*
 * alpha.29's Pro and Max motion in the Performance check (the alpha.29 scope audit's row 13, 15 Dec 2026):
 * lower-thirds-29-pro plays the 48 reviewed motions as Pro draws them and a Pro takeover pair; lower-thirds-29-max the
 * six Max motions, the Max templates with their GPU volumes and a Max takeover pair. Every lower-thirds scenario now
 * plays its rows on screens moving Bold, each phase timed as the screens draw it there.
 */

const APP = join(__dirname, '..', '..', '..');
const REVIEWED = Object.entries(REVIEWED_LOWER_THIRD_TIERS_29);
const screens = [
  { fps: 60, name: 'the hall screen' },
  { fps: 30, name: 'the stream’s page' },
];

describe('the alpha.29 Pro and Max lower-thirds scenarios', () => {
  it('are scenarios of the check, and the Performance workflow offers them', () => {
    for (const name of ['lower-thirds-29-pro', 'lower-thirds-29-max', 'transitions-29', 'transitions-more'])
      expect(isPerfScenario(name), name).toBe(true);
    const workflow = readFileSync(join(APP, '.github', 'workflows', 'performance.yml'), 'utf8');
    const offered = /options:\s*\[([^\]]*)\]\s*default: none/u.exec(workflow)?.[1] ?? '';
    const options = offered
      .split(',')
      .map((o) => o.trim())
      .filter((o) => o !== '');
    // Every scenario of the check, and nothing else beside "none".
    expect(options.filter((o) => o !== 'none').sort()).toEqual([...PERF_SCENARIOS].sort());
  });

  it('lower-thirds-29-pro plays the 48 reviewed motions in their approved order, each its own in, loop and out', async () => {
    const rows = await playedRows('lower-thirds-29-pro');
    const motions = rows.filter((r) => r.measure === 'lifecycle');
    expect(REVIEWED).toHaveLength(48);
    expect(motions.map((r) => r.lowerThird.animation)).toEqual(REVIEWED.map(([id]) => id));
    for (const r of motions) {
      const id = r.lowerThird.animation;
      expect(r.row).toBe(`motion ${id} (Pro)`);
      expect(r.lowerThird.id).toBe(`perf-lt-motion-${id}`);
      expect(lowerThirdSchema.safeParse(r.lowerThird).success, id).toBe(true);
      expect(
        r.lowerThird.lines.every((l) => l.startsWith('Placeholder')),
        id,
      ).toBe(true);
      expect(r.holdMs).toBe(LOOP_HOLD_MS);
      // Its own tier (42 Pro, six Max drawn as their automatic Pro version), the reviewed motion its animation draws.
      expect(resolveLowerThirdTier(r.lowerThird).tier).toBe(REVIEWED_LOWER_THIRD_TIERS_29[id]);
      expect(animationById(id).reviewed?.id).toBe(id);
      const motion = ltMotion29(id);
      expect(motion, id).toBeDefined();
      // Each phase as a screen moving Bold draws it: the motion's own where it draws that phase.
      if (motion?.owns.includes('in')) expect(r.lengths.in, id).toBe(motion.inMs);
      if (motion?.owns.includes('out')) expect(r.lengths.out, id).toBe(motion.outMs);
      expect(r.lengths.in).toBeGreaterThan(0);
      expect(r.lengths.out).toBeGreaterThan(0);
    }
    expect(
      REVIEWED.filter(([, tier]) => tier === 'max')
        .map(([id]) => id)
        .sort(),
    ).toEqual(['beam-gl', 'gold-sparks', 'gold-thread', 'particles-gl', 'ribbon-gl', 'ribbon-wave']);
  });

  it('lower-thirds-29-max plays the six Max motions, every Max template with GPU volumes, and nothing else but a Max takeover', async () => {
    const rows = await playedRows('lower-thirds-29-max');
    const motions = rows.filter((r) => r.row.startsWith('motion '));
    expect(motions.map((r) => r.lowerThird.animation)).toEqual(
      REVIEWED.filter(([, tier]) => tier === 'max').map(([id]) => id),
    );
    for (const r of motions) {
      expect(r.lowerThird.id).toBe(`perf-lt-max-${r.lowerThird.animation}`);
      expect(resolveLowerThirdTier(r.lowerThird).tier).toBe('max');
      expect(ltMotion29(r.lowerThird.animation)?.gpu?.length ?? 0).toBeGreaterThan(0);
      expect(r.measure).toBe('lifecycle');
    }
    const templates = rows.filter((r) => r.row.startsWith('template '));
    // Every alpha.29 template whose design has GPU volumes, each Max, its complete design as the gallery keeps it.
    const withVolumes = NEW_LOWER_THIRD_TEMPLATES_29.filter(
      (t) => (templateDesign29(t.input.look.style)?.gpu?.sceneGraph.length ?? 0) > 0,
    );
    expect(withVolumes.length).toBe(80);
    expect(templates.map((r) => r.row)).toEqual(withVolumes.map((t) => `template ${t.id} (Max)`));
    for (const r of templates) {
      const t = withVolumes.find((w) => r.row === `template ${w.id} (Max)`);
      expect(r.lowerThird).toEqual({ ...t?.input, id: 'perf-lt-max-template-' + (t?.id ?? '') });
      expect(resolveLowerThirdTier(r.lowerThird).tier).toBe('max');
      expect(r.measure).toBe('lifecycle');
      expect(r.holdMs).toBe(LOOP_HOLD_MS);
      // A template draws its own in and out, Bold.
      const own = animationById(r.lowerThird.animation).template;
      expect(r.lengths).toMatchObject({ in: own?.inMs, out: own?.outMs });
    }
    expect(rows).toHaveLength(motions.length + templates.length + 1);
    expect(rows.at(-1)?.measure).toBe('takeover');
  });

  it('each ends with a takeover pair: one up, then the next put up over it, whose takeover is measured', async () => {
    for (const [set, as] of [
      ['lower-thirds-29-pro', 'pro'],
      ['lower-thirds-29-max', 'max'],
    ] as const) {
      const pair = (await playedRows(set)).filter((r) => r.measure === 'takeover');
      expect(pair).toHaveLength(1);
      const [p] = pair;
      const { from, to } = TAKEOVER_PAIRS[as];
      expect(p?.before?.lowerThird.animation).toBe(from);
      expect(p?.lowerThird.animation).toBe(to);
      // Two lower thirds of their own: the engine's takeover is one going up over another (engine/show/reducer.ts).
      expect(p?.before?.lowerThird.id).not.toBe(p?.lowerThird.id);
      expect(resolveLowerThirdTier(p?.lowerThird).tier).toBe(as);
      expect(resolveLowerThirdTier(p?.before?.lowerThird).tier).toBe(as);
      // Bold, the incoming motion's own takeover (600 ms for every reviewed motion).
      expect(p?.lengths.takeover).toBe(ltMotion29(to)?.takeoverMs);
      expect(p?.lengths.takeover).toBe(600);
      expect(lowerThirdSchema.safeParse(p?.lowerThird).success).toBe(true);
      expect(lowerThirdSchema.safeParse(p?.before?.lowerThird).success).toBe(true);
    }
  });

  it('each new set’s rows take under five minutes as it plays them, and no row is played twice in a set', async () => {
    for (const set of ['lower-thirds-29-pro', 'lower-thirds-29-max'] as const) {
      const rows = await playedRows(set);
      expect(scheduledMs(rows), set).toBeLessThanOrEqual(5 * 60_000);
      expect(new Set(rows.map((r) => r.row)).size, set).toBe(rows.length);
      expect(new Set(rows.map((r) => r.lowerThird.id)).size, set).toBe(rows.length);
    }
  });

  it('times every lower-thirds row as a screen moving Bold draws it: a Standard one is the 250/180 fade', async () => {
    const all = [
      ...(await playedRows('lower-thirds')),
      ...(await playedRows('lower-thirds-more')),
      ...(await playedRows('lower-thirds-29')),
      ...(await playedRows('lower-thirds-29-more')),
    ];
    const standard = all.filter((r) => resolveLowerThirdTier(r.lowerThird).tier === 'standard');
    expect(standard.length).toBeGreaterThan(0);
    for (const r of standard)
      if (resolveLowerThirdTier(r.lowerThird).drawing === 'tiered')
        expect(r.lengths, r.row).toMatchObject({ in: 250, out: 180, takeover: 0 });
    // alpha.29's Standard templates are among them (each a still design: the 250/180 fade only).
    expect(standard.some((r) => r.set === 'lower-thirds-29' || r.set === 'lower-thirds-29-more')).toBe(true);
  });
});

describe('the alpha.29 rows’ verdicts', () => {
  const lowerThird = (id: string) => ({
    id,
    lines: ['Placeholder name', 'Placeholder title'],
    look: DEFAULT_LOWER_THIRD_LOOK,
    where: 'both' as const,
    animation: 'plate-iris',
  });

  it('a lifecycle row keeps 9 in 10 of its in, its held loop and its out, each on every screen', () => {
    const p = {
      measure: 'lifecycle' as const,
      lowerThird: lowerThird('perf-lt-motion-plate-iris'),
      lengths: { in: 900, out: 420, takeover: 600 },
    };
    const smooth = rowVerdict(
      p,
      [
        {
          'motion-plate-iris|in': { frames: 53, ms: 890, worst: 17 },
          'motion-plate-iris|held': { frames: 71, ms: 1190, worst: 17 },
          'motion-plate-iris|out': { frames: 24, ms: 410, worst: 17 },
        },
        {
          'motion-plate-iris|in': { frames: 26, ms: 890, worst: 34 },
          'motion-plate-iris|held': { frames: 35, ms: 1190, worst: 34 },
          'motion-plate-iris|out': { frames: 12, ms: 410, worst: 34 },
        },
      ],
      screens,
    );
    expect(smooth.smooth).toBe(true);
    // Its loop dropping frames while held is caught, even with a smooth in and out.
    const loopDips = rowVerdict(
      p,
      [
        {
          'motion-plate-iris|in': { frames: 53, ms: 890, worst: 17 },
          'motion-plate-iris|held': { frames: 40, ms: 1190, worst: 120 },
          'motion-plate-iris|out': { frames: 24, ms: 410, worst: 17 },
        },
      ],
      screens,
    );
    expect(loopDips).toMatchObject({ where: 'the hall screen', smooth: false });
    expect(loopDips.worst).toBeCloseTo(40 / (1190 / (1000 / 60)), 5);
    // An in cut short (a 250 ms fade where its own 900 ms in was due) is caught by its full length.
    const short = rowVerdict(
      p,
      [
        {
          'motion-plate-iris|in': { frames: 14, ms: 240, worst: 17 },
          'motion-plate-iris|held': { frames: 71, ms: 1190, worst: 17 },
          'motion-plate-iris|out': { frames: 24, ms: 410, worst: 17 },
        },
      ],
      screens,
    );
    expect(short.worst).toBeCloseTo(15 / 54, 5);
    // Its loop never seen held is unseen.
    expect(rowVerdict(p, [{ 'motion-plate-iris|in': { frames: 53, ms: 890, worst: 17 } }], screens)).toEqual({
      worst: null,
      where: 'the hall screen',
      smooth: false,
    });
  });

  it('a takeover row is its takeover where the screen drew one, else its in, against that one’s length', () => {
    const id = 'perf-lt-takeover-pro-hairline-centre-to-plate-iris';
    const p = {
      measure: 'takeover' as const,
      lowerThird: lowerThird(id),
      lengths: { in: 900, out: 420, takeover: 600 },
    };
    const key = id.slice(8);
    const drawn = { [`${key}|takeover`]: { frames: 35, ms: 590, worst: 17 } };
    expect(takeoverSeen(drawn, key)).toBe('takeover');
    expect(rowVerdict(p, [drawn], screens)).toMatchObject({ smooth: true });
    // No takeover on the screens: the next one's in plays, measured against its own in.
    const asIn = { [`${key}|in`]: { frames: 53, ms: 890, worst: 17 } };
    expect(takeoverSeen(asIn, key)).toBe('in');
    expect(rowVerdict(p, [asIn], screens)).toMatchObject({ smooth: true });
    const cut = { [`${key}|in`]: { frames: 20, ms: 340, worst: 17 } };
    expect(rowVerdict(p, [cut], screens).smooth).toBe(false);
    expect(takeoverSeen({}, key)).toBeNull();
    expect(rowVerdict(p, [{}], screens)).toEqual({ worst: null, where: 'the hall screen', smooth: false });
  });

  it('says what a screen drew for a row with Max volumes: Max, Pro and why, or the share of each', () => {
    expect(drawnLine(undefined)).toBeNull();
    expect(drawnLine({ max: 0, pro: 0, why: '' })).toBeNull();
    expect(drawnLine({ max: 120, pro: 0, why: '' })).toBe('Max');
    expect(drawnLine({ max: 0, pro: 120, why: 'no-gpu' })).toBe('Pro (no-gpu)');
    expect(drawnLine({ max: 90, pro: 30, why: 'failed' })).toBe('Max 75%, Pro (failed)');
  });
});

/** A page as COUNT sees it: lower-third layers, each with its attributes and, inside it, a Max volume or none. */
function page() {
  interface Layer {
    attrs: Record<string, string>;
    volume?: Record<string, string>;
  }
  let layers: Layer[] = [];
  let tick: ((t: number) => void) | null = null;
  const attr = (attrs: Record<string, string>) => (name: string) => attrs[name] ?? null;
  const window: Record<string, unknown> = {};
  const document = {
    querySelectorAll: () =>
      layers.map((l) => ({
        getAttribute: attr(l.attrs),
        querySelector: () => (l.volume ? { getAttribute: attr(l.volume) } : null),
      })),
  };
  const requestAnimationFrame = (f: (t: number) => void) => {
    tick = f;
  };
  // The page's own script, run as the page runs it.
  runInNewContext(COUNT, { window, document, requestAnimationFrame });
  return {
    window,
    show: (next: Layer[]) => {
      layers = next;
    },
    frame: (t: number) => tick?.(t),
  };
}

describe('each screen’s counter (COUNT)', () => {
  it('counts an alpha.29 row’s in, held loop and out apart, and what it drew of its Max volumes', () => {
    const p = page();
    const layer = (phase: string, volume?: Record<string, string>) => ({
      attrs: { 'data-lt-id': 'perf-lt-max-gold-sparks', 'data-lt-phase': phase },
      ...(volume ? { volume } : {}),
    });
    let t = 0;
    const frames = (n: number) => {
      for (let i = 0; i < n; i++) p.frame((t += 1000 / 60));
    };
    p.show([layer('in', { 'data-lt29-max-volume': 'max' })]);
    frames(10);
    p.show([layer('still', { 'data-lt29-max-volume': 'pro', 'data-lt29-max-reason': 'no-gpu' })]);
    frames(20);
    p.show([layer('out')]);
    frames(5);
    p.show([]);
    frames(2);
    const s = p.window['drashtiLowerThirdFrames'] as Record<string, { frames: number }>;
    expect(Object.keys(s).sort()).toEqual([
      'max-gold-sparks|held',
      'max-gold-sparks|in',
      'max-gold-sparks|out',
    ]);
    expect(s['max-gold-sparks|in']?.frames).toBe(9);
    expect(s['max-gold-sparks|held']?.frames).toBe(19);
    expect(p.window['drashtiLowerThirdDrawn']).toEqual({
      'max-gold-sparks': { max: 10, pro: 20, why: 'no-gpu' },
    });
  });

  it('counts a takeover by the incoming layer, while both are on the page', () => {
    const p = page();
    let t = 0;
    const frames = (n: number) => {
      for (let i = 0; i < n; i++) p.frame((t += 1000 / 60));
    };
    p.show([
      {
        attrs: {
          'data-lt-id': 'perf-lt-takeover-pro-from-a',
          'data-lt-phase': 'still',
          'data-lt-replacement-role': 'from',
        },
      },
      {
        attrs: {
          'data-lt-id': 'perf-lt-takeover-pro-a-to-b',
          'data-lt-phase': 'still',
          'data-lt-replacement-role': 'to',
        },
      },
    ]);
    frames(36);
    p.show([{ attrs: { 'data-lt-id': 'perf-lt-takeover-pro-a-to-b', 'data-lt-phase': 'still' } }]);
    frames(3);
    const s = p.window['drashtiLowerThirdFrames'] as Record<string, { frames: number }>;
    expect(s['takeover-pro-a-to-b|takeover']?.frames).toBe(35);
    expect(s['takeover-pro-from-a|held']).toBeUndefined();
    // An older row's move stays one figure, as before.
    const q = page();
    q.show([{ attrs: { 'data-lt-id': 'perf-lt-style-box', 'data-lt-phase': 'in' } }]);
    q.frame(0);
    q.frame(17);
    q.show([{ attrs: { 'data-lt-id': 'perf-lt-style-box', 'data-lt-phase': 'out' } }]);
    q.frame(34);
    q.show([]);
    q.frame(51);
    expect(Object.keys(q.window['drashtiLowerThirdFrames'] as object)).toEqual(['style-box|moving']);
  });
});

describe('the lower-thirds scenarios on the screens', () => {
  it('play their rows on screens moving Bold, then put them back to Calm; lower-thirds-29-pro tells each screen it has no graphics chip meanwhile, then as it was', async () => {
    const moved: string[] = [];
    const run: string[] = [];
    const sent: string[] = [];
    const screen = {
      webContents: {
        executeJavaScript: (code: string) => {
          run.push(code);
          return Promise.resolve(null);
        },
      },
    };
    const scenario = startScenario('lower-thirds-29-pro', {
      db: null as never,
      mediaDir: '',
      ffmpeg: null,
      engine: {
        dispatch: (command) => {
          sent.push(command.type);
          if (command.type === 'showLowerThird') moved.push(`show ${command.lowerThird.id}`);
          return { ok: true as const, changed: true, rev: sent.length };
        },
      },
      outputs: () => [screen as never],
      setMovement: (m) => moved.push(m),
    });
    // The rows, at no speed: every wait over at once.
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      await scenario.begin();
      const ended = scenario.end();
      await vi.runAllTimersAsync();
      await ended;
    } finally {
      vi.useRealTimers();
    }
    expect(moved[0]).toBe('bold');
    expect(moved.at(-1)).toBe('calm');
    expect(moved.filter((m) => m.startsWith('show ')).length).toBe(48 + 2);
    const noChip = run.findIndex((c) => c.includes("root.dataset.chip = 'no'"));
    const back = run.findIndex((c) => c.includes('drashtiPerfChipWas;'));
    expect(noChip).toBeGreaterThan(0);
    expect(back).toBeGreaterThan(noChip);
  });
});

describe('a run of a set’s rows (DRASHTI_PERF_ROWS, local runs only)', () => {
  it('takes "first-last", counted from 1, else every row', () => {
    expect(rowRange('7-36')).toEqual({ first: 7, last: 36 });
    expect(rowRange('5-5')).toEqual({ first: 5, last: 5 });
    for (const v of [undefined, '', '0-3', '9-2', '7', '7-', '-3', 'a-b', ' 7-36', '7-36 '])
      expect(rowRange(v), String(v)).toBeNull();
    expect(rowsIn(['a', 'b', 'c', 'd'], { first: 2, last: 3 })).toEqual(['b', 'c']);
    expect(rowsIn(['a', 'b'], { first: 2, last: 9 })).toEqual(['b']);
    expect(rowsIn(['a', 'b'], null)).toEqual(['a', 'b']);
  });

  it('plays only that run of lower-thirds-29-max’s rows, in their order, and its summary says which', async () => {
    const shown: string[] = [];
    const screen = { webContents: { executeJavaScript: () => Promise.resolve(null) } };
    const all = await playedRows('lower-thirds-29-max');
    const scenario = lowerThirdsScenario(
      {
        db: null as never,
        mediaDir: '',
        ffmpeg: null,
        engine: {
          dispatch: (command) => {
            if (command.type === 'showLowerThird') shown.push(command.lowerThird.id);
            return { ok: true as const, changed: true, rev: shown.length };
          },
        },
        outputs: () => [screen as never],
      },
      'lower-thirds-29-max',
      { first: 7, last: 36 },
    );
    // The rows, at no speed: every wait over at once.
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { summary } = await (async () => {
      try {
        await scenario.begin();
        const ended = scenario.end();
        await vi.runAllTimersAsync();
        return await ended;
      } finally {
        vi.useRealTimers();
      }
    })();
    expect(shown).toEqual(all.slice(6, 36).map((p) => p.lowerThird.id));
    expect(shown.every((id) => id.startsWith('perf-lt-max-template-'))).toBe(true);
    expect(summary).toContain(`30 rows, rows 7–36 of ${String(all.length)} (DRASHTI_PERF_ROWS) in `);
  });
});
