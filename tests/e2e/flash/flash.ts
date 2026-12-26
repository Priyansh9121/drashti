import {
  expect,
  test,
  type CDPSession,
  type ElectronApplication,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { WARMING_STALE_MS } from '../../../src/main/outputs/watch/heartbeat';
import {
  type LightGrid,
  luminance,
  redSwings,
  redWatch,
  type RedWatch,
  saturatedRed,
  swings,
} from '../../../src/shared/stream/flash';
import type { TemplateDesign29 } from '../../../src/shared/lower-thirds/templates/lower-third-template-types';
import type { LowerThirdTemplate } from '../../../src/shared/lower-thirds/templates/lower-third-templates';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  lowerThirdInputSchema,
  type LowerThirdInput,
} from '../../../src/shared/lower-thirds/lower-thirds';
import type { Movement } from '../../../src/shared/controls/looks';
import { ltMotion29 } from '../../../src/shared/lower-thirds/motion/kit';
import type { TransitionKind } from '../../../src/shared/slides/model';
import { fadesPressedAgain } from '../../../src/shared/slides/transition-registry';
import { device, NETWORK_ENV, networkOn, pairByQr, pairingCode, type Device } from '../helpers/shows/devices';
import { longestStill } from './flash-gpu-end';
import {
  drewAndStill,
  LT_DRAWN_BEFORE_MS,
  ltGoneWaitMs,
  ltNoAnswerLine,
  ltStallLine,
  type Chip,
} from './flash-lt-stall';
import type { PageGlobals } from '../helpers/helpers';
import { PLAIN_COLOURS } from '../helpers/seeing/pixels';
import { skipOnCiEpyc7763 } from '../helpers/software-gl-crash-runner';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputPages,
  setUpScreen,
  testDisplays,
  windowShowing,
} from '../helpers/helpers';
import {
  drawPicture,
  goLive,
  halves,
  makeSlides,
  plain,
  setMovement,
  setTransition,
} from '../helpers/shows/placeholder-slides';
import { decodePng } from '../helpers/seeing/png-decode';
import { streamPage } from '../helpers/shows/stream-helpers';
import { noRealGpu } from '../stream/stream-sound-nochip';
import { allowTestTime, VM_WAIT_MS, vmCapTimed, type Waits, waitsFor } from '../helpers/ci-virtual-mac';
import { chipOf, webglReadingOf } from '../stream/webgl-reading';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Flash safety of what alpha.29 adds, on the built app's own screens in real time (the flash-29-*.spec.ts specs): the
 * hall's output window and the stream's Program page, each recorded frame by frame as it is drawn (the DevTools
 * screencast), and measured as the design lab's flash check does (src/shared/stream/flash.ts, as flash-pixels.spec.ts uses
 * it): the mean relative luminance over the frame, over each quarter, and the share of saturated red; a swing is a move
 * of at least 0.1 one way then back, counted when its darker end is below 0.8 (red: every swing, by the lab's rule or
 * W3C's own, whichever counts more); at most 3 in any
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
/** A part of each frame, as a series of its light or its red. */
export const lightIn = (
  frames: readonly LightGrid[],
  what: 'light' | 'red' | 'redW3c',
  [left, right]: readonly [number, number],
  [top, bottom]: readonly [number, number],
): number[] =>
  frames.map((f) => {
    let sum = 0;
    let n = 0;
    for (let y = f.rows * top; y < f.rows * bottom; y++)
      for (let x = f.columns * left; x < f.columns * right; x++) {
        sum += f[what][y * f.columns + x] ?? 0;
        n++;
      }
    return sum / Math.max(1, n);
  });
const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** A frame as the screencast sent it: when (s), its picture, and the page's width in css pixels then. */
interface Frame {
  t: number;
  /** When it arrived (s, this process's clock, as `t` is the screencast's capture time). */
  arrived: number;
  png: Buffer;
  cssWidth: number;
}

/** A frame as evidence: when it was captured and arrived (s), its light, its picture. */
export interface Shot {
  t: number;
  arrived: number;
  mean: number;
  png: Buffer;
}

/** One frame's light: over the frame, each quarter, each ninth, and the share of saturated red (the lab's way, W3C's). */
interface Light {
  mean: number;
  quad: number[];
  ninth: number[];
  red: number;
  redW3c: number;
}
/** A part of a frame, in its pixels: what a surface recorded inside a page shows (an operator's or phone's picture). */
interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}
function lightOfFrame(
  png: Buffer,
  cropFor: (pngWidth: number) => Crop | null = () => null,
  watch: RedWatch = redWatch(),
): Light {
  const decoded = decodePng(png);
  const crop = cropFor(decoded.width);
  const x0 = crop ? Math.max(0, Math.round(crop.x)) : 0;
  const y0 = crop ? Math.max(0, Math.round(crop.y)) : 0;
  const width = crop ? Math.max(1, Math.min(decoded.width - x0, Math.round(crop.width))) : decoded.width;
  const height = crop ? Math.max(1, Math.min(decoded.height - y0, Math.round(crop.height))) : decoded.height;
  const at = (x: number, y: number) => ((y + y0) * decoded.width + x + x0) * 4;
  const { rgba } = decoded;
  let sum = 0;
  let red = 0;
  let redW3c = 0;
  const q = [0, 0, 0, 0];
  const qn = [0, 0, 0, 0];
  const g = Array.from({ length: 9 }, () => 0);
  const gn = Array.from({ length: 9 }, () => 0);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const o = at(x, y);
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
      if (watch(y * width + x, r, gr, b)) redW3c++;
    }
  const n = Math.max(1, width * height);
  return {
    mean: sum / n,
    quad: q.map((v, k) => v / Math.max(1, qn[k] ?? 0)),
    ninth: g.map((v, k) => v / Math.max(1, gn[k] ?? 0)),
    red: red / n,
    redW3c: redW3c / n,
  };
}

/**
 * A page recorded frame by frame while `on`: each frame's time (s) and picture. A still screen sends no frames: a
 * recording starts from the last frame drawn before it (the screen as it was), put just before its first new one.
 */
