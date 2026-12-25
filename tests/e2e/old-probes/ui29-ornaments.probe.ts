import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { animationById, cutIntoUnits } from '../../../src/shared/lower-thirds/designs/lower-third-animations';
import { lowerThirdLiveLength } from '../../../src/shared/lower-thirds/lifecycle/lower-third-live';
import { TEMPLATE_DESIGNS_29 } from '../../../src/shared/lower-thirds/templates/lower-third-template-data';
import { LEGACY_LOWER_THIRD_TEMPLATES } from '../../../src/shared/lower-thirds/templates/lower-third-templates';
import { resolveLowerThirdTier } from '../../../src/shared/lower-thirds/lifecycle/lower-third-tier';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  lowerThirdInputSchema,
  type LowerThirdInput,
} from '../../../src/shared/lower-thirds/lower-thirds';
import { shownLines } from '../../../src/shared/lower-thirds/lower-third-words';
import type { Movement } from '../../../src/shared/controls/looks';
import { ltMotion29, ltMotionIds29 } from '../../../src/shared/lower-thirds/motion/kit';
import type { LtMotion29 } from '../../../src/shared/lower-thirds/motion/kit/contract';
import { TRANSITION_KINDS, type TransitionKind } from '../../../src/shared/slides/model';
import { CATALOGUE_TRANSITIONS } from '../../../src/shared/slides/transition-registry';
import { TRANSITION_REWORKS } from '../../../src/shared/slides/transition-reworks';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import {
  drawPicture,
  engineState,
  goLive,
  halves,
  holdClock,
  makeSlides,
  setMovement,
  setTransition,
} from '../helpers/shows/placeholder-slides';
import { decodePng } from '../helpers/seeing/png-decode';
import { streamPage } from '../helpers/shows/stream-helpers';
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
 * ornament, no ornament is a symbol, and the end state is clear (the owner's rules; the review page's check,
 * review/basics-ornaments.cjs, measured its mock tiles only). Opt-in (tests/settings/ornaments.playwright.config.ts),
 * never in the default suite. The probe is ui29-ornaments.ts; this file drives the real screens: the hall's output
 * window, and the stream's Program (its offscreen page, the 1920 × 1080 picture fitted to its window) beside it, both
 * on the same held clock, probed at the same moments.
 *
 * - Lower-third motions: every registered alpha.29 motion (the reviewed 48, svg[data-lt-motion29] over the band), shown
 *   under its id with two placeholder lines (English and Gujarati), Bold, on a held clock through its in, its on-air
 *   loop and its out, without and with a logo; Calm and Reduced at a few moments; and once more in real time with the
 *   logo, where the GPU and Lottie faces (off while a clock is held) draw. Any ornament stacked above a shown word or
 *   the logo fails (the review's rule: an ornament layer above a word fails even where it is transparent there); those
 *   found at a moment on a held clock are also hidden for a pixel comparison of their words' boxes, reported beside
 *   them. Any text or picture in the layer that is neither its words nor the logo is a symbol and fails. On air
 *   (settled), every line is drawn whole, at least 95 % opaque and not clipped, the logo too; once out, nothing of it
 *   is left on either screen.
 * - Templates: the same checks for every template in the gallery, shown with placeholder words and a logo: the 200
 *   alpha.29 templates (their own authored scenes; Max ones with their GPU volumes) and the 108 saved before them (the
 *   original gallery, the 22 alpha.28 designs among them, each playing its own choreography: all 22).
 * - Transitions: every transition kind, A to B and back, Bold, on a held clock, on the hall and on the stream's Slides
 *   layout. The lead's ruling (14 Dec): a transition may cross the words while it plays (reported, not a failure); at
 *   its end and in the hold the incoming words must be fully clear (drawn, not clipped, at least 95 % opaque, and
 *   nothing drawn over them), and a rework so from its declared word-entry readable time on (latestReadableMs, half its
 *   length for all 18: N/reports/ui29/motion/trans-b/TRANSITION-WORD-ENTRY-18-r2.json). Something stacked above the
 *   words there fails only where hiding it changes the words' pixels (a light layer with a reading hole is clear).
 *
 * UI29_ORNAMENTS_OUT=<file> writes every finding as JSON. UI29_TEMPLATE_FINE=1 probes every twentieth of each
 * template's in and out. UI29_ORN_SLICE=<from>:<to> runs that part of a test's list
 * (to keep each run short); LT29_MOTION_IDS / UI29_TEMPLATE_IDS / UI29_TRANSITION_KINDS (comma lists) narrow it by
 * name. A section that checks no tile fails: an empty pass is not a clean one.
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

interface Pixels {
  mean: number;
  max: number;
  /** The comparison could not be made (the screen could not be photographed): not proof of a clear word. */
  error?: string;
}

/**
 * Hidden, do these covers change their words' pixels? The whole screen is photographed with them, then with all of them
 * hidden (visibility only), and each word's box compared: mean and largest channel difference. Whole-screen shots: a
 * clipped shot of the stream's offscreen page does not come back as that part of its picture.
 */
async function pixelsUnder(page: Page, covers: readonly OrnamentCover[]): Promise<Pixels[]> {
  const shot = async () => decodePng(await page.screenshot({ scale: 'css', timeout: 15_000 }));
  try {
    const a = await shot();
    for (const cover of covers) await page.evaluate(hideCover, { mark: cover.mark, hidden: true });
    await settle(page);
    const b = await shot();
    return covers.map(({ rect }) => {
      let sum = 0;
      let max = 0;
      let n = 0;
      const x0 = Math.max(0, Math.floor(rect.x));
      const y0 = Math.max(0, Math.floor(rect.y));
      const x1 = Math.min(a.width, b.width, Math.ceil(rect.x + rect.width));
      const y1 = Math.min(a.height, b.height, Math.ceil(rect.y + rect.height));
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++)
          for (let c = 0; c < 3; c++) {
            const d = Math.abs(
              (a.rgba[(y * a.width + x) * 4 + c] ?? 0) - (b.rgba[(y * b.width + x) * 4 + c] ?? 0),
            );
            sum += d;
            max = Math.max(max, d);
            n++;
          }
      if (n === 0) return { mean: -1, max: -1, error: 'the word is outside the screen’s picture' };
      return { mean: Math.round((sum / n) * 100) / 100, max };
    });
  } catch (error) {
    return covers.map(() => ({ mean: -1, max: -1, error: String(error).slice(0, 160) }));
  } finally {
    for (const cover of covers) await page.evaluate(hideCover, { mark: cover.mark, hidden: false });
  }
}

