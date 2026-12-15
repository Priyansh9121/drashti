import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdInputSchema } from '../../src/shared/lower-thirds';
import { ltMotion29, ltMotionIds29 } from '../../src/shared/lt-motion-29';
import type { LtMotion29 } from '../../src/shared/lt-motion-29/contract';
import { TRANSITION_KINDS, type TransitionKind } from '../../src/shared/model';
import { CATALOGUE_TRANSITIONS } from '../../src/shared/transition-registry';
import { TRANSITION_REWORKS } from '../../src/shared/transition-reworks-29';
import type { PageGlobals } from './helpers';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from './helpers';
import {
  drawPicture,
  engineState,
  goLive,
  halves,
  holdClock,
  makeSlides,
  setMovement,
  setTransition,
} from './placeholder-slides';
import { decodePng } from './png-decode';
import {
  clearCoverMarks,
  hideCover,
  lookAtLowerThird,
  lookAtTransition,
  type LowerThirdLook,
  type OrnamentCover,
  type TransitionLook,
} from './ui29-ornaments';

/*
 * BASICS point 12 on the built app's own screens (alpha.29): words and the user's own logo always sit above every
 * ornament, and no ornament is a symbol (the owner's rules; the review page's check, review/basics-ornaments.cjs,
 * measured its mock tiles only). Opt-in (tests/ui29-ornaments.playwright.config.ts), never in the default suite.
 * The probe is ui29-ornaments.ts; this file drives the real output:
 *
 * - Lower thirds: every registered alpha.29 motion (the reviewed 48, svg[data-lt-motion29] over the band), shown under
 *   its id with two placeholder lines (English and Gujarati), Bold, on a held clock through its in, its on-air loop and
 *   its out, without and with a logo; Calm and Reduced at a few moments; and once more in real time with the logo,
 *   where the GPU and Lottie faces (off while a clock is held) draw. Any ornament stacked above a shown word or the
 *   logo fails (the review's rule: an ornament layer above a word fails even where it is transparent there); each one
 *   found on a held clock is also hidden for a pixel comparison, reported beside it. Any text or picture in the layer
 *   that is neither its words nor the logo is a symbol and fails.
 * - Transitions: every transition kind, A to B, Bold, on a held clock. The lead's ruling (14 Dec): a transition may
 *   cross the words while it plays (reported, not a failure); at its end and in the hold the incoming words must be
 *   fully clear (drawn, not clipped, at least 95 % opaque, and nothing drawn over them), and a rework so from its
 *   declared word-entry readable time on (latestReadableMs, half its length for all 18:
 *   N/reports/ui29/motion/trans-b/TRANSITION-WORD-ENTRY-18-r2.json). Something stacked above the words there fails
 *   only where hiding it changes the words' pixels (a light layer with a reading hole is clear).
 *
 * UI29_ORNAMENTS_OUT=<file> writes every finding as JSON; LT29_MOTION_IDS / UI29_TRANSITION_KINDS (comma lists) narrow
 * the run. A section that checks no tile fails: an empty pass is not a clean one.
 */
test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const LINES = ['Placeholder name', 'ભૂમિકા · Placeholder role'] as const;
const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);
/** Three frames drawn after the clock moved (the held time reaches the page by IPC, then it draws). */
const settle = (page: Page) =>
  page.evaluate(async () => {
    for (let i = 0; i < 3; i++)
      await new Promise<void>((go) =>
        requestAnimationFrame(() => {
          go();
        }),
      );
  });
const report: Record<string, unknown> = {};
const save = () => {
  const file = process.env['UI29_ORNAMENTS_OUT'];
  if (file) writeFileSync(file, JSON.stringify(report, null, 1));
};