class Recorder {
  private frames: Frame[] = [];
  private last: Frame | null = null;
  private before: Frame | null = null;
  private on = false;
  /** When the recording started (s). */
  private since = 0;
  /** The part recorded (css pixels of the page), when only part of it: taken where it is as each recording starts. */
  private box: { x: number; y: number; width: number; height: number } | null = null;
  /** The last frame drawnSince looked at, and whether it was lit (not black). */
  private judged: { frame: Frame; lit: boolean } | null = null;
  private constructor(
    private readonly cdp: CDPSession,
    private readonly part: Locator | null,
  ) {
    cdp.on('Page.screencastFrame', (f) => {
      const frame = {
        t: f.metadata.timestamp ?? Date.now() / 1000,
        arrived: Date.now() / 1000,
        png: Buffer.from(f.data, 'base64'),
        cssWidth: f.metadata.deviceWidth,
      };
      if (this.on) this.frames.push(frame);
      this.last = frame;
      void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => undefined);
    });
  }
  /** Listening before the screencast starts: a frame left unanswered would stop it. */
  static async of(page: Page, part: Locator | null = null): Promise<Recorder> {
    const recorder = new Recorder(await page.context().newCDPSession(page), part);
    // A part of a page at its own pixels, at most 1280 wide: an operator's or phone's picture is small.
    const frame = part ? { maxWidth: 1280, maxHeight: 1280 } : FRAME;
    await recorder.cdp.send('Page.startScreencast', { format: 'png', ...frame, everyNthFrame: 1 });
    return recorder;
  }
  async start(): Promise<void> {
    if (this.part) {
      await expect(this.part).toBeVisible();
      this.box = await this.part.boundingBox();
      if (!this.box) throw new Error('the recorded part of the page is not on it');
    }
    this.frames = [];
    this.on = true;
    this.before = this.last;
    this.since = Date.now() / 1000;
  }
  /**
   * Whether the screen has drawn what it shows since `since` (s): its last frame was captured since then, is not black,
   * and no new frame has come for `stillMs` (polled: flashTransitions' `drawnBefore`). A renderer stalled for seconds
   * draws nothing, then black and what it had before, then what it shows now (GA29f's Windows runner, 17 Dec).
   */
  drawnSince(since: number, stillMs: number): boolean {
    const last = this.last;
    if (!last) return false;
    if (this.judged?.frame !== last)
      this.judged = { frame: last, lit: lightOfFrame(last.png, (w) => this.cropOf(last, w)).mean > 0.005 };
    return this.judged.lit && last.t >= since && Date.now() - last.arrived * 1000 >= stillMs;
  }
  /**
   * Whether the screen has drawn at all (black too) and sent no new frame for `stillMs` (flash-lt-stall.ts drewAndStill,
   * polled before each lower third).
   */
  settled(stillMs: number): boolean {
    return drewAndStill(this.last ? this.last.arrived * 1000 : null, Date.now(), stillMs);
  }
  /** How long ago the screen's last frame came (ms), null if none ever did: evidence only. */
  lastFrameAgoMs(): number | null {
    return this.last ? Math.round(Date.now() - this.last.arrived * 1000) : null;
  }
  /** The recorded part, in a frame's own pixels. */
  private cropOf(frame: Frame, pngWidth: number): Crop | null {
    if (!this.box) return null;
    const k = pngWidth / Math.max(1, frame.cssWidth);
    return { x: this.box.x * k, y: this.box.y * k, width: this.box.width * k, height: this.box.height * k };
  }
  /**
   * The frames since start, each measured; the recording's own start and end times (ms). For evidence when a spec
   * fails: when the recording started (s), the screen before it, and each frame as it arrived.
   */
  stop(
    from: number,
    to: number,
  ): {
    at: number[];
    lights: Light[];
    from: number;
    to: number;
    pngs: Buffer[];
    since: number;
    before: Shot | null;
    arrivals: Shot[];
  } {
    this.on = false;
    const frames = this.frames;
    this.frames = [];
    const before = this.before;
    const first = frames[0];
    const prepended = before !== null && (!first || before.t < first.t);
    if (before !== null && prepended) frames.unshift({ ...before, t: first ? first.t - 1 / FPS : before.t });
    const watch = redWatch();
    const lights = frames.map((f) => lightOfFrame(f.png, (w) => this.cropOf(f, w), watch));
    const shots = frames.map((f, i) => ({
      t: f.t,
      arrived: f.arrived,
      mean: lights[i]?.mean ?? 0,
      png: f.png,
    }));
    return {
      at: frames.map((f) => f.t),
      lights,
      from,
      to,
      pngs: frames.map((f) => f.png),
      since: this.since,
      before: before && {
        t: before.t,
        arrived: before.arrived,
        mean: prepended
          ? (lights[0]?.mean ?? 0)
          : lightOfFrame(before.png, (w) => this.cropOf(before, w)).mean,
        png: before.png,
      },
      arrivals: prepended ? shots.slice(1) : shots,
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
  /** The longest the screen went with no frame, from the recording's start to its last frame (ms; flash-gpu-end.ts). */
  stallMs: number;
  fails: string[];
}

/** The recording on a 60-a-second grid (the frame shown at each moment), measured as flash-pixels.spec.ts does. */
function measured(rec: {
  at: number[];
  lights: Light[];
  from: number;
  to: number;
  since: number;
  arrivals: readonly { t: number }[];
}): Measure {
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
      stallMs: Infinity,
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
  const red = redSwings(grid, FPS);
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
    stallMs: longestStill(
      rec.since,
      rec.arrivals.map((a) => a.t),
    ),
    fails,
  };
}

interface Surface {
  /** The hall, the stream, or another screen a setup records: a key and fill pair, the operator's, a phone's. */
  name: string;
  page: Page;
  rec: Recorder;
  /** Its page's root, which says the movement it draws (data-movement), where it has one. */
  root?: Locator;
}

/**
 * Where a run records, besides the hall's output and the stream's Program (each Bold or Calm as the run asks; the chip
 * on). None set: the hall at 1920 × 1080 and the stream, both with no preference for reduced motion.
 */
export interface ScreenSetup {
  /** The hall's screen drawn at this size (its window as ever, 960 × 540: it is scaled to fit). */
  canvas?: { width: number; height: number };
  /** Every recorded page asks for reduced motion, as a computer set to reduce motion asks of each of its windows. */
  reduced?: boolean;
  /** The operator window at this size; its LIVE picture recorded ('operator'). */
  operator?: { width: number; height: number };
  /** A phone (Chromium, a Pixel 7's screen) paired as a remote; its live picture recorded ('phone'). */
  phone?: boolean;
  /** A key and fill pair in place of the hall ('fill' and 'key'), on the main display and a copy of it. */
  keyFill?: boolean;
}

