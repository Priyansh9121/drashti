import { expect, type CDPSession, type ElectronApplication, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { luminance, saturatedRed, swings } from '../../src/shared/flash';
import type { TemplateDesign29 } from '../../src/shared/lower-third-template-types-29';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  lowerThirdInputSchema,
  type LowerThirdInput,
} from '../../src/shared/lower-thirds';
import type { Movement } from '../../src/shared/looks';
import { ltMotion29 } from '../../src/shared/lt-motion-29';
import type { TransitionKind } from '../../src/shared/model';
import type { PageGlobals } from './helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  setUpScreen,
} from './helpers';
import {
  drawPicture,
  goLive,
  halves,
  makeSlides,
  plain,
  setMovement,
  setTransition,
} from './placeholder-slides';
import { decodePng } from './png-decode';
import { streamPage } from './stream-helpers';

/*
 * Flash safety of what alpha.29 adds, on the built app's own screens in real time (the flash-29-*.spec.ts specs): the
 * hall's output window and the stream's Program page, each recorded frame by frame as it is drawn (the DevTools
 * screencast), and measured as the design lab's flash check does (src/shared/flash.ts, as flash-pixels.spec.ts uses
 * it): the mean relative luminance over the frame, over each quarter, and the share of saturated red; a swing is a move
 * of at least 0.1 one way then back, counted when its darker end is below 0.8 (red: every swing); at most 3 in any
 * second (WCAG 2.3.1). A recording is put on a 60-a-second grid (the frame shown at each moment), as flash-pixels
 * samples its held frames. Also reported, not judged: the same count over each ninth of the screen (WCAG's flash area,
 * 341 x 256 of 1024 x 768, is about a ninth).
 *
 * Real time, not a held clock: alpha.29's policy decides each transition's length (Calm and Bold, clamped or resolved),
 * and the Max faces drawn on the graphics chip (and Lottie) draw only on a running clock; the chip is on.
 *
 * UI29_FLASH_IDS (a comma list of kinds or ids) or UI29_FLASH_SLICE=<from>:<to> runs part of a list; UI29_FLASH_OUT
 * keeps every measure as JSON; UI29_FLASH_FRAMES=<folder> keeps every frame recorded. None is set in the suite: every
 * kind runs.
 */

const FPS = 60;
/** The screencast's frame size: every second pixel of the hall's 960 css pixels (flash-pixels: every second pixel). */
const FRAME = { maxWidth: 480, maxHeight: 270 };
const listed = (name: string): string[] =>
  (process.env[name] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
/** The part of a list this run takes: UI29_FLASH_IDS by name, else UI29_FLASH_SLICE=<from>:<to>, else all of it. */
export function chosen<T>(all: readonly T[], name: (item: T) => string): T[] {
  const asked = listed('UI29_FLASH_IDS');
  if (asked.length > 0) return all.filter((x) => asked.includes(name(x)));
  const m = /^(\d+):(\d+)$/u.exec(process.env['UI29_FLASH_SLICE'] ?? '');
  return m ? all.slice(Number(m[1]), Number(m[2])) : [...all];
}
const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** One frame's light: over the frame, each quarter, each ninth, and the share of saturated red. */
interface Light {
  mean: number;
  quad: number[];
  ninth: number[];
  red: number;
}
function lightOfFrame(png: Buffer): Light {
  const { width, height, rgba } = decodePng(png);
  let sum = 0;
  let red = 0;
  const q = [0, 0, 0, 0];
  const qn = [0, 0, 0, 0];
  const g = Array.from({ length: 9 }, () => 0);
  const gn = Array.from({ length: 9 }, () => 0);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const r = rgba[o] ?? 0;
      const gr = rgba[o + 1] ?? 0;
      const b = rgba[o + 2] ?? 0;
      const l = luminance(r, gr, b);
      sum += l;
      const k = (y < height / 2 ? 0 : 2) + (x < width / 2 ? 0 : 1);
      q[k] = (q[k] ?? 0) + l;
      qn[k] = (qn[k] ?? 0) + 1;
      const n = Math.min(2, Math.floor((3 * y) / height)) * 3 + Math.min(2, Math.floor((3 * x) / width));
      g[n] = (g[n] ?? 0) + l;
      gn[n] = (gn[n] ?? 0) + 1;
      if (saturatedRed(r, gr, b)) red++;
    }
  const n = Math.max(1, width * height);
  return {
    mean: sum / n,
    quad: q.map((v, k) => v / Math.max(1, qn[k] ?? 0)),
    ninth: g.map((v, k) => v / Math.max(1, gn[k] ?? 0)),
    red: red / n,
  };
}