const listed = (name: string): string[] =>
  (process.env[name] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
/** The part of a list this run takes (UI29_ORN_SLICE=<from>:<to>), else all of it. */
const sliced = <T>(all: readonly T[]): T[] => {
  const m = /^(\d+):(\d+)$/u.exec(process.env['UI29_ORN_SLICE'] ?? '');
  return m ? all.slice(Number(m[1]), Number(m[2])) : [...all];
};

interface Surface {
  name: 'hall' | 'stream';
  page: Page;
}

/** The stream's Program page, opened from the operator window and drawn (no camera: the Camera layout over black). */
async function openStream(app: ElectronApplication, win: Page): Promise<Page> {
  await win.getByTestId('open-stream').click();
  const program = await streamPage(app);
  await expect(program.getByTestId('program-root')).toHaveAttribute('data-fonts', 'ready', {
    timeout: 30_000,
  });
  await expect(program.getByTestId('program-root')).not.toHaveAttribute('data-warm-up', 'warming', {
    timeout: 30_000,
  });
  return program;
}

/** Every screen group Bold or Calm, and both screens showing it. */
async function moveAll(app: ElectronApplication, surfaces: readonly Surface[], movement: Movement) {
  await setMovement(app, movement);
  for (const s of surfaces)
    await expect(s.page.getByTestId(s.name === 'hall' ? 'output-root' : 'program-root')).toHaveAttribute(
      'data-movement',
      movement,
    );
}

/** The logo's picture decoded on a screen. */
const logoDrawn = (page: Page) =>
  expect
    .poll(() =>
      page
        .locator('[data-lt-logo] img')
        .first()
        .evaluate((img) => (img as HTMLImageElement).naturalWidth)
        .catch(() => 0),
    )
    .toBeGreaterThan(0);

/**
 * On air, settled: every line drawn whole (in the text drawn at least 95 % opaque), each word box at least 95 % opaque
 * and drawn at every grid point (not clipped), and the logo so too when it has one.
 */
function unsettled(look: LowerThirdLook, lines: readonly string[], withLogo: boolean): string[] {
  const problems: string[] = [];
  for (const r of look.read) {
    const what = r.word === '(logo)' ? 'the logo' : `“${r.word}”`;
    if (r.shown < 0.95) problems.push(`${what} ${String(Math.round(r.shown * 100))} % opaque`);
    if (r.hit < r.of) problems.push(`${what} clipped (${String(r.hit)} of ${String(r.of)} points drawn)`);
  }
  for (const line of lines)
    if (line.trim() !== '' && !look.text.includes(line.replace(/\s+/gu, '')))
      problems.push(`line not drawn whole: “${line}”`);
  if (withLogo && !look.logo) problems.push('the logo not drawn');
  return problems;
}

interface LtFinding {
  id: string;
  surface: Surface['name'];
  pass: string;
  phase: string;
  ms: number | 'end';
  cover?: OrnamentCover;
  pixels?: Pixels;
  symbol?: string;
  /** On air, settled, a line, a word or the logo not fully drawn. */
  settled?: string;
  /** Still on the screen once its out is over. */
  left?: boolean;
}

interface LtTile {
  moments: number;
  words: number;
  phases: string[];
  overlay: boolean;
  logo: boolean;
  /** The ornament parts seen drawn (a Max light, GPU volumes, a flare…). */
  parts: string[];
}

/** A real-time pass's clock: held at the moment a cover is found (for its pixel evidence), then let go. */
interface Freeze {
  hold(): Promise<void>;
  release(): Promise<void>;
}

/** The probe for one test's lower thirds: notes each moment on each screen, finds, and says what fails. */
function lowerThirdNotes(lines: () => readonly string[]) {
  const findings: LtFinding[] = [];
  const tiles: Record<string, LtTile> = {};
  const tile = (key: string) =>
    (tiles[key] ??= { moments: 0, words: 0, phases: [], overlay: false, logo: false, parts: [] });
  const note = async (
    id: string,
    surface: Surface,
    pass: string,
    ms: number,
    look: LowerThirdLook,
    held: boolean | Freeze,
    settled: { logo: boolean } | null,
  ) => {
    const t = tile(`${id} | ${surface.name} ${pass}`);
    t.moments++;
    t.words = Math.max(t.words, look.words);
    if (!t.phases.includes(look.phase)) t.phases.push(look.phase);
    t.overlay ||= look.overlay;
    t.logo ||= look.logo;
    for (const part of look.parts) if (!t.parts.includes(part)) t.parts.push(part);
    const base = { id, surface: surface.name, pass, phase: look.phase, ms };
    for (const symbol of look.symbols) findings.push({ ...base, symbol });
    // In real time (a Freeze), the clock is held where a shown cover was found, for its pixel evidence, then let go.
    const shown = held !== false ? look.covers.filter((cover) => cover.shown > 0.01) : [];
    let pixels: Pixels[] = [];
    if (shown.length > 0 && typeof held !== 'boolean') {
      await held.hold();
      await settle(surface.page);
      pixels = await pixelsUnder(surface.page, shown);
      await held.release();
    } else if (shown.length > 0) pixels = await pixelsUnder(surface.page, shown);
    for (const cover of look.covers) {
      const finding: LtFinding = { ...base, cover };
      const p = pixels[shown.indexOf(cover)];
      if (p) finding.pixels = p;
      findings.push(finding);
    }
    if (look.covers.length > 0) await surface.page.evaluate(clearCoverMarks);
    if (settled && look.phase === 'still')
      for (const problem of unsettled(look, lines(), settled.logo))
        findings.push({ ...base, settled: problem });
  };
  /** At a moment on a held clock: both screens drawn, then probed. */
  const at = async (
    app: ElectronApplication,
    surfaces: readonly Surface[],
    id: string,
    pass: string,
    clock: number,
    ms: number,
    settled: { logo: boolean } | null,
  ) => {
    await holdClock(app, clock);
    await Promise.all(surfaces.map((s) => settle(s.page)));
    const looks = await Promise.all(surfaces.map((s) => s.page.evaluate(lookAtLowerThird, [...lines()])));
    for (const [i, s] of surfaces.entries()) {
      const look = looks[i];
      if (look) await note(id, s, pass, ms, look, true, settled);
    }
  };
  /** Once out: nothing of it left on either screen. */
  const gone = async (surfaces: readonly Surface[], id: string, pass: string) => {
    for (const s of surfaces) {
      const left = await expect(s.page.getByTestId('lower-third-layer'))
        .toHaveCount(0, { timeout: 5000 })
        .then(
          () => false,
          () => true,
        );
      if (left) findings.push({ id, surface: s.name, pass, phase: 'gone', ms: 'end', left: true });
    }
  };
  const failing = () =>
    findings.filter(
      (f) =>
        f.symbol !== undefined ||
        f.settled !== undefined ||
        f.left === true ||
        (f.cover !== undefined && f.cover.shown > 0.01),
    );
  const say = (f: LtFinding) => {
    const where = `${f.id} (${f.surface}, ${f.pass}, ${f.phase} ${String(f.ms)} ms)`;
    if (f.symbol) return `${where}: symbol ${f.symbol}`;
    if (f.settled) return `${where}: on air, ${f.settled}`;
    if (f.left) return `${where}: still on the screen once out`;
    return `${where}: “${f.cover?.word ?? ''}” under ${f.cover?.above ?? ''} (${String(Math.round((f.cover?.shown ?? 0) * 100))} % opaque${f.pixels ? `, pixels mean ${String(f.pixels.mean)} max ${String(f.pixels.max)}${f.pixels.error ? ` (${f.pixels.error})` : ''}` : ''})`;
  };
  return { findings, tiles, note, at, gone, failing, say };
}

test('BASICS 12: every alpha.29 lower-third motion keeps its words and the user logo above its ornaments, in, on air and out, on the hall and the stream, draws no symbol and leaves nothing', async ({
  browserName: _browserName,
}, info) => {
  const asked = listed('LT29_MOTION_IDS');
  const ids = asked.length > 0 ? asked : sliced(ltMotionIds29());
  const motions = ids.map((id) => {
    const motion = ltMotion29(id);
    if (!motion) throw new Error(`${id}: no LtMotion29 is registered`);
    return motion;
  });
  test.setTimeout(150_000 + motions.length * 55_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_CLOCK_HOLD: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  const probe = lowerThirdNotes(() => LINES);
  /** Real-time runs taken again because a phase was not sampled (each said in the report). */
  const liveRuns: string[] = [];
  let surfaces: Surface[] = [];
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await outputReady(out);
    const program = await openStream(app, win);
    surfaces = [
      { name: 'hall', page: out },
      { name: 'stream', page: program },
    ];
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
        where: 'both',
        animation: id,
        ...(withLogo ? { logo: { media: logo } } : {}),
      }),
      id: `lt-orn12-${String(n++)}`,
    });
    // Calm is the approved 250 ms in and 180 ms out (the owner's rule); Bold the item's own lengths.
    const lengths = (motion: LtMotion29, calm = false) => {
      const inLen = calm ? 250 : motion.owns.includes('in') ? motion.inMs : 1200;
      const outLen = calm ? 180 : motion.owns.includes('out') ? motion.outMs : 1200;
      const loop = motion.loopMs > 0 ? motion.loopMs : 2000;
      return { inLen, outLen, loop };
    };
    const layers = (count: number) =>
      Promise.all(surfaces.map((s) => expect(s.page.getByTestId('lower-third-layer')).toHaveCount(count)));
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
      await layers(1);
      if (withLogo) for (const s of surfaces) await logoDrawn(s.page);
      for (const ms of [...ins, ...still])
        await probe.at(app, surfaces, motion.id, pass, shownAt + ms, ms, { logo: withLogo });
      await holdClock(app, shownAt + (still.at(-1) ?? inLen));
      await dispatch(win, { type: 'hideLowerThird' });
      const offAt = (await engineState(win)).lowerThirdOff?.at;
      if (offAt === undefined) throw new Error(`${motion.id}: not hidden`);
      for (const ms of outs) await probe.at(app, surfaces, motion.id, pass, offAt + ms, -ms, null);
      await holdClock(app, offAt + outLen + 2000);
      await probe.gone(surfaces, motion.id, pass);
      await holdClock(app, null);
    };
    /** One motion in real time (the GPU and Lottie faces draw): probed as fast as the pages answer. */
    const live = async (motion: LtMotion29) => {
      const { inLen, outLen } = lengths(motion);
      await holdClock(app, null);
      await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(motion.id, true) });
      // A cover found in real time: the clock held at that moment for its pixel evidence, then running again.
      const freeze: Freeze = {
        hold: async () => {
          await holdClock(app, Date.now());
        },
        release: async () => {
          await holdClock(app, null);
        },
      };
      const look = async (ms: number) => {
        const looks = await Promise.all(surfaces.map((s) => s.page.evaluate(lookAtLowerThird, [...LINES])));
        for (const [i, s] of surfaces.entries()) {
          const l = looks[i];
          if (l) await probe.note(motion.id, s, 'bold live, logo', ms, l, freeze, null);
        }
      };
      const start = Date.now();
      while (Date.now() - start < inLen + 1800) await look(Date.now() - start);
      await dispatch(win, { type: 'hideLowerThird' });
      const off = Date.now();
      // At least one look once it is hidden: a slow page answer must not leave its out unsampled.
      do await look(off - Date.now());
      while (Date.now() - off < outLen + 300);
      await layers(0);
    };
    /** Its in, on air and out each sampled in real time on both screens: run again (up to 3 times) until they are. */
    const liveEveryPhase = async (motion: LtMotion29) => {
      for (let run = 1; run <= 3; run++) {
        await live(motion);
        const missed = surfaces.filter(
          (s) =>
            !['in', 'still', 'out'].every((phase) =>
              probe.tiles[`${motion.id} | ${s.name} bold live, logo`]?.phases.includes(phase),
            ),
        );
        if (missed.length === 0) return;
        liveRuns.push(
          `${motion.id} run ${String(run)}: a phase not sampled on ${missed.map((s) => s.name).join(', ')}`,
        );
      }
    };
    for (const motion of motions) {
      await moveAll(app, surfaces, 'bold');
      for (const s of surfaces) await s.page.emulateMedia({ reducedMotion: 'no-preference' });
      await held(motion, 'bold held', false, false);
      await held(motion, 'bold held, logo', true, false);
      await liveEveryPhase(motion);
      await moveAll(app, surfaces, 'calm');
      await held(motion, 'calm held, logo', true, true, true);
      await moveAll(app, surfaces, 'bold');
      for (const s of surfaces) await s.page.emulateMedia({ reducedMotion: 'reduce' });
      await held(motion, 'reduced held, logo', true, true);
      for (const s of surfaces) await s.page.emulateMedia({ reducedMotion: 'no-preference' });
    }
  } finally {
    report['lowerThirds'] = {
      ids: ids.length,
      surfaces: await Promise.all(
        surfaces.map(async (s) => ({
          name: s.name,
          size: await s.page.evaluate(() => `${String(innerWidth)}×${String(innerHeight)}`).catch(() => ''),
        })),
      ),
      tiles: probe.tiles,
      findings: probe.findings,
      liveRuns,
    };
    save();
    await app.close();
  }
  // No empty pass: every motion was drawn on both screens, its words probed in, on air and out (in real time too),
  // its overlay and the logo seen.
  expect(ids.length, 'motions checked').toBeGreaterThan(0);
  if (asked.length === 0 && !process.env['UI29_ORN_SLICE'])
    expect(ids.length, 'motions checked').toBeGreaterThanOrEqual(48);
  for (const id of ids)
    for (const surface of ['hall', 'stream']) {
      const t = probe.tiles[`${id} | ${surface} bold held, logo`];
      expect(t?.words ?? 0, `${id} (${surface}): words probed`).toBeGreaterThan(0);
      expect(t?.phases ?? [], `${id} (${surface}): in, on air and out probed`).toEqual(
        expect.arrayContaining(['in', 'still', 'out']),
      );
      expect(t?.overlay, `${id} (${surface}): its overlay svg[data-lt-motion29] drawn`).toBe(true);
      expect(t?.logo, `${id} (${surface}): the logo probed`).toBe(true);
      expect(
        probe.tiles[`${id} | ${surface} bold live, logo`]?.phases ?? [],
        `${id} (${surface}): in, on air and out probed in real time`,
      ).toEqual(expect.arrayContaining(['in', 'still', 'out']));
    }
  expect(
    probe.failing().map(probe.say),
    'ornaments above words or the logo, symbols, words not settled, or left',
  ).toEqual([]);
});