/** The output page drawing `screenId`'s screen. */
async function outputOf(app: ElectronApplication, screenId: string): Promise<Page> {
  let found: Page | undefined;
  await expect
    .poll(async () => {
      for (const p of outputPages(app))
        if ((await p.getByTestId('output-root').getAttribute('data-screen')) === screenId) found = p;
      return found !== undefined;
    })
    .toBe(true);
  if (!found) throw new Error(`no output for ${screenId}`);
  return found;
}

/** A key and fill pair on every test display (the main one and its copy): its fill's and its key's output pages. */
async function keyFillPair(app: ElectronApplication, win: Page): Promise<{ fill: Page; key: Page }> {
  const on = (await testDisplays(win)).map((x) => x.id);
  const made = await win.evaluate(async (on) => {
    const d = (globalThis as PageGlobals).drashti;
    const group = await d.screens.createGroup('Placeholder switcher');
    if (!group.ok) throw new Error(group.message);
    const id = group.snapshot.groups.find((g) => g.name === 'Placeholder switcher')?.id ?? '';
    const role = await d.screens.setGroupRole(id, 'keyfill');
    if (!role.ok) throw new Error(role.message);
    for (const display of on) {
      const used = await d.screens.assignDisplay(id, display, { coverOperator: true });
      if (!used.ok) throw new Error(used.message);
    }
    return (await d.screens.get()).groups.find((g) => g.id === id)?.screens ?? [];
  }, on);
  expect(made.map((x) => x.feed)).toEqual(['fill', 'key']);
  return { fill: await outputOf(app, made[0]?.id ?? ''), key: await outputOf(app, made[1]?.id ?? '') };
}

/** How long each screen has to draw the slide before a Take (flashTransitions' `drawnBefore`, O69), strict. */
const DRAWN_BEFORE_MS = 20_000;

/**
 * A runner whose screens may draw nothing for longer (O83, the lead's ruling of 18 Dec 2026, class 2): one with no real
 * graphics chip (O50's rule, stream-sound-nochip.ts noRealGpu: CI's Windows, Microsoft's Basic Render Driver) or CI's
 * virtual Mac (ci-virtual-mac.ts). Its renderer and why, or null: every machine with a real chip, strict.
 */
async function slowRenderer(
  app: ElectronApplication,
  win: Page,
): Promise<{ renderer: string; why: string } | null> {
  const { vm } = await waitsFor(win);
  if (vm) return { renderer: vm.renderer, why: 'CI virtual Mac' };
  const none = noRealGpu(await chipOf(app), await webglReadingOf(win));
  return none ? { renderer: none.renderer, why: none.reasons.join(', ') } : null;
}

/**
 * O93 (GA29t Mac part 10, flash-29-gpu-end): CI's virtual Mac's stream page was still loading its fonts and warming
 * at 30 s, its retry passing; there each screen's ready wait gets O40's allowance (waits.readyMs, 60 s), said in a
 * FLASH29-READY-VM-CAP line when used past 30 s. Strict (WARMING_STALE_MS) everywhere else.
 */
const FLASH29_READY_VM_CAP = 'FLASH29-READY-VM-CAP';
const readyTimed = vmCapTimed(FLASH29_READY_VM_CAP);

async function openStream(win: Page, app: ElectronApplication, waits: Waits): Promise<Page> {
  await win.getByTestId('open-stream').click();
  const program = await streamPage(app);
  await readyTimed(waits, 'the stream’s fonts', WARMING_STALE_MS, () =>
    expect(program.getByTestId('program-root')).toHaveAttribute('data-fonts', 'ready', {
      timeout: waits.readyMs,
    }),
  );
  await readyTimed(waits, 'the stream’s warm-up', WARMING_STALE_MS, () =>
    expect(program.getByTestId('program-root')).not.toHaveAttribute('data-warm-up', 'warming', {
      timeout: waits.readyMs,
    }),
  );
  return program;
}

async function moveAll(app: ElectronApplication, surfaces: readonly Surface[], movement: Movement) {
  await setMovement(app, movement);
  for (const s of surfaces) if (s.root) await expect(s.root).toHaveAttribute('data-movement', movement);
}

/** Every measure of a part, kept as JSON when UI29_FLASH_OUT names a file. */
export function keep(part: string, count: number, results: Results): void {
  const file = process.env['UI29_FLASH_OUT'];
  if (!file) return;
  // Each test of a run adds its part: a spec of several tests (flash-29-screens) keeps every one. The file is the
  // run's own (start each run with none there).
  const kept = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>) : {};
  writeFileSync(
    file,
    JSON.stringify({ ...kept, [part]: { count, summary: summary(results), results } }, null, 1),
  );
}

/**
 * Both screens recorded through `run`; each measured. UI29_FLASH_FRAMES=<folder> also keeps every frame (PNG) and, per
 * recording, a JSON of each frame's time and light and the moments `run` marked (each in seconds, as the frames').
 */
/** One recording of one screen, frame by frame as it arrived: kept for a spec that asks (`flashTransitions`' evidence). */
export interface FlashEvidence {
  label: string;
  surface: string;
  marks: { what: string; t: number }[];
  since: number;
  before: Shot | null;
  arrivals: Shot[];
}

/**
 * P_EVIDENCE (flash-29-gpu-end:18, reh1 on Windows: a red-to-grey recording held a whole frame of the slide live
 * before the cut, and started from black). Only for the recordings `failed` names, so a passing run adds nothing: each
 * frame's picture in the test's own folder, the recording attached, and one line: when each frame was captured and
 * arrived, in ms from the recording's start (a capture below 0 is a frame from before the recording), and its light.
 */
export async function keepEvidence(
  info: TestInfo,
  evidence: readonly FlashEvidence[],
  failed: (e: FlashEvidence) => boolean,
): Promise<void> {
  const dir = info.outputPath('flash-evidence');
  const round = (v: number) => Math.round(v * 1000) / 1000;
  for (const e of evidence.filter(failed)) {
    mkdirSync(dir, { recursive: true });
    const name = `${e.label}-${e.surface}`.replace(/[^\w.-]+/gu, '_');
    const ms = (t: number) => Math.round((t - e.since) * 1000);
    const shot = (a: Shot, file: string) => {
      writeFileSync(join(dir, file), a.png);
      return { captured: ms(a.t), arrived: ms(a.arrived), mean: round(a.mean), file };
    };
    const before = e.before && shot(e.before, `${name}-before.png`);
    const frames = e.arrivals.map((a, i) => shot(a, `${name}-${String(i).padStart(4, '0')}.png`));
    const marks = e.marks.map((m) => ({ what: m.what, ms: ms(m.t) }));
    const json = join(dir, `${name}.json`);
    writeFileSync(
      json,
      JSON.stringify({ label: e.label, surface: e.surface, marks, before, frames }, null, 1),
    );
    await info.attach(`flash-evidence-${name}.json`, { path: json, contentType: 'application/json' });
    const line = (f: { captured: number; arrived: number; mean: number }) =>
      `${String(f.captured)}@${String(f.arrived)}:${String(f.mean)}`;
    console.log(
      `FLASH-EVIDENCE ${e.label} | ${e.surface} | ${marks.map((m) => `${m.what} ${String(m.ms)}`).join(', ')} | before ${before ? line(before) : 'none'} | ${frames.map(line).join(' ')}`,
    );
  }
}