/**
 * A page recorded frame by frame while `on`: each frame's time (s) and picture. A still screen sends no frames: a
 * recording starts from the last frame drawn before it (the screen as it was), put just before its first new one.
 */
class Recorder {
  private frames: { t: number; png: Buffer }[] = [];
  private last: { t: number; png: Buffer } | null = null;
  private before: { t: number; png: Buffer } | null = null;
  private on = false;
  private constructor(private readonly cdp: CDPSession) {
    cdp.on('Page.screencastFrame', (f) => {
      const frame = { t: f.metadata.timestamp ?? Date.now() / 1000, png: Buffer.from(f.data, 'base64') };
      if (this.on) this.frames.push(frame);
      this.last = frame;
      void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => undefined);
    });
  }
  /** Listening before the screencast starts: a frame left unanswered would stop it. */
  static async of(page: Page): Promise<Recorder> {
    const recorder = new Recorder(await page.context().newCDPSession(page));
    await recorder.cdp.send('Page.startScreencast', { format: 'png', ...FRAME, everyNthFrame: 1 });
    return recorder;
  }
  start(): void {
    this.frames = [];
    this.on = true;
    this.before = this.last;
  }
  /** The frames since start, each measured; the recording's own start and end times (ms). */
  stop(
    from: number,
    to: number,
  ): { at: number[]; lights: Light[]; from: number; to: number; pngs: Buffer[] } {
    this.on = false;
    const frames = this.frames;
    this.frames = [];
    const first = frames[0];
    if (this.before && (!first || this.before.t < first.t))
      frames.unshift({ t: first ? first.t - 1 / FPS : this.before.t, png: this.before.png });
    return {
      at: frames.map((f) => f.t),
      lights: frames.map((f) => lightOfFrame(f.png)),
      from,
      to,
      pngs: frames.map((f) => f.png),
    };
  }
  async close(): Promise<void> {
    await this.cdp.send('Page.stopScreencast').catch(() => undefined);
  }
}

export interface Measure {
  /** Frames recorded, and how many a second over the recording; the longest time between two (ms). */
  frames: number;
  perSecond: number;
  gapMs: number;
  /** The most swings ending within any second: over the frame, each quarter, saturated red, each ninth (reported). */
  whole: number;
  quads: number[];
  red: number;
  ninths: number[];
  low: number;
  high: number;
  /** The frame's light at the recording's first and last frame: the screen before, and as it settled. */
  start: number;
  end: number;
  fails: string[];
}

/** The recording on a 60-a-second grid (the frame shown at each moment), measured as flash-pixels.spec.ts does. */
function measured(rec: { at: number[]; lights: Light[]; from: number; to: number }): Measure {
  const { at, lights } = rec;
  const first = lights[0];
  if (!first || at.length === 0)
    return {
      frames: 0,
      perSecond: 0,
      gapMs: Infinity,
      whole: 0,
      quads: [],
      red: 0,
      ninths: [],
      low: 0,
      high: 0,
      start: 0,
      end: 0,
      fails: ['no frame was recorded'],
    };
  const t0 = at[0] ?? 0;
  const t1 = Math.max(at.at(-1) ?? t0, t0 + (rec.to - rec.from) / 1000);
  const grid: Light[] = [];
  let j = 0;
  for (let t = t0; t <= t1 + 1e-9; t += 1 / FPS) {
    while (j + 1 < at.length && (at[j + 1] ?? Infinity) <= t) j++;
    grid.push(lights[j] ?? first);
  }
  let gap = 0;
  for (let i = 1; i < at.length; i++) gap = Math.max(gap, ((at[i] ?? 0) - (at[i - 1] ?? 0)) * 1000);
  const whole = swings(
    grid.map((l) => l.mean),
    FPS,
  ).worst;
  const quads = [0, 1, 2, 3].map(
    (k) =>
      swings(
        grid.map((l) => l.quad[k] ?? 0),
        FPS,
      ).worst,
  );
  const ninths = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(
    (k) =>
      swings(
        grid.map((l) => l.ninth[k] ?? 0),
        FPS,
      ).worst,
  );
  const red = swings(
    grid.map((l) => l.red),
    FPS,
    0.1,
    2,
  ).worst;
  const fails: string[] = [];
  if (whole > 3 || quads.some((q) => q > 3)) fails.push('more than 3 swings a second');
  if (red > 3) fails.push('saturated red swings more than 3 times a second');
  const means = grid.map((l) => l.mean);
  return {
    frames: at.length,
    perSecond: Math.round((at.length / Math.max(1e-3, t1 - t0)) * 10) / 10,
    gapMs: Math.round(gap),
    whole,
    quads,
    red,
    ninths,
    low: Math.round(Math.min(...means) * 1000) / 1000,
    high: Math.round(Math.max(...means) * 1000) / 1000,
    start: Math.round(first.mean * 1000) / 1000,
    end: Math.round((lights.at(-1) ?? first).mean * 1000) / 1000,
    fails,
  };
}

