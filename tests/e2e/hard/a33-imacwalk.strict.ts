import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import {
  appendFileSync,
  closeSync,
  ftruncateSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  closeLibrary,
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  OWN_APPEARANCE,
  type PageGlobals,
  setUpScreen,
  windowShowing,
} from '../helpers/helpers';
import { closePipWindow, isPipWindow } from '../pip/pip-window';
import { makeClip } from '../helpers/seeing/hall-looks';
import { makeTestImage } from '../helpers/shows/test-media';

/*
 * One evening's presses on an older iMac, in one go (alpha.33): the start, filling the screen, Pro and Simple, the
 * panels, menus, a smart playlist, deleting and Undo, the Media list, the colours, a video in the hall and Next. One table
 * for each build, side by side when two are asked for.
 *   A33_BUILDS  this copy ("this") and others beside it on the disk, with commas between: base,this
 *               (one named twice is walked twice)
 *   A33_PARTS   only these parts, commas between, - for a space (their names stand at "part(" below); all when not said
 *   A33_CPU     how many times slower the processor is (3), A33_CHIP how many times the graphics process (3)
 *
 * How the slowness is made: the window has that iMac's own pixels; the page's thread is slowed by the debugging protocol
 * and Main's turns are taken; the graphics process is stopped by the system a part of each few milliseconds. At the
 * start, before a page can be asked, every process is stopped so. What it cannot give: a small chip's own slow filling of
 * pixels, and the recording's own cost.
 *
 * For each step, from its press (ms), by Chromium's own word for what reached the screen:
 *   first, last   the first and the last new picture; there: what was asked for is in the page
 *   pics, gap     the pictures shown, and the longest wait between two while something was being worked on
 *   page, main    the longest unbroken piece of work of the window's page, and of Main
 *   hall          the first picture on the hall's screen with what was asked for on it
 * It judges nothing but that each step did what it should. Placeholder content only.
 */
const CPU = Number(process.env['A33_CPU'] ?? 3);
const CHIP = Number(process.env['A33_CHIP'] ?? 3);
const BUILDS = (process.env['A33_BUILDS'] ?? 'this').split(',');
const PARTS = process.env['A33_PARTS']?.split(',');
const OUT = process.env['A31_OUT'];

/** Run by Node on its own: stops and lets go this test's own Drashti, `run` ms in each `run * times`. */
const BEAT = `
const { execFile } = require('node:child_process');
const { Worker, isMainThread, workerData } = require('node:worker_threads');
const RUN = 4;
if (isMainThread) {
  const parent = Number(process.argv.at(-1));
  const cells = new Int32Array(new SharedArrayBuffer(4 * 66));
  const [COUNT, REST, OVER] = [0, 64, 65];
  let chip = false;
  let over = false;
  const worker = new Worker(process._eval, { eval: true, workerData: { cells, RUN } });
  const look = () => {
    execFile('/bin/ps', ['-axo', 'pid=,ppid=,command='], { maxBuffer: 1 << 25 }, (error, text) => {
      if (!error) {
        const rows = text.split('\\n').map((l) => /^\\s*(\\d+)\\s+(\\d+)\\s+(.*)$/.exec(l)).filter(Boolean);
        const under = new Set([parent]);
        for (let grew = true; grew; ) {
          grew = false;
          for (const [, pid, ppid] of rows)
            if (under.has(+ppid) && !under.has(+pid) && +pid !== process.pid) { under.add(+pid); grew = true; }
        }
        const ours = rows
          .filter((r) => under.has(+r[1]) && +r[1] !== parent && /Electron|Drashti/.test(r[3]))
          .filter((r) => !chip || r[3].includes('--type=gpu-process'))
          .map((r) => +r[1]).slice(0, 63);
        ours.forEach((pid, i) => Atomics.store(cells, i + 1, pid));
        Atomics.store(cells, COUNT, ours.length);
      }
      if (!over) setTimeout(look, chip ? 1000 : 100);
    });
  };
  const stop = () => {
    over = true;
    Atomics.store(cells, OVER, 1);
    worker.once('exit', () => process.exit(0));
  };
  let said = '';
  process.stdin.on('data', (data) => {
    said += data;
    const lines = said.split('\\n');
    said = lines.pop();
    for (const line of lines) {
      const [what, times] = line.split(' ');
      chip = what === 'chip';
      Atomics.store(cells, COUNT, 0);
      Atomics.store(cells, REST, Math.round(RUN * (Number(times) - 1)));
    }
  });
  process.stdin.on('end', stop).on('error', stop);
  process.on('SIGTERM', stop);
  look();
} else {
  const { cells, RUN } = workerData;
  const cell = new Int32Array(new SharedArrayBuffer(4));
  const all = (signal, held) => { for (const pid of held) try { process.kill(pid, signal); } catch {} };
  while (Atomics.load(cells, 65) === 0) {
    const rest = Atomics.load(cells, 64);
    const held = rest > 0 ? Array.from({ length: Atomics.load(cells, 0) }, (_, i) => Atomics.load(cells, i + 1)) : [];
    if (held.length > 0) {
      all('SIGSTOP', held);
      Atomics.wait(cell, 0, 0, rest);
      all('SIGCONT', held);
    }
    Atomics.wait(cell, 0, 0, RUN);
  }
}
`;