async function recordBoth(
  surfaces: readonly Surface[],
  label: string,
  run: (mark: (what: string) => void) => Promise<void>,
  evidence?: FlashEvidence[],
): Promise<Record<string, Measure>> {
  const marks: { what: string; t: number }[] = [];
  const from = Date.now();
  for (const s of surfaces) await s.rec.start();
  await run((what) => marks.push({ what, t: Date.now() / 1000 }));
  const to = Date.now();
  const out: Record<string, Measure> = {};
  const dir = process.env['UI29_FLASH_FRAMES'];
  const index: Record<string, { t: number; mean: number; file: string }[]> = {};
  for (const s of surfaces) {
    const rec = s.rec.stop(from, to);
    out[s.name] = measured(rec);
    evidence?.push({
      label,
      surface: s.name,
      marks,
      since: rec.since,
      before: rec.before,
      arrivals: rec.arrivals,
    });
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

/**
 * The app with the hall's output (or a key and fill pair) and the stream's Program open, and what `setup` adds, each
 * recording; the chip on. `close` stops the recordings, the phone and the app.
 */
async function screens(setup: ScreenSetup = {}) {
  // Not on CI's EPYC 7763 Windows runners (O75): there, software WebGL told the chip is on crashes the screens.
  skipOnCiEpyc7763('flash-29 screens');
  const { app } = await launchApp(
    {
      DRASHTI_WINDOWED_OUTPUTS: '1',
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
      ...(setup.keyFill ? { DRASHTI_EXTRA_DISPLAYS: '1' } : {}),
      ...(setup.phone ? NETWORK_ENV : {}),
    },
    undefined,
    {},
    PLAIN_COLOURS,
  );
  const win = await operatorPage(app);
  await operatorReady(win);
  // A live colour's own light never rests, and each Take waits here for every window to rest: Moving Off (its setting).
  await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMoving(false));
  await expect(win.locator('html')).toHaveAttribute('data-moving', 'off');
  const waits = await waitsFor(win);
  // The screens' fonts and the stream's fonts and warm-up: three waits widened on CI's virtual Mac (O93).
  allowTestTime(FLASH29_READY_VM_CAP, waits, 3);
  const pages: { name: string; page: Page; root?: Locator; part?: Locator }[] = [];
  if (setup.keyFill) {
    const { fill, key } = await keyFillPair(app, win);
    for (const [name, page] of [
      ['fill', fill],
      ['key', key],
    ] as const)
      pages.push({ name, page, root: page.getByTestId('output-root') });
  } else {
    const screenId = await setUpScreen(win);
    const canvas = setup.canvas;
    if (canvas) {
      const done = await win.evaluate(
        ({ id, canvas }) =>
          (globalThis as PageGlobals).drashti.screens.updateScreen(id, {
            canvasWidth: canvas.width,
            canvasHeight: canvas.height,
          }),
        { id: screenId, canvas },
      );
      expect(done.ok, 'the hall drawn at its new size').toBe(true);
    }
    const out = await outputPage(app);
    if (canvas)
      await expect(out.getByTestId('scene')).toHaveAttribute(
        'data-canvas',
        `${String(canvas.width)}x${String(canvas.height)}`,
      );
    pages.push({ name: 'hall', page: out, root: out.getByTestId('output-root') });
  }
  for (const p of pages)
    await readyTimed(waits, `the ${p.name}’s fonts`, WARMING_STALE_MS, () =>
      expect(p.page.getByTestId('output-root')).toHaveAttribute('data-fonts', 'ready', {
        timeout: waits.readyMs,
      }),
    );
  const program = await openStream(win, app, waits);
  pages.push({ name: 'stream', page: program, root: program.getByTestId('program-root') });
  if (setup.operator) {
    await sizeOperatorWindow(app, win, setup.operator);
    pages.push({ name: 'operator', page: win, part: win.getByTestId('live-preview') });
  }
  let phone: Device | null = null;
  if (setup.phone) {
    const { base } = await networkOn(win);
    phone = await device('chromium');
    await pairByQr(phone.page, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    await expect(phone.page.getByTestId('remote-live')).toBeVisible({ timeout: 30_000 });
    pages.push({ name: 'phone', page: phone.page, part: phone.page.getByTestId('remote-live') });
  }
  const surfaces: Surface[] = [];
  for (const p of pages) {
    await p.page.emulateMedia({ reducedMotion: setup.reduced ? 'reduce' : 'no-preference' });
    surfaces.push({
      name: p.name,
      page: p.page,
      root: p.root,
      rec: await Recorder.of(p.page, p.part ?? null),
    });
  }
  const close = async () => {
    for (const s of surfaces) await s.rec.close();
    await phone?.close();
    await app.close();
  };
  // Read once, untimed: with no graphics chip a lower third may take longer to be gone (flash-lt-stall.ts).
  const chip: Chip = await chipOf(app);
  return { app, win, surfaces, close, chip };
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

/**
 * A lower third shown, kept on air for `onAir` ms, taken over by a second for `takeover` ms, then hidden. `again`: a
 * third taken over the second that long into its takeover (a rapid Take), then `takeover` ms before the hide.
 */
async function lowerThirdRun(
  win: Page,
  chip: Chip,
  surfaces: readonly Surface[],
  label: string,
  a: LowerThirdInput & { id: string },
  b: LowerThirdInput & { id: string },
  times: { onAir: number; takeover: number; out: number },
  again: { input: LowerThirdInput & { id: string }; afterMs: number } | null = null,
) {
  // Each screen has drawn (black counts) and is still before the lower third comes, within 20 s: a renderer stalled from
  // its start sends no frame at all, and its recording would have nothing to judge (GA29l's Windows flash-29-calm:39,
  // "no frame was recorded" on both screens). The run itself is recorded and judged as before.
  for (const s of surfaces)
    await expect
      .poll(() => s.rec.settled(500), {
        message: `${label}: the ${s.name} drew before the lower third within 20 s`,
        timeout: LT_DRAWN_BEFORE_MS,
        intervals: [25],
      })
      .toBe(true);
  return recordBoth(surfaces, label, async (mark) => {
    await letTimePass(win, 150, 'recorded still before it comes in');
    mark('show');
    await dispatch(win, { type: 'showLowerThird', lowerThird: a });
    await letTimePass(win, times.onAir, 'its in, and on air through its loop');
    mark('takeover');
    await dispatch(win, { type: 'showLowerThird', lowerThird: b });
    if (again) {
      await letTimePass(win, again.afterMs, 'the takeover, part-way');
      mark('takeover again');
      await dispatch(win, { type: 'showLowerThird', lowerThird: again.input });
    }
    await letTimePass(win, times.takeover, 'the takeover, drawn in real time');
    mark('hide');
    await dispatch(win, { type: 'hideLowerThird' });
    await letTimePass(win, times.out, 'its out, drawn in real time');
    // Gone from each screen within 10 s; with no chip only, within Main's warming allowance, said (LT-STALL).
    const info = test.info();
    for (const s of surfaces) {
      const waited = Date.now();
      const where = `${basename(info.file)}:${String(info.line)}`;
      try {
        await expect(s.page.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: ltGoneWaitMs(chip) });
      } catch (error) {
        // Evidence only, the wait as it was: a page that answers nothing at all (its renderer frozen, GA29l's Windows
        // flash-29-reduced:68, "Received: undefined") is said apart from a lower third left on its screen.
        const waitedMs = Date.now() - waited;
        const answers = await s.page
          .waitForFunction(() => true, undefined, { timeout: 2000 })
          .then(
            () => true,
            () => false,
          );
        if (!answers) {
          const line = ltNoAnswerLine(where, label, s.name, chip, waitedMs, s.rec.lastFrameAgoMs());
          console.log(line);
          info.annotations.push({ type: 'LT-STALL', description: line });
        }
        throw error;
      }
      const stall = ltStallLine(where, label, s.name, chip, Date.now() - waited);
      if (stall) {
        console.log(stall);
        info.annotations.push({ type: 'LT-STALL', description: stall });
      }
    }
    await letTimePass(win, 300, 'recorded past its end');
  });
}

const LINES_A = ['Placeholder name', 'ભૂમિકા · Placeholder role', 'Placeholder detail'] as const;
const LINES_B = ['Placeholder other', 'ભૂમિકા · Placeholder next', 'Placeholder more'] as const;

/** The pairs of slides a transition runs between (flash-pixels' pictures): their places in the deck. */
export type TransitionPair = 'dark to bright' | 'red to grey' | typeof QUICK_PRESSES;
/**
 * Next pressed four times, a quarter of a second apart, between two slides on the same middling picture with different
 * words: only what the change itself does can flash (a Fade does nothing there).
 */
export const QUICK_PRESSES = 'four quick presses';
const PAIRS: Readonly<Record<TransitionPair, readonly [number, number]>> = {
  'dark to bright': [0, 1],
  'red to grey': [2, 3],
  [QUICK_PRESSES]: [4, 5],
};

/** What a page's slide layers said they draw while a transition ran: each "kind ms" seen (data-transition{,-ms}). */
const watchDrawn = (page: Page) =>
  page.evaluate(() => {
    const g = globalThis as unknown as { flashDrawn?: Set<string>; flashWatch?: MutationObserver };
    g.flashWatch?.disconnect();
    const seen = new Set<string>();
    g.flashDrawn = seen;
    const note = (el: Element) => {
      const kind = el.getAttribute('data-transition');
      if (el.getAttribute('data-fading') === 'true' && kind)
        seen.add(`${kind} ${el.getAttribute('data-transition-ms') ?? '?'}`);
    };
    g.flashWatch = new MutationObserver((records) => {
      for (const r of records) {
        if (r.target instanceof Element && r.target.matches('[data-layer="slide"]')) note(r.target);
        for (const n of r.addedNodes)
          if (n instanceof Element)
            for (const el of [n, ...n.querySelectorAll('[data-layer="slide"]')])
              if (el.matches('[data-layer="slide"]')) note(el);
      }
    });
    g.flashWatch.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-fading', 'data-transition', 'data-transition-ms'],
    });
  });