/** Hidden, does the cover change the word's pixels? Mean and largest channel difference over the word's box. */
async function pixelsUnder(page: Page, cover: OrnamentCover): Promise<{ mean: number; max: number }> {
  const view = page.viewportSize() ?? { width: 1920, height: 1080 };
  const x = Math.max(0, Math.floor(cover.rect.x));
  const y = Math.max(0, Math.floor(cover.rect.y));
  const clip = {
    x,
    y,
    width: Math.max(1, Math.min(view.width - x, Math.ceil(cover.rect.width))),
    height: Math.max(1, Math.min(view.height - y, Math.ceil(cover.rect.height))),
  };
  const shot = async () => decodePng(await page.screenshot({ clip, scale: 'css' }));
  const a = await shot();
  await page.evaluate(hideCover, { mark: cover.mark, hidden: true });
  await settle(page);
  const b = await shot();
  await page.evaluate(hideCover, { mark: cover.mark, hidden: false });
  let sum = 0;
  let max = 0;
  const n = Math.min(a.rgba.length, b.rgba.length);
  for (let i = 0; i < n; i += 4)
    for (let c = 0; c < 3; c++) {
      const d = Math.abs((a.rgba[i + c] ?? 0) - (b.rgba[i + c] ?? 0));
      sum += d;
      max = Math.max(max, d);
    }
  return { mean: Math.round((sum / Math.max(1, (n / 4) * 3)) * 100) / 100, max };
}