interface Surface {
  name: 'hall' | 'stream';
  page: Page;
  rec: Recorder;
}

async function openStream(win: Page, app: ElectronApplication): Promise<Page> {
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

async function moveAll(app: ElectronApplication, surfaces: readonly Surface[], movement: Movement) {
  await setMovement(app, movement);
  for (const s of surfaces)
    await expect(s.page.getByTestId(s.name === 'hall' ? 'output-root' : 'program-root')).toHaveAttribute(
      'data-movement',
      movement,
    );
}

/** Every measure of a part, kept as JSON when UI29_FLASH_OUT names a file. */
export function keep(part: string, count: number, results: Results): void {
  const file = process.env['UI29_FLASH_OUT'];
  if (file)
    writeFileSync(file, JSON.stringify({ [part]: { count, summary: summary(results), results } }, null, 1));
}

/**
 * Both screens recorded through `run`; each measured. UI29_FLASH_FRAMES=<folder> also keeps every frame (PNG) and, per
 * recording, a JSON of each frame's time and light and the moments `run` marked (each in seconds, as the frames').
 */
async function recordBoth(
  surfaces: readonly Surface[],
  label: string,
  run: (mark: (what: string) => void) => Promise<void>,
): Promise<Record<string, Measure>> {
  const marks: { what: string; t: number }[] = [];
  const from = Date.now();
  for (const s of surfaces) s.rec.start();
  await run((what) => marks.push({ what, t: Date.now() / 1000 }));
  const to = Date.now();
  const out: Record<string, Measure> = {};
  const dir = process.env['UI29_FLASH_FRAMES'];
  const index: Record<string, { t: number; mean: number; file: string }[]> = {};
  for (const s of surfaces) {
    const rec = s.rec.stop(from, to);
    out[s.name] = measured(rec);
    if (dir) {
      const name = label.replace(/[^\w.-]+/gu, '_');
      mkdirSync(dir, { recursive: true });
      index[s.name] = rec.pngs.map((png, i) => {
        const file = `${name}-${s.name}-${String(i).padStart(4, '0')}.png`;
        writeFileSync(join(dir, file), png);
        return { t: rec.at[i] ?? 0, mean: Math.round((rec.lights[i]?.mean ?? 0) * 1000) / 1000, file };
      });
    }
  }
  if (dir)
    writeFileSync(
      join(dir, `${label.replace(/[^\w.-]+/gu, '_')}.json`),
      JSON.stringify({ label, marks, frames: index }, null, 1),
    );
  return out;
}

/** The app with the hall's output and the stream's Program open, both recording; the chip on. */
async function screens() {
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  const out = await outputPage(app);
  await expect(out.getByTestId('output-root')).toHaveAttribute('data-fonts', 'ready', { timeout: 20_000 });
  const program = await openStream(win, app);
  for (const p of [out, program]) await p.emulateMedia({ reducedMotion: 'no-preference' });
  const surfaces: Surface[] = [
    { name: 'hall', page: out, rec: await Recorder.of(out) },
    { name: 'stream', page: program, rec: await Recorder.of(program) },
  ];
  return { app, win, surfaces };
}

export type Results = Record<string, Record<string, Measure>>;
export function failuresOf(results: Results): string[] {
  const out: string[] = [];
  for (const [item, bySurface] of Object.entries(results))
    for (const [surface, m] of Object.entries(bySurface))
      for (const f of m.fails)
        out.push(
          `${item} on the ${surface}: ${f} (frame ${String(m.whole)}, quarters ${m.quads.join(' ')}, red ${String(m.red)}; ${String(m.frames)} frames, ${String(m.perSecond)}/s)`,
        );
  return out;
}
export function summary(results: Results) {
  const all = Object.values(results).flatMap((r) => Object.entries(r));
  const of = (surface: string) => all.filter(([s]) => s === surface).map(([, m]) => m);
  const sum = (ms: Measure[]) => ({
    recordings: ms.length,
    frames: ms.reduce((s, m) => s + m.frames, 0),
    lowestPerSecond: Math.min(...ms.map((m) => m.perSecond)),
    medianPerSecond: [...ms.map((m) => m.perSecond)].sort((a, b) => a - b)[Math.floor(ms.length / 2)] ?? 0,
    longestGapMs: Math.max(...ms.map((m) => m.gapMs)),
    worstWhole: Math.max(...ms.map((m) => m.whole)),
    worstQuarter: Math.max(...ms.flatMap((m) => m.quads)),
    worstRed: Math.max(...ms.map((m) => m.red)),
    worstNinth: Math.max(...ms.flatMap((m) => m.ninths)),
    ninthsOver3: ms.filter((m) => m.ninths.some((n) => n > 3)).length,
  });
  return { hall: sum(of('hall')), stream: sum(of('stream')) };
}

/** A lower third shown, kept on air for `onAir` ms, taken over by a second for `takeover` ms, then hidden. */
async function lowerThirdRun(
  win: Page,
  surfaces: readonly Surface[],
  label: string,
  a: LowerThirdInput & { id: string },
  b: LowerThirdInput & { id: string },
  times: { onAir: number; takeover: number; out: number },
) {
  return recordBoth(surfaces, label, async (mark) => {
    await letTimePass(win, 150, 'recorded still before it comes in');
    mark('show');
    await dispatch(win, { type: 'showLowerThird', lowerThird: a });
    await letTimePass(win, times.onAir, 'its in, and on air through its loop');
    mark('takeover');
    await dispatch(win, { type: 'showLowerThird', lowerThird: b });
    await letTimePass(win, times.takeover, 'the takeover, drawn in real time');
    mark('hide');
    await dispatch(win, { type: 'hideLowerThird' });
    await letTimePass(win, times.out, 'its out, drawn in real time');
    for (const s of surfaces)
      await expect(s.page.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: 10_000 });
    await letTimePass(win, 300, 'recorded past its end');
  });
}