const drawnSeen = (page: Page) =>
  page.evaluate(() => [
    ...((globalThis as unknown as { flashDrawn?: Set<string> }).flashDrawn ?? new Set<string>()),
  ]);

/**
 * How many times an element matching `selector` was shown (its inline display set to anything but none) on a page from
 * now: a GPU layer's canvas, which its binding shows only once it has painted (bh-review: a run whose GPU layer never
 * drew judges only its fallback).
 */
const watchShown = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const g = globalThis as unknown as { flashShown?: { n: number }; flashShownWatch?: MutationObserver };
    g.flashShownWatch?.disconnect();
    const seen = { n: 0 };
    g.flashShown = seen;
    const look = (el: Element) => {
      if (el.matches(sel) && el instanceof HTMLElement && el.style.display !== 'none') seen.n += 1;
    };
    g.flashShownWatch = new MutationObserver((records) => {
      for (const r of records) {
        if (r.target instanceof Element) look(r.target);
        for (const n of r.addedNodes)
          if (n instanceof Element) for (const el of [n, ...n.querySelectorAll(sel)]) look(el);
      }
    });
    g.flashShownWatch.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style'],
    });
  }, selector);
const shownSeen = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { flashShown?: { n: number } }).flashShown?.n ?? 0);

/**
 * Each kind from each pair of slides (both, unless `pairs` says), as the audience sees it at each movement, on the
 * screens `setup` gives. `repeats` runs each more than once (the label then ends in its run); a run's frames are
 * recorded from before it starts until after it settles. `drawn`, when given, is what the first screen's slide layer
 * must say it draws for a kind at a movement (its kind and length): checked on every run. `durationMs` is the length
 * asked of each (100 unless given: the policy draws each kind at its own shortest). `shown`, when given, is a selector
 * every recorded screen must have shown (see watchShown) in at least one of each kind's runs. `before`, when given, runs
 * once the screens are up, before anything else. `drawnBefore`: before each run's Take, each screen must have drawn the
 * slide before in its own frames (Recorder.drawnSince), not only in its page, within 20 s.
 */