const PLACEHOLDER_LINES = ['Placeholder name', 'ભૂમિકા · Placeholder role', 'Placeholder detail'] as const;
/** Very long words in each of a template's lines: a name, role and detail as long as a real one can run. */
const LONG_LINES = [
  'Placeholder Sadguru Shastri Narayanswarupdasji Placeholder Maharaj Placeholder',
  'ભૂમિકા · Placeholder role that runs on across the whole band of the screen · નમૂનો',
  'Placeholder detail that also runs much longer than any placeholder line before it',
] as const;
/** A one-line input: words in the template's first line only, its other lines left empty. */
const ONE_LINE = ['Placeholder name'] as const;

interface TemplateTile {
  /** alpha.29: one of the 200; alpha.28: one of the 22 designs with a choreography; saved: the rest of the 108. */
  source: 'alpha.29' | 'alpha.28' | 'saved';
  id: string;
  input: unknown;
}

/** The gallery's templates in its own order: the 200 alpha.29, then the 108 before them. */
const TEMPLATE_TILES: readonly TemplateTile[] = [
  ...TEMPLATE_DESIGNS_29.map((d) => ({ source: 'alpha.29' as const, id: d.id, input: d.template.input })),
  ...LEGACY_LOWER_THIRD_TEMPLATES.map((t) => ({
    source: animationById(t.input.animation).choreography ? ('alpha.28' as const) : ('saved' as const),
    id: t.id,
    input: t.input,
  })),
];