/** What is slowed by stopping it: every process of Drashti, its graphics process alone, or nothing (its end). */
class Beat {
  private going: ChildProcess | null = null;
  say(what: 'all' | 'chip', times: number): void {
    this.going ??= spawn(process.execPath, ['-e', BEAT, String(process.pid)], {
      stdio: ['pipe', 'inherit', 'inherit'],
    });
    this.going.stdin?.write(`${what} ${String(times)}\n`);
  }
  /** Always asked at the end: what is stopped would stay so. */
  async end(): Promise<void> {
    const going = this.going;
    this.going = null;
    if (going?.exitCode !== null) return;
    const gone = new Promise((done) => going.once('exit', done));
    going.stdin?.end();
    await gone;
  }
}

/** The pages' threads slowed, those to come too, and Main's turn taken: `times` - 1 ms of every `times`. */
async function slowProcessor(app: ElectronApplication, times: number): Promise<void> {
  const one = async (page: Page) => {
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate: times });
  };
  // A window that closes at once is none to slow.
  app.on('window', (page) => void one(page).catch(() => undefined));
  await Promise.all(app.windows().map((page) => one(page).catch(() => undefined)));
  await app.evaluate((_e, busy) => {
    const hold = () => {
      const end = performance.now() + busy;
      while (performance.now() < end) {
        /* a slower processor still at it */
      }
      setTimeout(hold, busy + 1);
    };
    // On Main's own turn, never in the middle of its timers.
    if (busy > 0) setImmediate(hold);
  }, times - 1);
}

interface TraceEvent {
  name: string;
  ph: string;
  ts: number;
  dur?: number;
  pid: number;
  tid: number;
  id?: string;
  id2?: { local?: string; global?: string };
  args: {
    name?: string;
    frame_reporter?: { state?: string };
    data?: { startTime?: number };
  };
}
interface Row {
  first: number | null;
  there: number | null;
  last: number | null;
  pics: number;
  gap: number;
  page: number;
  main: number;
  hall: number | null;
}
/** What a step asks for: so many (or any, or none) of these in the page, with these words. */
interface Wanted {
  sel: string;
  count?: number;
  words?: string;
}
const PRESS = 'a33:press';
const THERE = 'a33:there';
const HALL = 'a33:hall';
/** Sent to the page just before what no hand on the page does (the title bar's own double click). */
const ASKED = 'a33-asked';
const CATEGORIES = ['benchmark', 'cc', 'blink.user_timing', 'toplevel'];

const record = (app: ElectronApplication) =>
  app.evaluate(
    ({ contentTracing }, included_categories) => contentTracing.startRecording({ included_categories }),
    CATEGORIES,
  );
async function recorded(app: ElectronApplication, dir: string): Promise<TraceEvent[]> {
  const file = join(dir, 'trace.json');
  await app.evaluate(({ contentTracing }, to) => contentTracing.stopRecording(to), file);
  const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents: TraceEvent[] };
  rmSync(file);
  return traceEvents;
}

/** The page notes the first press after this, and when each thing it asked for is there. */
const arm = (win: Page, wanted: Wanted[]) =>
  win.evaluate(
    ({ wanted, PRESS, THERE, ASKED }) => {
      performance.clearMarks(PRESS);
      wanted.forEach((_, i) => {
        performance.clearMarks(`${THERE}${String(i)}`);
      });
      let pressed = false;
      const open = new Set(wanted.keys());
      const kinds = ['pointerdown', 'keydown', 'wheel', ASKED];
      const look = () => {
        if (!pressed) return;
        for (const i of open) {
          const { sel, words = '', count } = wanted[i] ?? { sel: 'nothing' };
          const there = [...document.querySelectorAll(sel)].filter((el) =>
            el.textContent.includes(words),
          ).length;
          if (count === undefined ? there === 0 : there !== count) continue;
          performance.mark(`${THERE}${String(i)}`);
          open.delete(i);
        }
        if (open.size === 0) seen.disconnect();
      };
      const seen = new MutationObserver(look);
      const press = (event: Event) => {
        for (const kind of kinds) removeEventListener(kind, press, { capture: true });
        pressed = true;
        const on = event.target instanceof Element ? event.target.closest('button, [data-testid]') : null;
        performance.mark(PRESS, { detail: on?.getAttribute('data-testid') ?? on?.textContent ?? 'nothing' });
        // After its own handlers.
        setTimeout(look, 0);
      };
      for (const kind of kinds) addEventListener(kind, press, { capture: true, passive: true });
      if (open.size > 0)
        seen.observe(document.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          characterData: true,
        });
    },
    { wanted, PRESS, THERE, ASKED },
  );