export async function flashTransitions(
  kinds: readonly TransitionKind[],
  results: Results,
  {
    movements = ['calm', 'bold'],
    repeats = 1,
    pairs = ['dark to bright', 'red to grey'],
    setup = {},
    drawn,
    evidence,
    durationMs = 100,
    shown,
    before,
    drawnBefore = false,
  }: {
    movements?: readonly Movement[];
    repeats?: number;
    pairs?: readonly TransitionPair[];
    setup?: ScreenSetup;
    drawn?: (kind: TransitionKind, movement: Movement) => { kind: TransitionKind; ms: number };
    /** Each recording, frame by frame as it arrived, for `keepEvidence` should the spec's judge fail. */
    evidence?: FlashEvidence[];
    durationMs?: number;
    shown?: string;
    /** Run once the screens are up, before anything is made or recorded (a spec's own look at them: it may skip). */
    before?: (surfaces: readonly { name: string; page: Page }[], app: ElectronApplication) => Promise<void>;
    drawnBefore?: boolean;
  } = {},
): Promise<void> {
  const { app, win, surfaces, close } = await screens(setup);
  try {
    if (before) await before(surfaces, app);
    // Each screen's slide before within DRAWN_BEFORE_MS; on a slow renderer (O83) within VM_WAIT_MS, said in a
    // FLASH29-DRAWN-CAP line past the strict bound (GA29p's Windows, job 154318112925: the stream drew none in 20 s at
    // the first Take, its worker held 6-9 s; its retry drew it). A screen that never draws still fails, by name.
    const slow = drawnBefore ? await slowRenderer(app, win) : null;
    const drawnWithinMs = slow ? VM_WAIT_MS : DRAWN_BEFORE_MS;
    const dir = mkdtempSync(join(tmpdir(), 'drashti-flash29-'));
    const files = await Promise.all(
      (
        [
          ['Placeholder dark', halves('70,70,110', '20,20,30')],
          ['Placeholder bright', halves('70,70,110', '235,235,215')],
          ['Placeholder red', plain('255,0,0')],
          ['Placeholder grey', plain('127,127,127')],
          ['Placeholder middle', plain('115,115,115')],
        ] as const
      ).map(([name, patches]) => drawPicture(win, join(dir, `${name}.png`), [...patches])),
    );
    const [dark = '', bright = '', red = '', grey = '', middle = ''] = await importAndGetIds(win, files);
    const id = await makeSlides(
      win,
      'Placeholder flash 29',
      [
        { picture: dark, words: 'Placeholder words one\nPlaceholder line two' },
        { picture: bright, words: 'Placeholder words three\nPlaceholder line four' },
        { picture: red },
        { picture: grey },
        { picture: middle, words: 'Placeholder words five\nPlaceholder line six' },
        { picture: middle, words: 'Placeholder words seven\nPlaceholder line eight' },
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
    const first = surfaces[0];
    if (!first) throw new Error('no screen is recorded');
    // With `shown`: how many times each kind's GPU layer was shown on each screen, over its runs.
    const shownBy = new Map<string, number>();
    for (const movement of movements) {
      await moveAll(app, surfaces, movement);
      for (let run = 1; run <= repeats; run++)
        for (const kind of kinds)
          for (const pair of pairs) {
            const [from, to] = PAIRS[pair];
            const label = `${movement} ${kind}, ${pair}${repeats > 1 ? `, run ${String(run)}` : ''}`;
            await setTransition(win, id, { kind: 'cut', durationMs: 0 });
            const cutAt = Date.now() / 1000;
            await goLive(win, id, from);
            await still();
            await letTimePass(win, 250, 'the screens rest on the slide before');
            if (drawnBefore)
              for (const s of surfaces) {
                const askedAt = Date.now();
                await expect
                  .poll(() => s.rec.drawnSince(cutAt, 500), {
                    message: `${label}: the ${s.name} drew the slide before within ${String(drawnWithinMs / 1000)} s`,
                    timeout: drawnWithinMs,
                    intervals: [25],
                  })
                  .toBe(true);
                const ms = Date.now() - askedAt;
                if (slow && ms > DRAWN_BEFORE_MS)
                  console.info(
                    `FLASH29-DRAWN-CAP ${JSON.stringify({ label, surface: s.name, ms, ...slow })}`,
                  );
              }
            await setTransition(win, id, { kind, durationMs });
            if (drawn) await watchDrawn(first.page);
            if (shown) for (const s of surfaces) await watchShown(s.page, shown);
            results[label] = await recordBoth(
              surfaces,
              label,
              async (mark) => {
                await letTimePass(win, 150, 'recorded still before the transition');
                mark('go');
                await goLive(win, id, to);
                if (pair === QUICK_PRESSES)
                  for (const next of [from, to, from]) {
                    await letTimePass(win, 240, 'a quick press of Next after the last');
                    await goLive(win, id, next);
                  }
                await letTimePass(win, 200, 'the transition begins');
                await still();
                await letTimePass(win, 400, 'recorded past its end');
              },
              evidence,
            );
            if (drawn) {
              const want = drawn(kind, movement);
              // Through the universes, or one the graphics chip draws, pressed again while it still runs, is a Fade by the
              // engine's word (asPressed).
              const again = pair === QUICK_PRESSES && fadesPressedAgain(kind) ? 'dissolve 500' : null;
              expect(
                (await drawnSeen(first.page)).filter((was, i) => i === 0 || was !== again),
                `${label}: what the ${first.name} drew`,
              ).toEqual([`${want.kind} ${String(want.ms)}`]);
            }
            if (shown)
              for (const s of surfaces) {
                const key = `${movement} ${kind} on the ${s.name}`;
                shownBy.set(key, (shownBy.get(key) ?? 0) + (await shownSeen(s.page)));
              }
          }
    }
    if (shown) {
      // P_EVIDENCE_V1: how often each kind's GPU layer was shown on each screen, said whether or not it passes.
      console.log(`P_EVIDENCE_V1 flash-29 shown ${shown}: ${JSON.stringify(Object.fromEntries(shownBy))}`);
      const never = [...shownBy].filter(([, n]) => n === 0).map(([key]) => key);
      expect(never, `GPU layers (${shown}) never shown, so only their fallback was judged`).toEqual([]);
    }
  } finally {
    await close();
  }
}

/** The lengths a lower third's run waits through: on air (its in and more), its takeover, its out (and more). */
interface LtTimes {
  onAir: number;
  takeover: number;
  out: number;
}
/** Calm draws every lower third as its landed pose, faded in over 250 ms, out over 180, its takeover over 250. */
const CALM_TIMES: LtTimes = { onAir: 250 + 300, takeover: 250 + 300, out: 180 + 300 };

/** A lower third to run: its name in the results, what is shown (its lines given; the logo's library id), how long. */
export interface LtItem {
  id: string;
  input: (lines: readonly string[], logo: string) => LowerThirdInput;
  times: LtTimes;
  /** What takes it over: by default, a second of its own. */
  next?: (lines: readonly string[], logo: string) => LowerThirdInput;
  /** A third, of the second's kind, taken over the second this long into its takeover (a rapid Take). */
  againAfterMs?: number;
}

/** What a lower third is drawn over on the hall: nothing (black), or a bright picture. The stream: always black. */
export type Behind = 'black' | 'bright';

/** A bright picture (235, 235, 215: light about 0.8) live on the hall; the stream's Camera layout stays black. */
async function brightBehind(win: Page, surfaces: readonly Surface[]): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-flash29-bright-'));
  const [bright] = await importAndGetIds(win, [
    await drawPicture(win, join(dir, 'Placeholder bright behind.png'), [...plain('235,235,215')]),
  ]);
  if (!bright) throw new Error('the bright picture was not added to the library');
  const id = await makeSlides(win, 'Placeholder bright behind', [{ picture: bright }], {
    kind: 'cut',
    durationMs: 0,
  });
  const cutAt = Date.now() / 1000;
  await goLive(win, id, 0);
  for (const s of surfaces)
    if (s.name !== 'stream') {
      await expect(s.page.locator('[data-layer="slide"]').first()).toBeVisible({ timeout: 10_000 });
      // Drawn in its own frames, not only in its page (O72: GA29l's Windows flash-29-calm:39 drew nothing at all).
      await expect
        .poll(() => s.rec.drawnSince(cutAt, 500), {
          message: `the ${s.name} drew the bright picture within 20 s`,
          timeout: LT_DRAWN_BEFORE_MS,
          intervals: [25],
        })
        .toBe(true);
    }
  await letTimePass(win, 500, 'the bright picture settles behind');
}

/**
 * Each lower third shown, taken over by a second of its own, and hidden, on the screens `setup` gives, at
 * `movement` (Calm: Calm's lengths), over `behind` on the hall; each with a logo (an item's input may leave it out).
 */
export async function flashLowerThirds(
  items: readonly LtItem[],
  results: Results,
  {
    movement = 'bold',
    setup = {},
    behind = 'black',
  }: { movement?: Movement; setup?: ScreenSetup; behind?: Behind } = {},
): Promise<void> {
  const { app, win, surfaces, close, chip } = await screens(setup);
  try {
    await moveAll(app, surfaces, movement);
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
    if (behind === 'bright') await brightBehind(win, surfaces);
    let n = 0;
    for (const item of items) {
      const shown = (lines: readonly string[]) => ({
        ...item.input(lines, logo),
        id: `flash29-${String(n++)}`,
      });
      const next = (lines: readonly string[]) => ({
        ...(item.next ?? item.input)(lines, logo),
        id: `flash29-${String(n++)}`,
      });
      results[item.id] = await lowerThirdRun(
        win,
        chip,
        surfaces,
        item.id,
        shown(LINES_A),
        next(LINES_B),
        movement === 'calm' ? CALM_TIMES : item.times,
        item.againAfterMs === undefined ? null : { input: next(LINES_A), afterMs: item.againAfterMs },
      );
    }
  } finally {
    await close();
  }
}

/** Each reviewed alpha.29 lower-third motion: in, on air through a loop (up to 3 s), its takeover, out. No logo. */
export function motionItems(ids: readonly string[]): LtItem[] {
  return ids.map((id) => {
    const motion = ltMotion29(id);
    if (!motion) throw new Error(`${id}: no LtMotion29 is registered`);
    const inLen = motion.owns.includes('in') ? motion.inMs : 1200;
    const outLen = motion.owns.includes('out') ? motion.outMs : 1200;
    const loop = motion.loopMs > 0 ? Math.min(motion.loopMs, 3000) : 1500;
    return {
      id,
      input: (lines) =>
        lowerThirdInputSchema.parse({
          lines: lines.slice(0, 2),
          look: DEFAULT_LOWER_THIRD_LOOK,
          where: 'both',
          animation: id,
        }),
      times: { onAir: inLen + loop, takeover: 1500, out: outLen + 300 },
    };
  });
}

/** A saved input with the run's lines in its lines' places (a line it leaves empty stays empty) and the logo. */
const withLines = (savedInput: unknown) => {
  const saved = lowerThirdInputSchema.parse(savedInput);
  return (lines: readonly string[], logo: string) =>
    lowerThirdInputSchema.parse({
      ...saved,
      lines: saved.lines.map((l, i) => (l.trim() === '' ? '' : (lines[i] ?? ''))),
      where: 'both',
      logo: { media: logo },
    });
};

/**
 * Each alpha.29 template, with a logo: in, the loop's active part (each loop moves only at the start of its period,
 * then rests until the next), the takeover by a second lower third of the same template (its own plan), out.
 */
export function templateItems(designs: readonly TemplateDesign29[]): LtItem[] {
  return designs.map((d) => {
    const plan = d.motion.plan;
    const loop = plan.loop ? plan.loop.periodMs * plan.loop.activeFraction : 0;
    return {
      id: d.id,
      input: withLines(d.template.input),
      times: {
        onAir: plan.in.ms + loop + 300,
        takeover: (plan.takeover?.ms ?? 600) + 300,
        out: plan.out.ms + 300,
      },
    };
  });
}

/**
 * Each of the 108 templates saved before alpha.29, as saved, with a logo. One drawn with a reviewed motion runs for
 * its lengths, as motionItems does; any other 1.8 s on air (its in, and a loop's start), 1 s of takeover, 1.3 s out.
 */
export function savedItems(templates: readonly LowerThirdTemplate[]): LtItem[] {
  return templates.map((t) => {
    const motion = ltMotion29(lowerThirdInputSchema.parse(t.input).animation);
    const times = motion
      ? {
          onAir: (motion.owns.includes('in') ? motion.inMs : 1200) + Math.min(motion.loopMs || 1500, 3000),
          takeover: 1500,
          out: (motion.owns.includes('out') ? motion.outMs : 1200) + 300,
        }
      : { onAir: 1800, takeover: 1000, out: 1300 };
    return { id: t.id, input: withLines(t.input), times };
  });
}

/** The reviewed motions, Bold, over black: the flash-29-lower-thirds suite. */
export const flashMotions = (ids: readonly string[], results: Results) =>
  flashLowerThirds(motionItems(ids), results);

/** The alpha.29 templates, Bold, over black, with a logo: the flash-29-templates suite. */
export const flashTemplates = (designs: readonly TemplateDesign29[], results: Results) =>
  flashLowerThirds(templateItems(designs), results);

/** What the Lower Thirds Studio previews: a reviewed motion (its Animation tab) or a template (its gallery). */
/** A motion from the Studio's Animation tab, or a template from its gallery: its animation, and whether it is alpha.29's. */
/** One whole window recorded for `ms` as it stands, no Take in it (appearance-moving.spec.ts: a colour's moving light). */
export async function flashWindow(page: Page, label: string, ms: number, results: Results): Promise<void> {
  const rec = await Recorder.of(page);
  try {
    results[label] = await recordBoth([{ name: 'operator', page, rec }], label, async () => {
      await letTimePass(page, ms, `${label}: what moves in the window, recorded`);
    });
  } finally {
    await rec.close();
  }
}

export type StudioPick =
  { motion: string } | { template: string; name: string; animation: string; design: boolean };

/**
 * The Lower Thirds Studio's preview, recorded alone, through one whole round of each pick: it comes in, is held, goes
 * out, and after a gap plays again (StudioPreview.tsx). Over its Dark and Light backdrops; Calm (the operator's
 * interface Calm: the preview's Calm) and Bold (Lively, the chip on). A round is at most its in and out (1.5 s each,
 * Calm 250 and 180), held up to 3.5 s, and the gap of 0.7 s: each recorded for 7 s, Calm for 3 s.
 */
export async function flashStudio(picks: readonly StudioPick[], results: Results): Promise<void> {
  const { app } = await launchApp(
    { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_GPU_COMPOSITING: 'enabled' },
    undefined,
    {},
    PLAIN_COLOURS,
  );
  let rec: Recorder | null = null;
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    expect(
      await win.evaluate(() => (globalThis as PageGlobals).drashti.lowerThirds.studio(null)),
    ).toMatchObject({ ok: true });
    const studio = await windowShowing(
      app,
      (p) => p.url().includes('lower-thirds.html'),
      'the Lower Thirds studio',
    );
    await expect(studio.getByTestId('lt-studio')).toBeVisible({ timeout: 30_000 });
    await studio.emulateMedia({ reducedMotion: 'no-preference' });
    const preview = studio.getByTestId('lower-third-preview');
    rec = await Recorder.of(studio, preview);
    const surfaces: Surface[] = [{ name: 'studio', page: studio, rec }];
    const choose = async (pick: StudioPick) => {
      if ('motion' in pick) {
        await studio.getByRole('tab', { name: 'Animation' }).click();
        const row = studio
          .getByTestId('lower-third-design')
          .and(studio.locator(`[data-id="${pick.motion}"]`));
        await row.scrollIntoViewIfNeeded();
        await row.click();
        await expect(row).toHaveAttribute('aria-pressed', 'true');
        await expect(preview.locator(`svg[data-lt-motion29="${pick.motion}"]`)).toHaveCount(1);
      } else {
        // Nothing modal over the Studio first (a dialog or an alert dialog, or a dim left behind): named, not waited on.
        await expect
          .poll(
            () =>
              studio.evaluate(() =>
                [...document.querySelectorAll('[aria-modal="true"], [data-motion="scrim"]')].map(
                  (d) =>
                    `${d.getAttribute('role') ?? 'dim'}: ${
                      d.getAttribute('aria-label') ??
                      d.querySelector('h1, h2, h3')?.textContent ??
                      d.textContent.slice(0, 120)
                    }`,
                ),
              ),
            { message: `a dialog open over the Studio before ${pick.template} is picked`, timeout: 5_000 },
          )
          .toEqual([]);
        await studio.getByTestId('studio-templates').click();
        const picker = studio.getByRole('dialog', { name: 'Lower third templates' });
        await picker.getByRole('button', { name: 'All templates', exact: true }).click();
        await picker.getByRole('searchbox', { name: 'Find a template' }).fill(pick.name);
        await picker.locator(`[data-testid="studio-template"][data-template="${pick.template}"]`).click();
        await expect(picker).toBeHidden();
        // A new one from a template is asked first when the one open has changes (studio-store makeNew): the last
        // pick's words. They are thrown away, so this pick is what the preview plays (never the last, under a dim).
        const keep = studio.getByRole('alertdialog', { name: /^Keep your changes to/u });
        if ((await keep.count()) > 0) await keep.getByRole('button', { name: 'Throw them away' }).click();
        await expect(keep).toHaveCount(0);
        const layer = preview.getByTestId('lower-third-layer');
        await expect(layer).toHaveAttribute('data-lt-animation', pick.animation);
        if (pick.design) await expect(layer).toHaveAttribute('data-lt-template', pick.template);
      }
      await expect(preview).toHaveAttribute('data-playing', 'true');
    };
    for (const movement of ['calm', 'bold'] as const) {
      const motion: 'lively' | 'calm' = movement === 'bold' ? 'lively' : 'calm';
      expect(
        await win.evaluate((m) => (globalThis as PageGlobals).drashti.appearance.setMotion(m), motion),
      ).toEqual({ ok: true });
      await expect(studio.locator('html')).toHaveAttribute('data-interface-motion', motion);
      for (const backdrop of ['Dark', 'Light'] as const) {
        await studio
          .getByRole('radiogroup', { name: 'Behind the preview' })
          .getByRole('radio', { name: backdrop })
          .click();
        await expect(preview).toHaveAttribute('data-backdrop', backdrop.toLowerCase());
        for (const pick of picks) {
          await choose(pick);
          const id = 'motion' in pick ? pick.motion : pick.template;
          const label = `${movement} ${id} over ${backdrop}`;
          results[label] = await recordBoth(surfaces, label, async () => {
            await letTimePass(studio, movement === 'bold' ? 7000 : 3000, 'a whole round of the preview');
          });
        }
      }
    }
  } finally {
    await rec?.close();
    await app.close();
  }
}