/** A shown lower third's in and out lengths on a screen (as LowerThirdView times them; none of these is a 48 item). */
function templateLengths(input: LowerThirdInput, movement: Movement) {
  const { tier, drawing } = resolveLowerThirdTier(input);
  const options = { tier, movement, drawing };
  const lines = shownLines(input.lines);
  const a = animationById(input.animation);
  const o = animationById(input.outAnimation ?? input.animation);
  return {
    tier,
    inLen: lowerThirdLiveLength(a, 'in', cutIntoUnits(lines, a).units, options),
    outLen: lowerThirdLiveLength(o, 'out', cutIntoUnits(lines, o).units, options),
  };
}

test('BASICS 12: every lower-third template (the 200 alpha.29, the 108 saved, the 22 alpha.28 choreographies among them) keeps its words and the user logo above its ornaments, on the hall and the stream, draws no symbol, settles readable and leaves nothing', async ({
  browserName: _browserName,
}, info) => {
  const asked = listed('UI29_TEMPLATE_IDS');
  const chosen =
    asked.length > 0
      ? TEMPLATE_TILES.filter((t) => asked.includes(t.id) || asked.includes(`${t.source}:${t.id}`))
      : sliced(TEMPLATE_TILES);
  test.setTimeout(150_000 + chosen.length * 30_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_CLOCK_HOLD: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  let lines: string[] = [...LINES];
  const probe = lowerThirdNotes(() => lines);
  const meta: Record<string, { tier: string; bold: [number, number]; calm: [number, number] }> = {};
  let surfaces: Surface[] = [];
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await outputReady(out);
    const program = await openStream(app, win);
    surfaces = [
      { name: 'hall', page: out },
      { name: 'stream', page: program },
    ];
    const file = await drawPicture(
      win,
      info.outputPath('placeholder-logo.png'),
      halves('255, 153, 0', '16, 24, 40'),
      { width: 256, height: 256 },
    );
    const [logo] = await importAndGetIds(win, [file]);
    if (!logo) throw new Error('the placeholder logo was not added to the library');
    let n = 0;
    /** The template as saved, with these words in its own lines (a line it leaves empty stays so), on both screens. */
    const inputOf = (t: TemplateTile, withLogo: boolean, words: readonly string[] = PLACEHOLDER_LINES) => {
      const saved = lowerThirdInputSchema.parse(t.input);
      const input = lowerThirdInputSchema.parse({
        ...saved,
        lines: saved.lines.map((l, i) => (l.trim() === '' ? '' : (words[i] ?? ''))),
        where: 'both',
        ...(withLogo ? { logo: { media: logo } } : {}),
      });
      return { ...input, id: `tpl-orn12-${String(n++)}` };
    };
    const key = (t: TemplateTile) => `${t.source}:${t.id}`;
    /** One template on a held clock, at these parts of its in, these moments on air and these parts of its out. */
    const held = async (
      t: TemplateTile,
      pass: string,
      withLogo: boolean,
      movement: Movement,
      plan: { ins: number[]; still: number[]; outs: number[]; at600?: boolean },
      words: readonly string[] = PLACEHOLDER_LINES,
    ) => {
      const input = inputOf(t, withLogo, words);
      const { tier, inLen, outLen } = templateLengths(input, movement);
      const m = (meta[key(t)] ??= { tier, bold: [0, 0], calm: [0, 0] });
      m[movement] = [inLen, outLen];
      lines = input.lines;
      const ins = [...new Set([...plan.ins.map((f) => f * inLen), ...(plan.at600 ? [600] : [])])];
      const still = plan.still.map((v) => inLen + v);
      const outs = plan.outs.map((f) => f * outLen);
      await holdClock(app, 0);
      await dispatch(win, { type: 'showLowerThird', lowerThird: input });
      const shownAt = (await engineState(win)).layers.lowerThird?.shownAt;
      if (shownAt === undefined) throw new Error(`${key(t)}: not shown`);
      // An alpha.29 template draws nothing until its designs' chunk has loaded: wait for it on each screen.
      await Promise.all(
        surfaces.map((s) =>
          expect(s.page.getByTestId('lower-third-layer')).toHaveCount(1, { timeout: 15_000 }),
        ),
      );
      if (withLogo) for (const s of surfaces) await logoDrawn(s.page);
      for (const ms of [...ins, ...still])
        await probe.at(app, surfaces, key(t), pass, shownAt + ms, ms, { logo: withLogo });
      await holdClock(app, shownAt + (still.at(-1) ?? inLen));
      await dispatch(win, { type: 'hideLowerThird' });
      const offAt = (await engineState(win)).lowerThirdOff?.at;
      if (offAt === undefined) throw new Error(`${key(t)}: not hidden`);
      for (const ms of outs) await probe.at(app, surfaces, key(t), pass, offAt + ms, -ms, null);
      await holdClock(app, offAt + outLen + 1500);
      await probe.gone(surfaces, key(t), pass);
      await holdClock(app, null);
    };
    // UI29_TEMPLATE_FINE=1: every twentieth of each in and out (for a closer look at a few templates).
    const fine = process.env['UI29_TEMPLATE_FINE'] === '1';
    const steps = Array.from({ length: 20 }, (_, i) => (i + 1) / 20);
    // UI29_TEMPLATE_PASSES=new: only the very long and the one-line words (16 Dec 2026, the lead's cut for a local
    // run whose other passes ran over every template before); the suite's run sets nothing and runs every pass.
    const onlyNew = process.env['UI29_TEMPLATE_PASSES'] === 'new';
    for (const s of surfaces) await s.page.emulateMedia({ reducedMotion: 'no-preference' });
    // Bold: each template through its in, on air (its loop under way) and out, with the logo; and without it.
    await moveAll(app, surfaces, 'bold');
    for (const t of chosen) {
      if (!onlyNew) {
        await held(t, 'bold, logo', true, 'bold', {
          ins: fine ? steps : [0.2, 0.4, 0.6, 0.8, 1],
          still: [300, 1500, 4000],
          outs: fine ? steps : [0.2, 0.5, 0.8],
          at600: true,
        });
        await held(t, 'bold', false, 'bold', {
          ins: fine ? steps : [0.5],
          still: [300, 1500],
          outs: fine ? steps : [0.5],
        });
      }
      // Very long words in every line, and words in one line only: each with the logo.
      for (const [pass, words] of [
        ['bold long, logo', LONG_LINES],
        ['bold one line, logo', ONE_LINE],
      ] as const)
        await held(t, pass, true, 'bold', { ins: [0.5, 1], still: [300, 1500], outs: [0.5] }, words);
    }
    // Calm (the screens follow the room's Calm: 250 in, 180 out): a few moments, with the logo.
    if (!onlyNew) {
      await moveAll(app, surfaces, 'calm');
      for (const t of chosen)
        await held(t, 'calm, logo', true, 'calm', { ins: [0.5], still: [300], outs: [0.5] });
    }
  } finally {
    report['templates'] = {
      tiles: chosen.length,
      slice: process.env['UI29_ORN_SLICE'] ?? null,
      passes: process.env['UI29_TEMPLATE_PASSES'] ?? 'all',
      ids: chosen.map((t) => `${t.source}:${t.id}`),
      surfaces: await Promise.all(
        surfaces.map(async (s) => ({
          name: s.name,
          size: await s.page.evaluate(() => `${String(innerWidth)}×${String(innerHeight)}`).catch(() => ''),
        })),
      ),
      meta,
      probed: probe.tiles,
      findings: probe.findings,
    };
    save();
    await app.close();
  }
  expect(chosen.length, 'templates checked').toBeGreaterThan(0);
  if (asked.length === 0 && !process.env['UI29_ORN_SLICE'])
    expect(chosen.length, 'templates checked').toBe(TEMPLATE_TILES.length);
  const onlyNew = process.env['UI29_TEMPLATE_PASSES'] === 'new';
  for (const t of chosen)
    for (const surface of ['hall', 'stream']) {
      const k = `${t.source}:${t.id}`;
      if (!onlyNew) {
        const p = probe.tiles[`${k} | ${surface} bold, logo`];
        const [inLen, outLen] = meta[k]?.bold ?? [0, 0];
        expect(p?.words ?? 0, `${k} (${surface}): words probed`).toBeGreaterThan(0);
        expect(p?.phases ?? [], `${k} (${surface}): in, on air and out probed`).toEqual(
          expect.arrayContaining([...(inLen > 0 ? ['in'] : []), 'still', ...(outLen > 0 ? ['out'] : [])]),
        );
        expect(p?.logo, `${k} (${surface}): the logo probed`).toBe(true);
      }
      for (const pass of ['bold long, logo', 'bold one line, logo']) {
        const q = probe.tiles[`${k} | ${surface} ${pass}`];
        expect(q?.words ?? 0, `${k} (${surface}, ${pass}): words probed`).toBeGreaterThan(0);
        expect(q?.phases ?? [], `${k} (${surface}, ${pass}): on air probed`).toContain('still');
      }
    }
  expect(
    probe.failing().map(probe.say),
    'ornaments above words or the logo, symbols, words not settled, or left',
  ).toEqual([]);
});