const most = (of: number[]) => of.reduce((a, b) => Math.max(a, b), 0);

/** The step's figures from its trace, `from` and `there` by the trace's own clock (ms). */
function reckon(
  events: TraceEvent[],
  from: number,
  there: number | null,
  { page, main, hall }: { page: number; main: number; hall: number },
): Row {
  const thread = (pid: number, name: string) =>
    events.find((e) => e.name === 'thread_name' && e.pid === pid && e.args.name === name)?.tid;
  const work = (pid: number, name: string) => {
    const tid = thread(pid, name);
    return events
      .filter((e) => e.ph === 'X' && e.pid === pid && e.tid === tid && e.name.endsWith('RunTask'))
      .map((e) => ({ at: e.ts / 1000, ms: (e.dur ?? 0) / 1000 }))
      .filter((e) => e.at + e.ms > from);
  };
  const [pageWork, mainWork] = [work(page, 'CrRendererMain'), work(main, 'CrBrowserMain')];
  // Each frame a page's window sent on, by its own end: the moment it was on the screen.
  const picturesOf = (pid: number) => {
    const frames = new Map<string, TraceEvent>();
    const shown: number[] = [];
    for (const e of events) {
      if (e.name !== 'PipelineReporter' || e.pid !== pid) continue;
      const id = e.id2?.local ?? e.id2?.global ?? e.id ?? '';
      if (e.ph === 'b' || e.ph === 'S') frames.set(id, e);
      else if (e.ph === 'e' || e.ph === 'F') {
        const state = e.args.frame_reporter?.state ?? frames.get(id)?.args.frame_reporter?.state ?? '';
        if (state.startsWith('STATE_PRESENTED')) shown.push(e.ts / 1000);
      }
    }
    // Two reporters may tell of one picture (the page's part and the compositor's).
    return shown
      .filter((at) => at > from)
      .sort((a, b) => a - b)
      .filter((at, i, all) => i === 0 || at - (all[i - 1] ?? 0) > 1);
  };
  const pictures = picturesOf(page);
  const busy = (a: number, b: number) =>
    [...pageWork, ...mainWork].reduce(
      (sum, w) => sum + Math.max(0, Math.min(b, w.at + w.ms) - Math.max(a, w.at)),
      0,
    );
  // A pause with nothing being worked on is a rest, no wait.
  const gaps = pictures
    .slice(1)
    .map((at, i) => [pictures[i] ?? at, at] as const)
    .filter(([a, b]) => b - a < 250 || busy(a, b) > (b - a) / 5)
    .map(([a, b]) => b - a);
  // A video there shows pictures all the time: the first one after its page was changed.
  const changed = events.find((e) => e.name === HALL && e.pid === hall && e.ts / 1000 > from);
  const hallAt = changed && changed.ts / 1000;
  const since = (at: number | null | undefined) =>
    at === null || at === undefined ? null : Math.round(at - from);
  return {
    first: since(pictures[0]),
    there: since(there),
    last: since(pictures.at(-1)),
    pics: pictures.length,
    gap: Math.round(most(gaps)),
    page: Math.round(most(pageWork.map((w) => w.ms))),
    main: Math.round(most(mainWork.map((w) => w.ms))),
    hall: since(hallAt === undefined ? null : picturesOf(hall).find((at) => at > hallAt)),
  };
}

const FILMS = 5;
const STILLS = 3;
/** An empty box at a video's end, so that it is as long to read as a film and takes no room on the disk. */
const PADDED = 768 * 1024 ** 2;
function pad(file: string): void {
  const at = statSync(file).size;
  const header = Buffer.alloc(16);
  header.writeUInt32BE(1, 0);
  header.write('free', 4, 'latin1');
  header.writeBigUInt64BE(BigInt(PADDED), 8);
  const fd = openSync(file, 'r+');
  writeSync(fd, header, 0, header.length, at);
  ftruncateSync(fd, at + PADDED);
  closeSync(fd);
}