const listed = (name: string): string[] =>
  (process.env[name] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

interface LtFinding {
  id: string;
  pass: string;
  phase: string;
  ms: number;
  cover?: OrnamentCover;
  pixels?: { mean: number; max: number };
  symbol?: string;
}

test('BASICS 12: every alpha.29 lower-third motion keeps its words and the user logo above its ornaments, in, on air and out, and draws no symbol', async ({
  browserName: _browserName,
}, info) => {
  const asked = listed('LT29_MOTION_IDS');
  const ids = asked.length > 0 ? asked : [...ltMotionIds29()];
  const motions = ids.map((id) => {
    const motion = ltMotion29(id);
    if (!motion) throw new Error(`${id}: no LtMotion29 is registered`);
    return motion;
  });
  test.setTimeout(120_000 + motions.length * 25_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_CLOCK_HOLD: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  const findings: LtFinding[] = [];
  const tiles: Record<
    string,
    { moments: number; words: number; phases: string[]; overlay: boolean; logo: boolean }
  > = {};
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-fonts', 'ready', { timeout: 20_000 });
    // The user's own logo: a placeholder picture of two colours, a picture in the library (as Choose… adds it).
    const file = await drawPicture(
      win,
      info.outputPath('placeholder-logo.png'),
      halves('255, 153, 0', '16, 24, 40'),
      {
        width: 256,
        height: 256,
      },
    );
    const [logo] = await importAndGetIds(win, [file]);
    if (!logo) throw new Error('the placeholder logo was not added to the library');
    let n = 0;
    const inputOf = (id: string, withLogo: boolean) => ({
      ...lowerThirdInputSchema.parse({
        lines: [...LINES],
        look: DEFAULT_LOWER_THIRD_LOOK,
        where: 'hall',
        animation: id,
        ...(withLogo ? { logo: { media: logo } } : {}),
      }),
      id: `lt-orn12-${String(n++)}`,
    });
    const tile = (key: string) =>
      (tiles[key] ??= { moments: 0, words: 0, phases: [], overlay: false, logo: false });
    const note = async (
      motion: LtMotion29,
      pass: string,
      ms: number,
      look: LowerThirdLook,
      held: boolean,
    ) => {
      const t = tile(`${motion.id} | ${pass}`);
      t.moments++;
      t.words = Math.max(t.words, look.words);
      if (!t.phases.includes(look.phase)) t.phases.push(look.phase);
      t.overlay ||= look.overlay;
      t.logo ||= look.logo;
      for (const symbol of look.symbols)
        findings.push({ id: motion.id, pass, phase: look.phase, ms, symbol });
      for (const cover of look.covers) {
        const finding: LtFinding = { id: motion.id, pass, phase: look.phase, ms, cover };
        if (held && cover.shown > 0.01) finding.pixels = await pixelsUnder(out, cover);
        findings.push(finding);
      }
      if (look.covers.length > 0) await out.evaluate(clearCoverMarks);
    };
    const look = () => out.evaluate(lookAtLowerThird, [...LINES]);
    // Calm is the approved 250 ms in and 180 ms out (the owner's rule); Bold the item's own lengths.
    const lengths = (motion: LtMotion29, calm = false) => {
      const inLen = calm ? 250 : motion.owns.includes('in') ? motion.inMs : 1200;
      const outLen = calm ? 180 : motion.owns.includes('out') ? motion.outMs : 1200;
      const loop = motion.loopMs > 0 ? motion.loopMs : 2000;
      return { inLen, outLen, loop };
    };
    /** One motion on a held clock: its in, on air (through a loop) and out, at each moment probed. */
    const held = async (
      motion: LtMotion29,
      pass: string,
      withLogo: boolean,
      quick: boolean,
      calm = false,
    ) => {
      const { inLen, outLen, loop } = lengths(motion, calm);
      const ins = quick
        ? [0.5, 1].map((f) => f * inLen)
        : [...[0.05, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((f) => f * inLen), 600];
      const still = quick
        ? [inLen + 500]
        : [150, 400, 0.25 * loop, 0.5 * loop, 0.75 * loop, loop].map((v) => inLen + v);
      const outs = quick ? [0.5 * outLen] : [0.05, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9].map((f) => f * outLen);
      await holdClock(app, 0);
      await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(motion.id, withLogo) });
      const shownAt = (await engineState(win)).layers.lowerThird?.shownAt;
      if (shownAt === undefined) throw new Error(`${motion.id}: not shown`);
      await expect(out.getByTestId('lower-third-layer')).toHaveCount(1);
      if (withLogo)
        await expect
          .poll(() =>
            out
              .locator('[data-lt-logo] img')
              .evaluate((img) => (img as HTMLImageElement).naturalWidth)
              .catch(() => 0),
          )
          .toBeGreaterThan(0);
      for (const ms of [...ins, ...still]) {
        await holdClock(app, shownAt + ms);
        await settle(out);
        await note(motion, pass, ms, await look(), true);
      }
      await holdClock(app, shownAt + (still.at(-1) ?? inLen));
      await dispatch(win, { type: 'hideLowerThird' });
      const offAt = (await engineState(win)).lowerThirdOff?.at;
      if (offAt === undefined) throw new Error(`${motion.id}: not hidden`);
      for (const ms of outs) {
        await holdClock(app, offAt + ms);
        await settle(out);
        await note(motion, pass, -ms, await look(), true);
      }
      await holdClock(app, offAt + outLen + 2000);
      await expect(out.getByTestId('lower-third-layer')).toHaveCount(0);
      await holdClock(app, null);
    };
    /** One motion in real time (the GPU and Lottie faces draw): probed as fast as the page answers. */
    const live = async (motion: LtMotion29) => {
      const { inLen, outLen } = lengths(motion);
      await holdClock(app, null);
      await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(motion.id, true) });
      const start = Date.now();
      while (Date.now() - start < inLen + 1800)
        await note(motion, 'bold live, logo', Date.now() - start, await look(), false);
      await dispatch(win, { type: 'hideLowerThird' });
      const off = Date.now();
      while (Date.now() - off < outLen + 300)
        await note(motion, 'bold live, logo', off - Date.now(), await look(), false);
      await expect(out.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: 10_000 });
    };
    for (const motion of motions) {
      await setMovement(app, 'bold');
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
      await out.emulateMedia({ reducedMotion: 'no-preference' });
      await held(motion, 'bold held', false, false);
      await held(motion, 'bold held, logo', true, false);
      await live(motion);
      await setMovement(app, 'calm');
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'calm');
      await held(motion, 'calm held, logo', true, true, true);
      await setMovement(app, 'bold');
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
      await out.emulateMedia({ reducedMotion: 'reduce' });
      await held(motion, 'reduced held, logo', true, true);
      await out.emulateMedia({ reducedMotion: 'no-preference' });
    }
  } finally {
    report['lowerThirds'] = { ids: ids.length, tiles, findings };
    save();
    await app.close();
  }
  const failing = findings.filter((f) => f.symbol !== undefined || (f.cover && f.cover.shown > 0.01));
  const say = (f: LtFinding) =>
    f.symbol
      ? `${f.id} (${f.pass}, ${f.phase} ${String(f.ms)} ms): symbol ${f.symbol}`
      : `${f.id} (${f.pass}, ${f.phase} ${String(f.ms)} ms): “${f.cover?.word ?? ''}” under ${f.cover?.above ?? ''} (${String(Math.round((f.cover?.shown ?? 0) * 100))} % opaque${f.pixels ? `, pixels mean ${String(f.pixels.mean)} max ${String(f.pixels.max)}` : ''})`;
  // No empty pass: every motion was drawn, its words probed in, on air and out, its overlay and the logo seen.
  expect(ids.length, 'motions checked').toBeGreaterThanOrEqual(asked.length > 0 ? asked.length : 48);
  for (const id of ids) {
    const t = tiles[`${id} | bold held, logo`];
    expect(t?.words ?? 0, `${id}: words probed`).toBeGreaterThan(0);
    expect(t?.phases ?? [], `${id}: in, on air and out probed`).toEqual(
      expect.arrayContaining(['in', 'still', 'out']),
    );
    expect(t?.overlay, `${id}: its overlay svg[data-lt-motion29] drawn`).toBe(true);
    expect(t?.logo, `${id}: the logo probed`).toBe(true);
  }
  expect(failing.map(say), 'ornaments above words or the logo, and symbols').toEqual([]);
});