interface TxFinding {
  kind: string;
  surface: Surface['name'];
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
  pixels?: Pixels;
}

const reworkMs = new Map<string, number>(TRANSITION_REWORKS.map((r) => [r.kind, r.durationMs]));
const lengthOf = (kind: TransitionKind): number =>
  kind === 'cut'
    ? 0
    : (reworkMs.get(kind) ?? CATALOGUE_TRANSITIONS.find((c) => c.kind === kind)?.durationMs ?? 800);
/** The declared word-entry readable time, as a part of a rework's length (latestReadableMs, TRANSITION-WORD-ENTRY-18-r2). */
const REWORK_READABLE = 0.5;
const WORDS = ['Name · Role\nનામ · ભૂમિકા', 'Line · Name\nભૂમિકા · નામ'] as const;
/** A kirtan's two slides sharing a refrain line: refrain-hold draws itself only there (catalogue-motion.ts). */
const REFRAIN_WORDS = ['Name · Role\nShared refrain · ભજન', 'Line · Name\nShared refrain · ભજન'] as const;

test('BASICS 12: every transition leaves the incoming words fully clear at its end and in the hold (a rework from its readable time), on the hall and the stream', async () => {
  const asked = listed('UI29_TRANSITION_KINDS');
  const kinds = (asked.length > 0 ? asked : sliced(TRANSITION_KINDS)) as TransitionKind[];
  test.setTimeout(150_000 + kinds.length * 25_000);
  const { app } = await launchApp({
    DRASHTI_TEST_CLOCK_HOLD: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  const findings: TxFinding[] = [];
  const tiles: Record<string, { drawn: string[]; moments: number; words: number }> = {};
  let surfaces: Surface[] = [];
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
    const refrainId = await makeSlides(
      win,
      'Placeholder ornaments 12 kirtan',
      REFRAIN_WORDS.map((text, index) => ({
        words: text,
        wordsColor: '#ffffff',
        background: index === 1 ? '#182b43' : '#2e1825',
      })),
      { kind: 'cut', durationMs: 0 },
    );
    const marked = await win.evaluate(
      (id) =>
        (globalThis as PageGlobals).drashti.kirtans.setDetails(id, {
          category: 'Kirtan',
          kavi: null,
          raag: null,
          occasions: [],
          audioMediaId: null,
        }),
      refrainId,
    );
    expect(marked.ok, 'the refrain deck marked a kirtan').toBe(true);
    await setUpScreen(win);
    const out = await outputPage(app);
    await outputReady(out);
    // The stream's Slides layout: the hall's picture, its transitions included, drawn by the stream's own page.
    const program = await openStream(app, win);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('slides'));
    await expect(program.getByTestId('program-root')).toHaveAttribute('data-layout', 'slides');
    surfaces = [
      { name: 'hall', page: out },
      { name: 'stream', page: program },
    ];
    await moveAll(app, surfaces, 'bold');
    for (const s of surfaces) await s.page.emulateMedia({ reducedMotion: 'no-preference' });
    for (const kind of kinds) {
      const d = lengthOf(kind);
      // refrain-hold between a kirtan's two slides that share a refrain line, where it draws itself; elsewhere it is
      // drawn as Focus pull (catalogue-motion.ts), as every other kind's deck would draw it.
      const [deck, words] = kind === 'refrain-hold' ? [refrainId, REFRAIN_WORDS] : [id, WORDS];
      await holdClock(app, null);
      await setTransition(win, deck, { kind: 'cut', durationMs: 0 });
      expect((await goLive(win, deck, 0)).ok).toBe(true);
      for (const s of surfaces) {
        await expect(s.page.locator('[data-layer="slide"]').first()).toHaveText(words[0]);
        await expect(s.page.locator('[data-fading="true"]')).toHaveCount(0);
      }
      await setTransition(win, deck, { kind, durationMs: d });
      const rework = reworkMs.has(kind);
      const from = rework ? REWORK_READABLE * d : d;
      const span = (a: number) => [
        ...new Set([a, a + (d - a) / 3, a + (2 * (d - a)) / 3, d].map((v) => Math.round(v))),
      ];
      const gate = new Set(span(from));
      const during = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85].map((f) => Math.round(f * d));
      const moments =
        d === 0 ? [] : [...new Set([...during, ...span(Math.min(600, d)), ...gate])].sort((a, b) => a - b);
      // A to B, then B back to A (the review checked both directions).
      for (const [dir, to] of [
        ['A→B', 1],
        ['B→A', 0],
      ] as const) {
        await holdClock(app, 0);
        expect((await goLive(win, deck, to)).ok).toBe(true);
        const at = (await engineState(win)).layers.slide?.shownAt;
        if (at === undefined) throw new Error(`${kind} ${dir}: no transition clock`);
        for (const ms of [...moments, 'hold' as const]) {
          await holdClock(app, at + (ms === 'hold' ? d + 450 : ms));
          await Promise.all(surfaces.map((s) => settle(s.page)));
          const looks: TransitionLook[] = await Promise.all(
            surfaces.map((s) => s.page.evaluate(lookAtTransition)),
          );
          const g = ms === 'hold' || gate.has(ms);
          for (const [i, s] of surfaces.entries()) {
            const look = looks[i];
            if (!look) continue;
            const t = (tiles[`${kind} | ${s.name}`] ??= { drawn: [], moments: 0, words: 0 });
            t.moments++;
            t.words = Math.max(t.words, look.words);
            if (look.transition && !t.drawn.includes(look.transition)) t.drawn.push(look.transition);
            const base = { kind, surface: s.name, dir, drawn: look.transition, ms, of: d, gate: g };
            for (const symbol of look.symbols) findings.push({ ...base, what: 'symbol', above: symbol });
            if (look.none) findings.push({ ...base, what: 'none' });
            for (const f of look.faint)
              findings.push({ ...base, what: 'faint', word: f.word, shown: f.shown });
            for (const c of look.clipped)
              findings.push({ ...base, what: 'clipped', word: c.word, points: c.points });
            const pixels = g && look.covers.length > 0 ? await pixelsUnder(s.page, look.covers) : [];
            for (const [j, c] of look.covers.entries()) {
              const finding: TxFinding = {
                ...base,
                what: 'cover',
                word: c.word,
                above: c.above,
                shown: c.shown,
                points: c.points,
              };
              const p = pixels[j];
              if (p) finding.pixels = p;
              findings.push(finding);
            }
            if (look.covers.length > 0) await s.page.evaluate(clearCoverMarks);
          }
        }
      }
    }
  } finally {
    report['transitions'] = {
      kinds: kinds.length,
      surfaces: await Promise.all(
        surfaces.map(async (s) => ({
          name: s.name,
          size: await s.page.evaluate(() => `${String(innerWidth)}×${String(innerHeight)}`).catch(() => ''),
        })),
      ),
      tiles,
      findings,
    };
    save();
    await app.close();
  }
  const drawnOver = (f: TxFinding) =>
    f.pixels !== undefined && (f.pixels.error !== undefined || f.pixels.mean > 1 || f.pixels.max > 32);
  const failing = findings.filter(
    (f) => f.what === 'symbol' || (f.gate && (f.what !== 'cover' || drawnOver(f))),
  );
  const say = (f: TxFinding) =>
    `${f.kind} ${f.dir} on the ${f.surface} (drawn ${f.drawn || 'settled'}) at ${String(f.ms)} of ${String(f.of)} ms: ${f.what}${f.word ? ` “${f.word}”` : ''}${f.above ? ` under ${f.above}` : ''}${f.shown !== undefined ? ` (${String(Math.round(f.shown * 100))} %)` : ''}${f.pixels ? `, pixels mean ${String(f.pixels.mean)} max ${String(f.pixels.max)}${f.pixels.error ? ` (${f.pixels.error})` : ''}` : ''}`;
  expect(kinds.length, 'transition kinds checked').toBeGreaterThan(0);
  if (asked.length === 0 && !process.env['UI29_ORN_SLICE'])
    expect(kinds.length, 'transition kinds checked').toBeGreaterThanOrEqual(67);
  for (const kind of kinds)
    for (const surface of ['hall', 'stream'])
      expect(
        tiles[`${kind} | ${surface}`]?.words ?? 0,
        `${kind} (${surface}): incoming words probed`,
      ).toBeGreaterThan(0);
  if (kinds.includes('refrain-hold'))
    for (const surface of ['hall', 'stream'])
      expect(
        tiles[`refrain-hold | ${surface}`]?.drawn ?? [],
        `refrain-hold (${surface}): its own drawing`,
      ).toContain('refrain-hold');
  expect(
    failing.map(say),
    'incoming words not fully clear at the end, in the hold or from a rework’s readable time',
  ).toEqual([]);
});