const ENV = {
  ...OWN_APPEARANCE,
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_TEST_MOTION_AT_START: 'lively',
  DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  // As on that iMac: an Intel Mac with a chip of its own.
  DRASHTI_TEST_BRISK: '1',
  DRASHTI_TEST_NO_TEST_SLIDES: '1',
};
const SHARP = ['--force-device-scale-factor=2'];

/** The evening before: a hall screen, a library and a playlist, on a Drashti as quick as this computer is. */
async function made(dir: string): Promise<string> {
  const { app, userData } = await launchApp(ENV, undefined, {}, SHARP);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 0);
    const files: string[] = [];
    for (let n = 1; n <= 40; n++) {
      const file = join(dir, `Placeholder picture ${String(n).padStart(2, '0')}.png`);
      await makeTestImage(win, file, { color: `#${(n * 397_331).toString(16).padStart(6, '0').slice(-6)}` });
      files.push(file);
    }
    for (let n = 1; n <= 6; n++)
      files.push(makeClip(join(dir, `Placeholder clip ${String(n)}.mp4`), 'h264', 4 + n));
    files.push(makeClip(join(dir, 'Placeholder zone film.mp4'), 'owner', 20));
    const wall = join(dir, 'Placeholder wallpaper.png');
    files.unshift(await makeTestImage(win, wall, { width: 1920, height: 1080, color: '#3a6ea5' }));
    const ids = await importAndGetIds(win, files);
    expect(ids).not.toContain('');
    await win.evaluate(
      async ({ film, wall }) => {
        const d = (globalThis as PageGlobals).drashti;
        const walls = await d.wallpapers.add([wall], null);
        if (!walls.ok) throw new Error(walls.message);
        const chosen = await d.wallpapers.choose(walls.ids[0] ?? null);
        if (!chosen.ok) throw new Error(chosen.message);
        const decks: string[] = [];
        for (let i = 1; i <= 4; i++) {
          const deck = await d.library.newFromWords(
            `Placeholder deck ${String(i)}`,
            Array.from({ length: 16 }, (_, k) => `Placeholder ${String(i)} ${String(k + 1)}`).join('\n\n'),
          );
          if (!deck.ok) throw new Error(deck.message);
          decks.push(deck.id);
        }
        const list = await d.playlists.create('Placeholder evening', null, false);
        if (!list.ok) throw new Error(list.message);
        const added = await d.playlists.addItems(list.ids[0] ?? '', null, [
          { kind: 'media', mediaId: film },
          ...decks.map((presentationId) => ({ kind: 'presentation' as const, presentationId })),
        ]);
        if (!added.ok) throw new Error(added.message);
      },
      { film: ids.at(-1) ?? '', wall: ids[0] ?? '' },
    );
    await win.getByTestId('drashti-home').click();
    await expect(win.getByTestId('today')).toBeVisible();
    await letTimePass(win, 2000, 'what was made is kept');
  } finally {
    await app.close();
  }
  return userData;
}

type Table = Map<string, Row>;

/** A picture that is not all black, asked of Main: of a part of a window's page, or of the whole of it. */
const lit = (app: ElectronApplication, page: string, part: Electron.Rectangle | null) =>
  app.evaluate(
    async ({ BrowserWindow }, { page, part }) => {
      const window = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes(page));
      if (!window) return false;
      const picture = await (part ? window.capturePage(part) : window.capturePage());
      if (picture.isEmpty()) return false;
      const dots = picture.resize({ width: 32 }).toBitmap();
      let bright = 0;
      for (let i = 0; i < dots.length; i += 4)
        if (Math.max(dots[i] ?? 0, dots[i + 1] ?? 0, dots[i + 2] ?? 0) > 24) bright += 1;
      return bright > dots.length / 4 / 3;
    },
    { page, part },
  );

const NOTHING: Row = { first: null, there: null, last: null, pics: 0, gap: 0, page: 0, main: 0, hall: null };