const LINES_A = ['Placeholder name', 'ભૂમિકા · Placeholder role', 'Placeholder detail'] as const;
const LINES_B = ['Placeholder other', 'ભૂમિકા · Placeholder next', 'Placeholder more'] as const;

/**
 * Every kind given at the slide editor's shortest (0.1 s; alpha.29's policy decides what is drawn), Calm and Bold:
 * dark to bright (with words) and saturated red to grey, on the hall and the stream's Slides layout.
 */
/**
 * Each kind from each pair of slides, as the audience sees it at each movement. `repeats` runs each more than once (the
 * label then ends in its run); a run's frames are recorded from before it starts until after it settles.
 */
export async function flashTransitions(
  kinds: readonly TransitionKind[],
  results: Results,
  { movements = ['calm', 'bold'], repeats = 1 }: { movements?: readonly Movement[]; repeats?: number } = {},
): Promise<void> {
  const { app, win, surfaces } = await screens();
  try {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-flash29-'));
    const files = await Promise.all(
      (
        [
          ['Placeholder dark', halves('70,70,110', '20,20,30')],
          ['Placeholder bright', halves('70,70,110', '235,235,215')],
          ['Placeholder red', plain('255,0,0')],
          ['Placeholder grey', plain('127,127,127')],
        ] as const
      ).map(([name, patches]) => drawPicture(win, join(dir, `${name}.png`), [...patches])),
    );
    const [dark = '', bright = '', red = '', grey = ''] = await importAndGetIds(win, files);
    const id = await makeSlides(
      win,
      'Placeholder flash 29',
      [
        { picture: dark, words: 'Placeholder words one\nPlaceholder line two' },
        { picture: bright, words: 'Placeholder words three\nPlaceholder line four' },
        { picture: red },
        { picture: grey },
      ],
      { kind: 'cut', durationMs: 0 },
    );
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('slides'));
    for (const s of surfaces)
      if (s.name === 'stream')
        await expect(s.page.getByTestId('program-root')).toHaveAttribute('data-layout', 'slides');
    const still = async () => {
      for (const s of surfaces)
        await expect(s.page.locator('[data-layer="slide"][data-fading="true"]')).toHaveCount(0, {
          timeout: 10_000,
        });
    };
    for (const movement of movements) {
      await moveAll(app, surfaces, movement);
      for (let run = 1; run <= repeats; run++)
        for (const kind of kinds)
          for (const [pair, from, to] of [
            ['dark to bright', 0, 1],
            ['red to grey', 2, 3],
          ] as const) {
            await setTransition(win, id, { kind: 'cut', durationMs: 0 });
            await goLive(win, id, from);
            await still();
            await letTimePass(win, 250, 'the screens rest on the slide before');
            await setTransition(win, id, { kind, durationMs: 100 });
            const label = `${movement} ${kind}, ${pair}${repeats > 1 ? `, run ${String(run)}` : ''}`;
            results[label] = await recordBoth(surfaces, label, async (mark) => {
              await letTimePass(win, 150, 'recorded still before the transition');
              mark('go');
              await goLive(win, id, to);
              await letTimePass(win, 200, 'the transition begins');
              await still();
              await letTimePass(win, 400, 'recorded past its end');
            });
          }
    }
  } finally {
    for (const s of surfaces) await s.rec.close();
    await app.close();
  }
}