interface TxFinding {
  kind: string;
  dir: string;
  drawn: string;
  ms: number | 'hold';
  of: number;
  gate: boolean;
  what: 'cover' | 'faint' | 'clipped' | 'none' | 'symbol';
  word?: string;
  above?: string;
  shown?: number;
  points?: number;
  pixels?: { mean: number; max: number };
}

const reworkMs = new Map<string, number>(TRANSITION_REWORKS.map((r) => [r.kind, r.durationMs]));
const lengthOf = (kind: TransitionKind): number =>
  kind === 'cut'
    ? 0
    : (reworkMs.get(kind) ?? CATALOGUE_TRANSITIONS.find((c) => c.kind === kind)?.durationMs ?? 800);
/** The declared word-entry readable time, as a part of a rework's length (latestReadableMs, TRANSITION-WORD-ENTRY-18-r2). */
const REWORK_READABLE = 0.5;
const WORDS = ['Name · Role\nનામ · ભૂમિકા', 'Line · Name\nભૂમિકા · નામ'] as const;

test('BASICS 12: every transition leaves the incoming words fully clear at its end and in the hold (a rework from its readable time)', async () => {
  const asked = listed('UI29_TRANSITION_KINDS');
  const kinds = (asked.length > 0 ? asked : [...TRANSITION_KINDS]) as TransitionKind[];
  test.setTimeout(120_000 + kinds.length * 15_000);
  const { app } = await launchApp({
    DRASHTI_TEST_CLOCK_HOLD: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  const findings: TxFinding[] = [];
  const tiles: Record<string, { drawn: string[]; moments: number; words: number }> = {};
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    expect(
      await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off')),
    ).toMatchObject({ ok: true });
    const id = await makeSlides(
      win,
      'Placeholder ornaments 12',
      WORDS.map((text, index) => ({
        words: text,
        wordsColor: '#ffffff',
        background: index === 1 ? '#182b43' : '#2e1825',
      })),
      { kind: 'cut', durationMs: 0 },
    );
    await setUpScreen(win);
    const out = await outputPage(app);
    await outputReady(out);
    await setMovement(app, 'bold');
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
    await out.emulateMedia({ reducedMotion: 'no-preference' });
    const root = out.locator('[data-layer="slide"]').first();
    for (const kind of kinds) {
      const d = lengthOf(kind);
      await holdClock(app, null);
      await setTransition(win, id, { kind: 'cut', durationMs: 0 });
      expect((await goLive(win, id, 0)).ok).toBe(true);
      await expect(root).toHaveText(WORDS[0]);
      await expect(out.locator('[data-fading="true"]')).toHaveCount(0);
      await setTransition(win, id, { kind, durationMs: d });
      const rework = reworkMs.has(kind);
      const from = rework ? REWORK_READABLE * d : d;
      const span = (a: number) => [
        ...new Set([a, a + (d - a) / 3, a + (2 * (d - a)) / 3, d].map((v) => Math.round(v))),
      ];
      const gate = new Set(span(from));
      const during = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85].map((f) => Math.round(f * d));
      const moments =
        d === 0 ? [] : [...new Set([...during, ...span(Math.min(600, d)), ...gate])].sort((a, b) => a - b);
      const t: { drawn: string[]; moments: number; words: number } = { drawn: [], moments: 0, words: 0 };
      tiles[kind] = t;
      // A to B, then B back to A (the review checked both directions).
      for (const [dir, to] of [
        ['A→B', 1],
        ['B→A', 0],
      ] as const) {
        await holdClock(app, 0);
        expect((await goLive(win, id, to)).ok).toBe(true);
        const at = (await engineState(win)).layers.slide?.shownAt;
        if (at === undefined) throw new Error(`${kind} ${dir}: no transition clock`);
        for (const ms of [...moments, 'hold' as const]) {
          await holdClock(app, at + (ms === 'hold' ? d + 450 : ms));
          await settle(out);
          const look: TransitionLook = await out.evaluate(lookAtTransition);
          const g = ms === 'hold' || gate.has(ms);
          t.moments++;
          t.words = Math.max(t.words, look.words);
          if (look.transition && !t.drawn.includes(look.transition)) t.drawn.push(look.transition);
          const base = { kind, dir, drawn: look.transition, ms, of: d, gate: g };
          for (const symbol of look.symbols) findings.push({ ...base, what: 'symbol', above: symbol });
          if (look.none) findings.push({ ...base, what: 'none' });
          for (const f of look.faint) findings.push({ ...base, what: 'faint', word: f.word, shown: f.shown });
          for (const c of look.clipped)
            findings.push({ ...base, what: 'clipped', word: c.word, points: c.points });
          for (const c of look.covers) {
            const finding: TxFinding = {
              ...base,
              what: 'cover',
              word: c.word,
              above: c.above,
              shown: c.shown,
              points: c.points,
            };
            if (g) finding.pixels = await pixelsUnder(out, c);
            findings.push(finding);
          }
          if (look.covers.length > 0) await out.evaluate(clearCoverMarks);
        }
      }
    }
  } finally {
    report['transitions'] = { kinds: kinds.length, tiles, findings };
    save();
    await app.close();
  }
  const drawnOver = (f: TxFinding) => f.pixels !== undefined && (f.pixels.mean > 1 || f.pixels.max > 32);
  const failing = findings.filter(
    (f) => f.what === 'symbol' || (f.gate && (f.what !== 'cover' || drawnOver(f))),
  );
  const say = (f: TxFinding) =>
    `${f.kind} ${f.dir} (drawn ${f.drawn || 'settled'}) at ${String(f.ms)} of ${String(f.of)} ms: ${f.what}${f.word ? ` “${f.word}”` : ''}${f.above ? ` under ${f.above}` : ''}${f.shown !== undefined ? ` (${String(Math.round(f.shown * 100))} %)` : ''}${f.pixels ? `, pixels mean ${String(f.pixels.mean)} max ${String(f.pixels.max)}` : ''}`;
  expect(kinds.length, 'transition kinds checked').toBeGreaterThanOrEqual(
    asked.length > 0 ? asked.length : 67,
  );
  for (const kind of kinds)
    expect(tiles[kind]?.words ?? 0, `${kind}: incoming words probed`).toBeGreaterThan(0);
  expect(
    failing.map(say),
    'incoming words not fully clear at the end, in the hold or from a rework’s readable time',
  ).toEqual([]);
});