/** The whole walk on one build: each step's row by its name. */
async function walk(build: string, table: Table): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-imacwalk-'));
  const beat = new Beat();
  const keep = (what: string, row: Row) => {
    table.set(what, row);
    if (OUT) appendFileSync(join(OUT, 'imacwalk.jsonl'), `${JSON.stringify({ build, what, ...row })}\n`);
  };
  let app: ElectronApplication | null = null;
  try {
    const userData = await made(dir);
    beat.say('all', CPU);
    ({ app } = await launchApp(ENV, userData, {}, SHARP));
    const drashti = app;
    await record(drashti);
    const began = await drashti.evaluate(() => process.getCreationTime() ?? Date.now());
    const since = () => Math.round(Date.now() - began);
    const win = await operatorPage(drashti);
    const painted = await win.waitForFunction(
      () => performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
      null,
      { polling: 100, timeout: 60_000 },
    );
    const first = (await painted.jsonValue()) ?? 0;
    const window = (await win.evaluate(() => performance.timeOrigin)) + first - began;
    keep('Start: the window has a picture', { ...NOTHING, there: Math.round(window) });
    await win
      // The middle: Home, or what was chosen or open the evening before.
      .locator('[data-testid="today"], [data-testid="open-playlist"], [data-testid="slide-list"]')
      .first()
      .waitFor({ state: 'visible', timeout: 60_000 });
    keep('Start: the middle', { ...NOTHING, there: since() });
    const at = await win.getByTestId('live-preview').first().boundingBox();
    if (!at) throw new Error('no LIVE');
    const live = { x: at.x, y: at.y, width: at.width, height: at.height };
    const places = {
      'Start: LIVE': ['index.html', live],
      'Start: the hall': ['output.html', null],
    } as const;
    await Promise.all(
      Object.entries(places).map(async ([what, [page, of]]) => {
        await expect
          .poll(() => lit(drashti, page, of), { timeout: 40_000, intervals: [150], message: what })
          .toBe(true);
        keep(what, { ...NOTHING, there: since() });
      }),
    );
    await operatorReady(win);
    const pids = await drashti.evaluate(({ BrowserWindow }) => {
      const of = (page: string) =>
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().includes(page))
          ?.webContents.getOSProcessId() ?? 0;
      return { page: of('index.html'), main: process.pid, hall: of('output.html') };
    });
    const start = await recorded(drashti, dir);
    const earliest = start.reduce((at, { ts }) => (ts > 0 ? Math.min(at, ts) : at), Infinity) / 1000;
    keep('Start: all of it, from its first trace', reckon(start, earliest, null, pids));

    // From here the processor is slowed by the protocol, the graphics process alone by the system.
    beat.say('chip', CHIP);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await slowProcessor(drashti, CPU);
    await letTimePass(win, 6000, 'the start is over');
    // A window larger than this Mac's display stays so: at the system's word of a change there it would be fitted to it.
    await drashti.evaluate(({ screen }) => {
      screen.removeAllListeners('display-metrics-changed');
    });
    const sized = (width: number, height: number) =>
      drashti.evaluate(
        ({ BrowserWindow }, [width, height]) => {
          for (const w of BrowserWindow.getAllWindows()) {
            if (w.webContents.getURL().includes('index.html')) w.setContentSize(width, height);
            // A hall's screen of 1920 x 1080, at two pixels to a point.
            if (w.webContents.getURL().includes('output.html')) w.setContentSize(960, 540);
          }
        },
        [width, height] as const,
      );

    const step = async (
      what: string,
      go: Locator | (() => Promise<unknown>),
      wanted: Wanted[] = [],
      { ms = 800, most: longest = 20_000, hall = false } = {},
    ): Promise<Row> => {
      let press = go;
      if (typeof press !== 'function') {
        await over(press);
        press = async () => {
          await win.mouse.down();
          await win.mouse.up();
        };
      }
      await letTimePass(win, 350, 'the hand is on it');
      await record(drashti);
      await arm(win, wanted);
      if (hall) await armHall();
      await press();
      await expect
        .poll(() => marked(wanted.length), { timeout: longest, intervals: [100], message: what })
        .not.toContain(null);
      await letTimePass(win, ms, 'what the press began');
      const [pressed = null, ...theres] = await marked(wanted.length);
      const events = await recorded(drashti, dir);
      const mark = events.findLast((e) => e.pid === pids.page && e.name === PRESS);
      if (!mark || pressed === null) throw new Error(`${what}: no press was seen`);
      const from = mark.ts / 1000;
      const last = theres.at(-1) ?? null;
      const row = reckon(events, from, last === null ? null : from + last - pressed, pids);
      const early = theres.length > 1 ? (theres[0] ?? null) : null;
      if (early !== null) keep(`${what}: a row for each`, { ...NOTHING, there: Math.round(early - pressed) });
      keep(what, row);
      return row;
    };
    /** The hall's page notes the first change of it. */
    const armHall = async () =>
      (await outputPage(drashti)).evaluate((HALL) => {
        performance.clearMarks(HALL);
        new MutationObserver((_changes, own) => {
          performance.mark(HALL);
          own.disconnect();
        }).observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
      }, HALL);
    /** When the press was, and each thing it asked for, by the page's clock. */
    const marked = (wants: number) =>
      win.evaluate(
        (names) => names.map((name) => performance.getEntriesByName(name)[0]?.startTime ?? null),
        [PRESS, ...Array.from({ length: wants }, (_, i) => `${THERE}${String(i)}`)],
      );
    /** The hand goes to a thing once it stands still: a dialog still gliding in is somewhere else by the press. */
    const over = async (at: Locator) => {
      let box = await at.boundingBox();
      await expect
        .poll(
          async () => {
            const before = JSON.stringify(box);
            box = await at.boundingBox();
            return box !== null && JSON.stringify(box) === before;
          },
          { intervals: [150], message: `${String(at)} stands still` },
        )
        .toBe(true);
      if (!box) throw new Error(`nothing to press: ${String(at)}`);
      await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    const id = (name: string) => win.getByTestId(name).first();
    const away = () => win.mouse.move(1000, 700);

    /** A part of the walk: one that cannot be walked is said and red, and the walk goes on. */
    const part = async (what: string, go: () => Promise<void>) => {
      if (PARTS && !PARTS.includes(what.replaceAll(' ', '-'))) return;
      try {
        await go();
      } catch (error) {
        const on = await win.evaluate((name) => {
          const [press] = performance.getEntriesByName(name);
          return press instanceof PerformanceMark ? String(press.detail) : 'nothing yet';
        }, PRESS);
        const why = `${String(error).split('\n').slice(0, 6).join(' ')} The last press was on: ${on}`;
        expect.soft(why, `${build}, ${what}`).toBe('walked');
        if (OUT) await win.screenshot({ path: join(OUT, `${build}-${what.replace(/\W+/gu, '-')}.png`) });
        for (let n = 0; n < 3; n++) await win.keyboard.press('Escape');
        await closeLibrary(win).catch(() => undefined);
      }
    };

    // The window's own zoom, from a small one to this Mac's display and back.
    await part('filling the screen', async () => {
      await sized(1024, 640);
      await letTimePass(win, 1200, 'the small window at rest');
      for (const [what, how] of [
        ['Fill the screen', 'maximize'],
        ['and back', 'unmaximize'],
      ] as const)
        await step(what, async () => {
          await win.evaluate((asked) => dispatchEvent(new Event(asked)), ASKED);
          await drashti.evaluate(({ BrowserWindow }, how) => {
            BrowserWindow.getAllWindows()
              .find((w) => w.webContents.getURL().includes('index.html'))
              ?.[how]();
          }, how);
        });
    });

    await sized(2048, 1152);
    await expect.poll(() => win.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([2048, 2]);
    await letTimePass(win, 2000, 'the large window at rest');
    // A Mac keeps a window as high as its display is, whatever was asked.
    console.log(`${build}: the window is ${await win.evaluate(() => [innerWidth, innerHeight].join(' x '))}`);

    await part('Pro and Simple', async () => {
      const mode = win.locator('.console-mode-group').getByRole('button').first();
      await over(mode);
      for (const [what, count] of [
        ['Pro to Simple', 1],
        ['Simple to Pro', 0],
      ] as const) {
        await step(what, () => mode.dblclick(), [{ sel: '[data-testid="simple-mode"]', count }], {
          ms: 1500,
        });
        await letTimePass(win, 500, 'the other mode at rest');
      }
    });

    await part('panels', async () => {
      await step('Phones panel opens', id('open-network'), [{ sel: '[data-testid="network-panel"]' }]);
      await step('Phones panel closes', () => win.keyboard.press('Escape'), [
        { sel: '[data-testid="network-panel"]', count: 0 },
      ]);
      const pressed = await step('Picture in Picture opens', id('open-pip'));
      const pip = await windowShowing(drashti, isPipWindow, 'Picture in Picture');
      const drawn = await pip.waitForFunction(() => {
        const first = performance.getEntriesByName('first-contentful-paint')[0];
        return first && performance.timeOrigin + first.startTime;
      });
      const hand = await win.evaluate(
        (name) => performance.timeOrigin + (performance.getEntriesByName(name)[0]?.startTime ?? 0),
        PRESS,
      );
      keep('Picture in Picture opens', {
        ...pressed,
        there: Math.round(Number(await drawn.jsonValue()) - hand),
      });
      await closePipWindow(drashti);
    });

    await part('tools', async () => {
      const tools = await win
        .locator('[data-testid^="tool-rail-"]:not([data-testid="tool-rail-scroll"])')
        .evaluateAll((all) =>
          all
            .filter((el) => el.localName === 'button' && el.getBoundingClientRect().width > 0)
            .map((el) => el.getAttribute('data-testid') ?? ''),
        );
      expect(tools.length, 'tools on the right').toBeGreaterThan(3);
      for (const tool of tools)
        await step(`Tool ${tool.replace('tool-rail-', '')}`, id(tool), [], { ms: 500 });
      await away();
    });

    const NEW = win.getByRole('button', { name: 'New playlist or folder' });
    await part('a menu', async () => {
      await step('A menu opens', NEW, [{ sel: '[role="menu"]' }], { ms: 600 });
      await step('A menu closes', () => win.keyboard.press('Escape'), [{ sel: '[role="menu"]', count: 0 }], {
        ms: 600,
      });
    });

    const rows = win.getByTestId('open-playlist').getByTestId('playlist-item');
    const evening = async () => {
      await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder evening' }).click();
      await expect(rows).toHaveCount(5);
    };
    await part('a presentation’s menu', async () => {
      await evening();
      const deck = rows.filter({ hasText: 'Placeholder deck 1' });
      await over(deck);
      await step('A presentation’s menu', () => deck.click({ button: 'right' }), [{ sel: '[role="menu"]' }], {
        ms: 600,
      });
      await win.keyboard.press('Escape');
    });

    await part('a smart playlist', async () => {
      // A folder of eight, five of them as long to read as films, chosen in the system's dialog.
      const folder = join(dir, 'Placeholder folder');
      mkdirSync(folder);
      const old = new Date(Date.now() - 3_600_000);
      for (let n = 1; n <= FILMS + STILLS; n++) {
        let file = join(folder, `Placeholder part ${String(n)}.${n <= FILMS ? 'mp4' : 'png'}`);
        if (n <= FILMS) pad(makeClip(file, 'h264', 2 + n));
        else
          file = await makeTestImage(win, file, {
            color: `#40${String(n)}0${String(n)}0`,
            width: 640,
            height: 360,
          });
        utimesSync(file, old, old);
      }
      await drashti.evaluate(({ dialog }, folder) => {
        dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] });
      }, folder);
      await NEW.click();
      const all = FILMS + STILLS;
      const open = '[data-testid="open-playlist"]';
      await step(
        'A smart playlist of 8 files',
        win.getByRole('menuitem', { name: 'Smart Playlist from a Folder…' }),
        [
          { sel: `${open} [data-testid="playlist-item"], ${open} [data-testid="coming-row"]`, count: all },
          { sel: `${open} [data-testid="playlist-item"]`, count: all },
        ],
        { most: 60_000 },
      );
      const smart = win.getByTestId('playlist-node').filter({ hasText: 'Placeholder folder' });
      await smart.click({ button: 'right' });
      await win.getByRole('menuitem', { name: 'Delete…' }).click();
      await step(
        'The smart playlist deleted',
        win.getByTestId('remove-confirm').getByRole('button', { name: 'Delete', exact: true }),
        [{ sel: '[data-testid="playlist-node"]', words: 'Placeholder folder', count: 0 }],
      );
    });

    await part('the Library', async () => {
      await step('The Library opens', id('library-button'), [{ sel: '[data-testid="library-sheet"]' }]);
      await step('Its Media list', id('library-tab-media'), [{ sel: '[data-testid="media-item"]' }]);
      await over(id('media-list'));
      await step(
        'The Media list scrolled',
        async () => {
          for (let turn = 0; turn < 24; turn++) {
            await win.mouse.wheel(0, turn < 12 ? 90 : -90);
            await letTimePass(win, 30, 'a hand on the wheel');
          }
        },
        [],
        { ms: 700 },
      );
      const items = win.getByTestId('media-item');
      const count = Number(await id('media-list').getAttribute('data-count'));
      const kept = (n: number): Wanted[] => [
        { sel: `[data-testid="media-list"][data-count="${String(n)}"]` },
      ];
      // Ten that no playlist has: used ones are asked about first.
      const newest = await items.first().innerText();
      const from = newest.includes('zone film') ? 1 : 0;
      await items.nth(from).click();
      await over(items.nth(from + 9));
      await step('Ten files chosen', () => items.nth(from + 9).click({ modifiers: ['Shift'] }), [], {
        ms: 700,
      });
      await step('Ten files deleted', () => win.keyboard.press('Delete'), kept(count - 10), { ms: 1200 });
      await step(
        'Undo of ten',
        win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).last(),
        kept(count),
      );
      await closeLibrary(win);
    });

    await part('the colours', async () => {
      // Another colour than the first chosen, or the press would only close the switch.
      for (const [stop, look] of [
        ['Sunrise', 's75'],
        ['Day', 's82'],
        ['Dusk', 's92'],
        ['Night', 's83'],
      ] as const) {
        await expect(async () => {
          if ((await win.getByTestId('day-switch').count()) === 0) await id('day-key').click();
          await over(id('day-switch').getByRole('radio', { name: stop, exact: true }));
          await letTimePass(win, 900, 'the switch is open, the hand on it');
          await expect(win.getByTestId('day-switch')).toBeVisible({ timeout: 100 });
        }).toPass({ timeout: 20_000 });
        await step(
          `Colour ${stop}`,
          id('day-switch').getByRole('radio', { name: stop, exact: true }),
          [{ sel: `html[data-appearance="${look}"]` }],
          { ms: 1200 },
        );
        await away();
        await expect(win.getByTestId('day-switch')).toHaveCount(0);
      }
    });

    await part('a video and Next', async () => {
      await evening();
      await step(
        'A video up in the hall',
        rows.filter({ hasText: 'Placeholder zone film' }),
        [{ sel: '[data-testid="live-status"]', words: 'Placeholder zone film' }],
        { ms: 2000, hall: true },
      );
      const nexts: Row[] = [];
      for (let n = 1; n <= 10; n++)
        nexts.push(
          await step(
            `Next ${String(n)}`,
            () => win.keyboard.press('Space'),
            [{ sel: '[data-testid="live-status"]', words: `slide ${String(n)} of` }],
            { ms: 400, hall: true },
          ),
        );
      for (let n = 1; n <= 10; n++) table.delete(`Next ${String(n)}`);
      const worst = (of: (row: Row) => number | null) => most(nexts.map((row) => of(row) ?? 0));
      keep('Next, ten times: the slowest', {
        first: worst((r) => r.first),
        there: worst((r) => r.there),
        last: worst((r) => r.last),
        pics: worst((r) => r.pics),
        gap: worst((r) => r.gap),
        page: worst((r) => r.page),
        main: worst((r) => r.main),
        hall: worst((r) => r.hall),
      });
      expect(nexts.filter((r) => r.hall === null).length, 'presses the hall did not answer').toBe(0);
    });
    expect.soft(await win.evaluate(() => innerWidth), `${build}: the window as large at the end`).toBe(2048);
  } finally {
    await beat.end();
    await app?.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Each step a line, the builds side by side. */
function printed(tables: ReadonlyMap<string, Table>): string {
  const FIGURES = ['first', 'there', 'last', 'pics', 'gap', 'page', 'main', 'hall'] as const;
  const names = [...new Set([...tables.values()].flatMap((t) => [...t.keys()]))];
  const line = (what: string, cells: string[]) =>
    `${what.padEnd(40)}${cells.map((c) => c.padStart(8 + 8 * tables.size)).join('')}`;
  return [
    `Each figure: ${[...tables.keys()].join(' > ')}`,
    line('', [...FIGURES]),
    ...names.map((what) =>
      line(
        what,
        FIGURES.map((figure) => {
          const cells = [...tables.values()].map((t) => t.get(what)?.[figure] ?? '-');
          return cells.every((cell) => cell === '-') ? '' : cells.map(String).join(' > ');
        }),
      ),
    ),
  ].join('\n');
}

// Playwright's own notes of each act would be measured with it.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test('one evening on an older iMac, step by step', async () => {
  test.skip(process.platform === 'win32', 'the system stops and lets go processes on a Mac or Linux alone');
  test.setTimeout(BUILDS.length * 300_000);
  const tables = new Map<string, Table>();
  const own = process.env['DRASHTI_E2E_APP_DIR'];
  try {
    for (const [n, build] of BUILDS.entries()) {
      if (build !== 'this') process.env['DRASHTI_E2E_APP_DIR'] = resolve('..', build);
      const from = Date.now();
      const table: Table = new Map();
      const again = BUILDS.slice(0, n).filter((b) => b === build).length;
      tables.set(again === 0 ? build : `${build} (${String(again + 1)})`, table);
      await walk(build, table);
      console.log(`${build}: walked in ${String(Math.round((Date.now() - from) / 1000))} s`);
      if (own === undefined) delete process.env['DRASHTI_E2E_APP_DIR'];
      else process.env['DRASHTI_E2E_APP_DIR'] = own;
    }
  } finally {
    console.log(printed(tables));
  }
});