/**
 * Each reviewed alpha.29 lower-third motion, Bold, the chip on (a Max item draws its GPU faces): in, on air through a
 * loop, a takeover by a second lower third of the same motion, out.
 */
export async function flashMotions(ids: readonly string[], results: Results): Promise<void> {
  const { app, win, surfaces } = await screens();
  try {
    await moveAll(app, surfaces, 'bold');
    let n = 0;
    const input = (animation: string, lines: readonly string[]) => ({
      ...lowerThirdInputSchema.parse({
        lines: lines.slice(0, 2),
        look: DEFAULT_LOWER_THIRD_LOOK,
        where: 'both',
        animation,
      }),
      id: `flash29-${String(n++)}`,
    });
    for (const id of ids) {
      const motion = ltMotion29(id);
      if (!motion) throw new Error(`${id}: no LtMotion29 is registered`);
      const inLen = motion.owns.includes('in') ? motion.inMs : 1200;
      const outLen = motion.owns.includes('out') ? motion.outMs : 1200;
      const loop = motion.loopMs > 0 ? Math.min(motion.loopMs, 3000) : 1500;
      results[id] = await lowerThirdRun(win, surfaces, id, input(id, LINES_A), input(id, LINES_B), {
        onAir: inLen + loop,
        takeover: 1500,
        out: outLen + 300,
      });
    }
  } finally {
    for (const s of surfaces) await s.rec.close();
    await app.close();
  }
}

/**
 * Each alpha.29 template, Bold, the chip on, with a logo: in, the loop's active part (each loop moves only at the start
 * of its period, then rests until the next), the takeover by a second lower third of the same template (its own plan),
 * out.
 */
export async function flashTemplates(designs: readonly TemplateDesign29[], results: Results): Promise<void> {
  const { app, win, surfaces } = await screens();
  try {
    await moveAll(app, surfaces, 'bold');
    const dir = mkdtempSync(join(tmpdir(), 'drashti-flash29-logo-'));
    const file = await drawPicture(
      win,
      join(dir, 'Placeholder logo.png'),
      halves('255, 153, 0', '16, 24, 40'),
      {
        width: 256,
        height: 256,
      },
    );
    const [logo] = await importAndGetIds(win, [file]);
    if (!logo) throw new Error('the placeholder logo was not added to the library');
    let n = 0;
    for (const d of designs) {
      const saved = lowerThirdInputSchema.parse(d.template.input);
      const input = (lines: readonly string[]) => ({
        ...lowerThirdInputSchema.parse({
          ...saved,
          lines: saved.lines.map((l, i) => (l.trim() === '' ? '' : (lines[i] ?? ''))),
          where: 'both',
          logo: { media: logo },
        }),
        id: `flash29-tpl-${String(n++)}`,
      });
      const plan = d.motion.plan;
      const loop = plan.loop ? plan.loop.periodMs * plan.loop.activeFraction : 0;
      results[d.id] = await lowerThirdRun(win, surfaces, d.id, input(LINES_A), input(LINES_B), {
        onAir: plan.in.ms + loop + 300,
        takeover: (plan.takeover?.ms ?? 600) + 300,
        out: plan.out.ms + 300,
      });
    }
  } finally {
    for (const s of surfaces) await s.rec.close();
    await app.close();
  }
}
