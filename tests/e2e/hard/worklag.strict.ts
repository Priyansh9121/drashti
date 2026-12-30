import {
  expect,
  test,
  type CDPSession,
  type ElectronApplication,
  type Locator,
  type Page,
} from '@playwright/test';
import {
  appendFileSync,
  constants,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../src/shared/lower-thirds/lower-thirds';
import {
  chooseMenuItem,
  importAndGetIds,
  isSlideEditor,
  launchApp,
  letTimePass,
  type OutputGlobals,
  type PageGlobals,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { oldComputer } from '../helpers/old-computer';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * alpha.31, the owner: Drashti lags on an older Intel Mac "on opening, and at a few other instances". This looks for
 * the others: each everyday action on the real app, with a library as big as a mandir's (300 presentations, 500 media
 * files, a playlist of 200 rows, a deck of 300 slides; placeholder content only), and for each:
 *   answer   the press to the next frame painted after it (ms, the worst of its presses)
 *   shown    the press to the frame that shows what it asked for, where there is something to wait for
 *   task     the operator window's longest task; tasks200: how many took over 200 ms; tasks50: the ms of all over 50 ms
 *   dropped  the frames missed while it went on
 *   gap      the longest time between two frames (neither counts under `taskpolicy -b`: there macOS itself asks for a
 *            frame only every ~173 ms, whatever the app does; the tasks' lengths and the work do)
 *   main     how long Main's event loop was held at most
 *   sent     for a show action: the press to the change leaving Main for the hall; hall: to its painted frame
 *   blank    the most a scrolled list left undrawn of what is in view (CSS px)
 *   fps      the pictures a second drawn in the second after the press: the window's / the hall's; hallTask, hallGap
 *            the hall page's longest task and wait between two of them
 *   work     with hall: how often the window laid itself out meanwhile, and the ms its layouts and its thread took
 *   kept     how often the window's own storage was written, and the time it took (ms)
 * It judges only with A31_LAG_JUDGE=1. Opt-in, through the heavy lane, with tests/settings/strict.playwright.config.ts:
 *   A31_LAG_BUILDS="base=/dir,mine=."  the builds, taking turns within each round, so other load falls on each alike
 *   A31_LAG_ROUNDS=2                   the rounds
 *   A31_LAG_PARTS=library,deck         the parts, each on a start of its own, so a run can be short (all of them)
 *   A31_LAG_ONLY=next|tool             the actions measured in them, by their names (all of them)
 *   A31_LAG_DATA=/dir                  the prepared library, made there once and copied for each start
 *   A31_LAG_PRESENTATIONS=3000         how many presentations it is made with (300)
 *   A31_PC=cdp4,nochip,auto            on an old computer (old-computer.ts), slowed once the opening is over
 *   A31_LAG_OUT=/file.jsonl            a line for each action
 *   A31_LAG_PROFILE=/dir               CPU profiles of the window and of Main for each action, there
 *   A31_LAG_TRACE=/dir                 Chromium's own trace of each action (styles, layout, paint), there
 *   A31_LAG_TRACE_CATS=cc,gpu          its categories (why styles were redone: costly, and slow)
 * The whole app held to the slow cores, the nearest here to an old Intel Mac: /usr/sbin/taskpolicy -b before the
 * playwright command. There timers wait for one another, so read `main` against the action called "nothing".
 */

const builds = (process.env['A31_LAG_BUILDS'] ?? 'this=.').split(',').map((pair) => {
  const [name = '', dir = '.'] = pair.split('=');
  return { name, dir };
});
const rounds = Number(process.env['A31_LAG_ROUNDS'] ?? '1');
const parts = process.env['A31_LAG_PARTS']?.split(',') ?? null;
const only = new RegExp(process.env['A31_LAG_ONLY'] ?? '.', 'u');
const out = process.env['A31_LAG_OUT'] ?? join(process.cwd(), 'test-results', 'a31-worklag.jsonl');
const profiles = process.env['A31_LAG_PROFILE'];
const traces = process.env['A31_LAG_TRACE'];
const categories = (
  process.env['A31_LAG_TRACE_CATS'] ??
  'devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.invalidationTracking,disabled-by-default-blink.debug,blink.user_timing'
).split(',');
const judging = process.env['A31_LAG_JUDGE'] === '1';
const kept = process.env['A31_LAG_DATA'] ?? join(tmpdir(), 'drashti-a31-worklag-library');

const SCREENS = {
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_EXTRA_DISPLAYS: '1',
  DRASHTI_TEST_NO_TEST_SLIDES: '1',
};
const PRESENTATIONS = Number(process.env['A31_LAG_PRESENTATIONS'] ?? '300');
const MEDIA = 500;
const ROWS = 200;
const DECK_SLIDES = 300;
const DECK = 'Placeholder long deck';
const LONG = 'Placeholder long playlist';
const SHORT = 'Placeholder short playlist';

const pc = oldComputer();

const n3 = (n: number) => String(n).padStart(3, '0');

// ---- the library ----------------------------------------------------------------------------------------------

/** Pictures as a camera or a phone makes them, each its own, drawn in the page and written here. */
async function pictures(
  win: Page,
  dir: string,
  name: string,
  count: number,
  size: [number, number],
): Promise<string[]> {
  const files: string[] = [];
  for (let from = 0; from < count; from += 10) {
    const made = await win.evaluate(
      async ({ from, to, name, width, height }) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no 2d context');
        const all: string[] = [];
        for (let i = from; i < to; i++) {
          const ground = ctx.createLinearGradient(0, 0, width, height);
          ground.addColorStop(0, `hsl(${String((i * 37) % 360)} 60% 30%)`);
          ground.addColorStop(1, `hsl(${String((i * 53 + 90) % 360)} 60% 60%)`);
          ctx.fillStyle = ground;
          ctx.fillRect(0, 0, width, height);
          for (let k = 0; k < 400; k++) {
            ctx.fillStyle = `hsl(${String((i * 7 + k * 11) % 360)} 50% 50% / 0.35)`;
            ctx.fillRect((k * 97 * (i + 3)) % width, (k * 61 * (i + 5)) % height, width / 12, height / 14);
          }
          ctx.fillStyle = '#fff';
          ctx.font = `${String(Math.round(height / 9))}px sans-serif`;
          ctx.fillText(`${name} ${String(i + 1)}`, width / 12, height / 2);
          const blob = await new Promise<Blob | null>((done) => {
            canvas.toBlob(done, 'image/jpeg', 0.85);
          });
          const bytes = new Uint8Array(await (blob ?? new Blob()).arrayBuffer());
          let text = '';
          for (let at = 0; at < bytes.length; at += 32_768)
            text += String.fromCharCode(...bytes.subarray(at, at + 32_768));
          all.push(btoa(text));
        }
        return all;
      },
      { from, to: Math.min(count, from + 10), name, width: size[0], height: size[1] },
    );
    made.forEach((base64, k) => {
      const file = join(dir, `${name} ${n3(from + k + 1)}.jpg`);
      writeFileSync(file, Buffer.from(base64, 'base64'));
      files.push(file);
    });
  }
  return files;
}

/** Two seconds of a quiet tone, each its own. */
function sound(file: string, hz: number): string {
  const rate = 8000;
  const samples = rate * 2;
  const data = Buffer.alloc(44 + samples * 2);
  data.write('RIFF', 0, 'ascii');
  data.writeUInt32LE(36 + samples * 2, 4);
  data.write('WAVEfmt ', 8, 'ascii');
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36, 'ascii');
  data.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    data.writeInt16LE(Math.round(2000 * Math.sin((2 * Math.PI * hz * i) / rate)), 44 + i * 2);
  writeFileSync(file, data);
  return file;
}

const WORDS = ['Placeholder line', 'નમૂના પંક્તિ', 'नमूना पंक्ति'];
const slideWords = (what: string, i: number) =>
  WORDS.map((w) => `${w} ${what} ${String(i + 1)}`)
    .slice(0, 2 + (i % 2))
    .join('\n');

/** The library made once, by whichever build is asked first, and kept in `kept` for the next runs. */
async function prepare(): Promise<void> {
  if (existsSync(join(kept, 'ready'))) return;
  rmSync(kept, { recursive: true, force: true });
  process.env['DRASHTI_E2E_APP_DIR'] = builds[0]?.dir ?? '.';
  const { app, userData } = await launchApp(SCREENS);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 1);
    await outputReady(await outputPage(app));
    const dir = mkdtempSync(join(tmpdir(), 'drashti-a31-lag-'));
    const texts = Array.from({ length: PRESENTATIONS }, (_, i) => {
      const file = join(dir, `Placeholder kirtan ${n3(i + 1)}.txt`);
      const slides = Array.from({ length: 3 + (i % 8) }, (_, k) => slideWords(`of ${String(i + 1)}`, k));
      writeFileSync(file, `${slides.join('\n\n')}\n`);
      return file;
    });
    const files = [
      ...(await pictures(win, dir, 'Placeholder picture', 420, [1920, 1080])),
      ...(await pictures(win, dir, 'Placeholder photo', 20, [4000, 3000])),
      ...Array.from({ length: 40 }, (_, i) =>
        sound(join(dir, `Placeholder sound ${n3(i + 1)}.wav`), 200 + i * 5),
      ),
    ];
    for (let i = files.length; i < MEDIA; i++)
      files.push(
        await makeTestVideo(win, join(dir, `Placeholder video ${n3(i - 479)}.webm`), {
          seconds: 2,
          hue: (i * 17) % 360,
        }),
      );
    const ids: string[] = [];
    for (let i = 0; i < texts.length; i += 50)
      ids.push(...(await importAndGetIds(win, texts.slice(i, i + 50))));
    for (let i = 0; i < files.length; i += 50) await importAndGetIds(win, files.slice(i, i + 50));
    // For the import while a show runs: the files alone.
    mkdirSync(join(kept, 'files'), { recursive: true });
    await pictures(win, join(kept, 'files'), 'Placeholder new photo', 30, [4000, 3000]);
    await win.evaluate(
      async ({ ids, deck, long, short, rows, words, look }) => {
        const d = (globalThis as PageGlobals).drashti;
        const made = await d.library.newFromWords(deck, words.join('\n\n'));
        if (!made.ok) throw new Error(made.message);
        const media = (await d.library.listMedia()).filter((m) => m.kind !== 'audio');
        const listOf = async (name: string, count: number) => {
          const list = await d.playlists.create(name, null, false);
          if (!list.ok) throw new Error(list.message);
          const added = await d.playlists.addItems(
            list.ids[0] ?? '',
            null,
            Array.from({ length: count }, (_, i) =>
              i % 10 === 0
                ? { kind: 'header' as const, label: `Part ${String(i / 10 + 1)}` }
                : i % 10 < 4
                  ? { kind: 'presentation' as const, presentationId: ids[i % ids.length] ?? '' }
                  : { kind: 'media' as const, mediaId: media[i % media.length]?.id ?? '' },
            ),
          );
          if (!added.ok) throw new Error(added.message);
        };
        await listOf(long, rows);
        await listOf(short, 12);
        for (let i = 0; i < 25; i++)
          await d.playlists.create(`Placeholder sabha ${String(i + 1)}`, null, false);
        for (const line of ['one', 'two', 'three']) {
          const lt = await d.lowerThirds.save(null, {
            lines: [`Placeholder ${line}`, 'Placeholder title', ''],
            look,
            where: 'hall',
            animation: 'fade-quick',
          });
          if (!lt.ok) throw new Error(lt.message);
        }
        const message = await d.messages.create({
          name: 'Placeholder notice',
          template: 'Placeholder notice words',
          fields: {},
        });
        if (!message.ok) throw new Error(message.message);
        const timer = await d.timers.create({
          name: 'Placeholder countdown',
          kind: 'countdown',
          durationMs: 300_000,
          targetTime: null,
          allowsOverrun: false,
        });
        if (!timer.ok) throw new Error(timer.message);
      },
      {
        ids,
        deck: DECK,
        long: LONG,
        short: SHORT,
        rows: ROWS,
        words: Array.from({ length: DECK_SLIDES }, (_, i) => slideWords('of the deck', i)),
        look: DEFAULT_LOWER_THIRD_LOOK,
      },
    );
    // The import's own after-work (stills, waveforms, loudness) finished here, never inside a measured action.
    await letTimePass(win, 60_000, 'the import’s after-work is done');
  } finally {
    await app.close();
  }
  cpSync(userData, join(kept, 'library'), { recursive: true });
  writeFileSync(join(kept, 'ready'), '');
}

// ---- what is measured -------------------------------------------------------------------------------------------

interface Press {
  type: string;
  at: number;
  painted: number;
}
interface LongFrame {
  start: number;
  ms: number;
  render: number;
  style: number;
  scripts: { ms: number; layout: number; what: string }[];
}
interface Seen {
  presses: Press[];
  frames: number[];
  tasks: { start: number; ms: number }[];
  long: LongFrame[];
  shown: number[];
  blank: number;
  kept: { times: number; ms: number };
  origin: number;
}
interface LagGlobals {
  a31Lag?: {
    begin: () => void;
    end: () => Seen;
    expect: (selector: string | null) => void;
    list: string | null;
  };
}

/** The window watched from the inside: its presses, frames, tasks, and what a scrolled list has not drawn. */
async function watch(win: Page): Promise<void> {
  await win.evaluate(() => {
    const g = globalThis as LagGlobals;
    let seen: Seen;
    let on = false;
    // What a press is waited for: the frame after its selector first matches.
    let wanted: { selector: string; since: number } | null = null;
    const fresh = (): Seen => ({
      presses: [],
      frames: [],
      tasks: [],
      long: [],
      shown: [],
      blank: 0,
      kept: { times: 0, ms: 0 },
      origin: performance.timeOrigin,
    });
    seen = fresh();
    /**
     * Called once the frame being made now is painted: by a message sent from its requestAnimationFrame, or by the next
     * frame's, whichever is first (a busy window has many messages waiting before this one).
     */
    const painted = (then: (at: number) => void) => {
      requestAnimationFrame(() => {
        const { port1, port2 } = new MessageChannel();
        let told = false;
        const tell = () => {
          if (told) return;
          told = true;
          then(performance.now());
        };
        port1.onmessage = tell;
        port2.postMessage(null);
        requestAnimationFrame(tell);
      });
    };
    // The window's own storage, written on its own thread.
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own storage below
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      const from = performance.now();
      write.call(this, key, value);
      if (!on) return;
      seen.kept.times += 1;
      seen.kept.ms += performance.now() - from;
    };
    for (const type of ['pointerdown', 'pointermove', 'click', 'keydown', 'input', 'dragstart', 'drop'])
      window.addEventListener(
        type,
        (e) => {
          if (!on || !e.isTrusted) return;
          // A move counts only with the button held: a drag's.
          if (e.type === 'pointermove' && (e as PointerEvent).buttons === 0) return;
          const press: Press = { type, at: e.timeStamp, painted: NaN };
          seen.presses.push(press);
          if (wanted?.since === 0) wanted.since = e.timeStamp;
          painted((at) => {
            press.painted = at;
          });
        },
        true,
      );
    const lag = {
      list: null as string | null,
      begin: () => {
        seen = fresh();
        wanted = null;
        on = true;
        requestAnimationFrame(frame);
      },
      expect: (selector: string | null) => {
        wanted = selector === null ? null : { selector, since: 0 };
      },
      end: () => {
        on = false;
        return seen;
      },
    };
    const frame = (at: number) => {
      if (!on) return;
      seen.frames.push(at);
      if (wanted && wanted.since > 0) {
        const el = document.querySelector(wanted.selector);
        if (el instanceof HTMLElement && el.getClientRects().length > 0) {
          const { since } = wanted;
          wanted = null;
          painted((then) => {
            seen.shown.push(then - since);
          });
        }
      }
      if (lag.list !== null) {
        const list = document.querySelector<HTMLElement>(lag.list);
        // After this frame is painted: the rows drawn against what the list shows now.
        if (list)
          painted(() => {
            const box = list.getBoundingClientRect();
            let top = Infinity;
            let bottom = -Infinity;
            for (const row of list.children) {
              if (row.getAttribute('aria-hidden') === 'true') continue;
              const r = row.getBoundingClientRect();
              if (r.height === 0) continue;
              top = Math.min(top, r.top);
              bottom = Math.max(bottom, r.bottom);
            }
            const above = list.scrollTop > 0 ? Math.max(0, Math.min(box.bottom, top) - box.top) : 0;
            const more = list.scrollTop + list.clientHeight < list.scrollHeight - 24;
            const below = more ? Math.max(0, box.bottom - Math.max(box.top, bottom)) : 0;
            seen.blank = Math.max(seen.blank, above, below);
          });
      }
      requestAnimationFrame(frame);
    };
    new PerformanceObserver((list) => {
      if (on) for (const e of list.getEntries()) seen.tasks.push({ start: e.startTime, ms: e.duration });
    }).observe({ type: 'longtask' });
    interface LoafScript {
      duration: number;
      forcedStyleAndLayoutDuration: number;
      invoker: string;
      sourceFunctionName: string;
      sourceURL: string;
      sourceCharPosition: number;
    }
    interface Loaf extends PerformanceEntry {
      renderStart: number;
      styleAndLayoutStart: number;
      scripts: LoafScript[];
    }
    new PerformanceObserver((list) => {
      if (!on) return;
      for (const e of list.getEntries() as Loaf[])
        seen.long.push({
          start: e.startTime,
          ms: e.duration,
          render: e.renderStart > 0 ? e.startTime + e.duration - e.renderStart : 0,
          style: e.styleAndLayoutStart > 0 ? e.startTime + e.duration - e.styleAndLayoutStart : 0,
          scripts: e.scripts.map((s) => ({
            ms: s.duration,
            layout: s.forcedStyleAndLayoutDuration,
            what: `${s.invoker} ${s.sourceFunctionName} ${s.sourceURL.split('/').pop() ?? ''}:${String(s.sourceCharPosition)}`,
          })),
        });
    }).observe({ type: 'long-animation-frame' });
    g.a31Lag = lag;
  });
}

interface MainGlobals {
  a31Delay?: { enable: () => void; disable: () => void; reset: () => void; max: number };
  a31Profile?: {
    post: (what: string, done: (error: Error | null, result: { profile?: unknown }) => void) => void;
  };
}

/** Main's event loop watched, and its profiler ready when asked for. */
async function watchMain(app: ElectronApplication): Promise<void> {
  await app.evaluate(
    (_e, profiling) =>
      new Promise<void>((resolve, reject) => {
        setImmediate(() => {
          try {
            const g = globalThis as MainGlobals;
            const { monitorEventLoopDelay } = process.getBuiltinModule('node:perf_hooks');
            g.a31Delay = monitorEventLoopDelay({ resolution: 5 });
            if (profiling) {
              const { Session } = process.getBuiltinModule('node:inspector');
              const session = new Session();
              session.connect();
              g.a31Profile = session;
              session.post('Profiler.enable');
              session.post('Profiler.setSamplingInterval', { interval: 200 });
            }
            resolve();
          } catch (error) {
            reject(error instanceof Error ? error : new Error(String(error)));
          }
        });
      }),
    profiles !== undefined,
  );
}

const mainBegin = (app: ElectronApplication) =>
  app.evaluate(
    () =>
      new Promise<void>((resolve) => {
        setImmediate(() => {
          const g = globalThis as MainGlobals;
          g.a31Delay?.reset();
          g.a31Delay?.enable();
          if (g.a31Profile) g.a31Profile.post('Profiler.start', () => resolve());
          else resolve();
        });
      }),
  );

const mainEnd = (app: ElectronApplication) =>
  app.evaluate(
    () =>
      new Promise<{ held: number; profile: string | null }>((resolve) => {
        setImmediate(() => {
          const g = globalThis as MainGlobals;
          g.a31Delay?.disable();
          const held = Math.max(0, (g.a31Delay?.max ?? 0) / 1e6 - 5);
          if (g.a31Profile)
            g.a31Profile.post('Profiler.stop', (_error, r) => {
              resolve({ held, profile: JSON.stringify(r.profile) });
            });
          else resolve({ held, profile: null });
        });
      }),
  );

interface Figures {
  answer: number | null;
  shown: number | null;
  task: number;
  tasks200: number;
  tasks50: number;
  dropped: number;
  gap: number;
  main: number;
  sent: number | null;
  hall: number | null;
  blank: number | null;
}

interface Stage {
  app: ElectronApplication;
  win: Page;
  hall: Page;
  build: string;
  round: number;
  dir: string;
}

/** One session a window, held: Chromium counts for a session only while it is there. */
const meters = new WeakMap<Page, CDPSession>();
/** What the window's page has done since it was first asked, as Chromium counts it: its layouts, and the ms they and all took. */
async function workOf({ app, win }: Stage): Promise<{ layouts: number; layoutMs: number; busyMs: number }> {
  let cdp = meters.get(win);
  if (!cdp) {
    cdp = await app.context().newCDPSession(win);
    await cdp.send('Performance.enable');
    meters.set(win, cdp);
  }
  const { metrics } = await cdp.send('Performance.getMetrics');
  const of = (name: string) => metrics.find((m) => m.name === name)?.value ?? 0;
  return {
    layouts: of('LayoutCount'),
    layoutMs: Math.round(of('LayoutDuration') * 1000),
    busyMs: Math.round(of('TaskDuration') * 1000),
  };
}
type Work = Awaited<ReturnType<typeof workOf>>;
const workBetween = (a: Work, b: Work): Work => ({
  layouts: b.layouts - a.layouts,
  layoutMs: b.layoutMs - a.layoutMs,
  busyMs: b.busyMs - a.busyMs,
});
const workSaid = (w: Work) =>
  `work ${String(w.layouts)} layouts ${String(w.layoutMs)} ms, busy ${String(w.busyMs)} ms`;

const worst = (xs: readonly number[]) => {
  const real = xs.filter((x) => Number.isFinite(x));
  return real.length === 0 ? null : Math.round(Math.max(...real) * 10) / 10;
};

interface Options {
  /** What each press brings: the frame that first shows it is `shown`. Asked for before the first press only. */
  until?: string;
  /** The list whose undrawn part is looked for. */
  list?: string;
  /** The presses change the show: how long each takes to leave Main, and to be drawn in the hall. */
  show?: boolean;
  /** After the presses, for what they started to end. */
  settle?: number;
  /** The hall's page watched too: how many pictures a second it draws after the press, and its longest task. */
  hall?: boolean;
  /** The kinds of press that count as the answer's (a click's own three events by default). */
  presses?: readonly string[];
}

/** One action, measured; its line written, its figures returned. */
async function act(
  s: Stage,
  name: string,
  run: () => Promise<void>,
  options: Options = {},
): Promise<Figures | null> {
  if (!only.test(name)) {
    await run();
    await letTimePass(s.win, options.settle ?? 700, 'the last of the action drawn');
    return null;
  }
  const { win, app, hall } = s;
  const profiler = profiles === undefined ? null : await app.context().newCDPSession(win);
  const hallProfiler =
    profiles === undefined || !options.hall ? null : await app.context().newCDPSession(hall);
  if (hallProfiler) {
    await hallProfiler.send('Profiler.enable');
    await hallProfiler.send('Profiler.setSamplingInterval', { interval: 200 });
    await hallProfiler.send('Profiler.start');
  }
  if (profiler) {
    await profiler.send('Profiler.enable');
    await profiler.send('Profiler.setSamplingInterval', { interval: 200 });
    await profiler.send('Profiler.start');
  }
  const before = options.hall ? await workOf(s) : undefined;
  const drawn = await hall.evaluate(() => (globalThis as OutputGlobals).drashtiPaintLog?.length ?? 0);
  await win.evaluate(
    ({ until, list }) => {
      const lag = (globalThis as LagGlobals).a31Lag;
      if (!lag) throw new Error('the window is not watched');
      lag.begin();
      lag.expect(until);
      lag.list = list;
    },
    { until: options.until ?? null, list: options.list ?? null },
  );
  if (traces !== undefined)
    await app.evaluate(async ({ contentTracing }, categories) => {
      await contentTracing.startRecording({
        included_categories: categories,
        excluded_categories: ['*'],
      });
    }, categories);
  if (options.hall)
    await hall.evaluate(() => {
      (globalThis as LagGlobals).a31Lag?.begin();
    });
  await mainBegin(app);
  await run();
  await letTimePass(win, options.settle ?? 700, 'the last of the action drawn');
  const main = await mainEnd(app);
  if (traces !== undefined) {
    mkdirSync(traces, { recursive: true });
    await app.evaluate(
      ({ contentTracing }, file) => contentTracing.stopRecording(file),
      join(traces, `${s.build}-${name.replace(/[^a-z0-9]+/giu, '-')}.trace.json`),
    );
  }
  const seen = await win.evaluate(() => {
    const lag = (globalThis as LagGlobals).a31Lag;
    if (!lag) throw new Error('the window is not watched');
    return lag.end();
  });
  const inHall = options.hall
    ? await hall.evaluate(() => (globalThis as LagGlobals).a31Lag?.end())
    : undefined;
  const work = before && workBetween(before, await workOf(s));
  if (profiler && profiles !== undefined) {
    const { profile } = await profiler.send('Profiler.stop');
    await profiler.detach();
    mkdirSync(profiles, { recursive: true });
    const base = join(profiles, `${s.build}-${name.replace(/[^a-z0-9]+/giu, '-')}`);
    writeFileSync(`${base}.window.cpuprofile`, JSON.stringify(profile));
    if (main.profile !== null) writeFileSync(`${base}.main.cpuprofile`, main.profile);
    if (hallProfiler) {
      const { profile } = await hallProfiler.send('Profiler.stop');
      await hallProfiler.detach();
      writeFileSync(`${base}.hall.cpuprofile`, JSON.stringify(profile));
    }
  }
  const kinds = options.presses ?? ['pointerdown', 'click', 'keydown', 'input', 'dragstart', 'drop'];
  const presses = seen.presses.filter((p) => kinds.includes(p.type));
  const paints = options.show
    ? (await hall.evaluate(() => (globalThis as OutputGlobals).drashtiPaintLog ?? [])).slice(drawn)
    : [];
  // Each press that changes the show against the first change sent after it.
  const steps = presses
    .filter((p) => p.type === 'click' || p.type === 'keydown')
    .flatMap((p) => {
      const at = seen.origin + p.at;
      const next = paints.find((e) => e.sentAt >= at - 1);
      return next ? [{ sent: next.sentAt - at, hall: next.wallAt - at }] : [];
    });
  // The window's own frame time: its usual gap, as a screen has 60 or 120 a second.
  const gaps = seen.frames.slice(1).map((at, i) => at - (seen.frames[i] ?? at));
  const usual = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? 16.7;
  const beat = usual < 12 ? 1000 / 120 : 1000 / 60;
  const figures: Figures = {
    answer: worst(presses.map((p) => p.painted - p.at)),
    shown: worst(seen.shown),
    task: worst(seen.tasks.map((t) => t.ms)) ?? 0,
    tasks200: seen.tasks.filter((t) => t.ms > 200).length,
    tasks50: Math.round(seen.tasks.reduce((sum, t) => sum + t.ms, 0)),
    dropped: gaps.reduce((sum, gap) => sum + Math.max(0, Math.round(gap / beat) - 1), 0),
    gap: worst(gaps) ?? 0,
    main: Math.round(main.held * 10) / 10,
    sent: worst(steps.map((x) => x.sent)),
    hall: worst(steps.map((x) => x.hall)),
    blank: options.list === undefined ? null : Math.round(seen.blank),
  };
  // The second after the first press, on each page's own clock.
  const pressed = seen.origin + (presses[0]?.at ?? 0);
  const drawnIn = (page: Seen) =>
    page.frames.filter((at) => page.origin + at >= pressed && page.origin + at < pressed + 1000).length;
  const hallToo = inHall && {
    fps: `${String(drawnIn(seen))}/${String(drawnIn(inHall))}`,
    hallTask: worst(inHall.tasks.map((t) => t.ms)) ?? 0,
    hallGap: worst(inHall.frames.slice(1).map((at, i) => at - (inHall.frames[i] ?? at))) ?? 0,
    hallLong: [...inHall.long].sort((a, b) => b.ms - a.ms).slice(0, 3),
  };
  const long = [...seen.long].sort((a, b) => b.ms - a.ms).slice(0, 3);
  appendFileSync(
    out,
    `${JSON.stringify({ build: s.build, round: s.round, action: name, ...figures, steps, long, kept: seen.kept, ...hallToo, ...(work && { work }), at: new Date().toISOString() })}\n`,
  );
  console.log(
    `${s.build.padEnd(6)} ${name.padEnd(34)} ${Object.entries(figures)
      .filter(([, v]) => v !== null)
      .map(([k, v]) => `${k} ${String(v)}`)
      .join(
        '  ',
      )}${hallToo ? `  fps ${hallToo.fps}  hallTask ${String(hallToo.hallTask)}  hallGap ${String(hallToo.hallGap)}` : ''}${work ? `  ${workSaid(work)}` : ''}${seen.kept.times > 0 ? `  kept ${String(seen.kept.times)} in ${seen.kept.ms.toFixed(1)} ms` : ''}`,
  );
  if (judging) {
    expect.soft(figures.answer ?? 0, `${name}: the press answered`).toBeLessThanOrEqual(100);
    expect.soft(figures.task, `${name}: the longest task`).toBeLessThanOrEqual(200);
    if (figures.sent !== null)
      expect.soft(figures.sent, `${name}: the change on its way to the hall`).toBeLessThanOrEqual(50);
    if (figures.blank !== null) expect.soft(figures.blank, `${name}: the list drawn all the way`).toBe(0);
  }
  return figures;
}

/** The wheel turned fast over a list, down and up again. */
async function wheel(win: Page, over: Locator, turns = 40, step = 900): Promise<void> {
  const box = await over.boundingBox();
  if (!box) throw new Error('the list is not there to scroll');
  await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < turns; i++) await win.mouse.wheel(0, i < (turns * 3) / 4 ? step : -step * 2);
}

const typeSlowly = async (win: Page, words: string) => {
  for (const key of words) {
    await win.keyboard.press(key === ' ' ? 'Space' : key);
    await letTimePass(win, 70, 'as a hand presses');
  }
};

const TOOLS = [
  'audio',
  'stage',
  'messages',
  'chat',
  'timers',
  'lower-thirds',
  'video-inputs',
  'qr-code',
  'midi',
  'osc',
] as const;

const live = '[data-testid="slide-thumb"][aria-current="true"]';

/**
 * A show button pressed so many times, as often as an operator does: by the mouse at its place, as a locator's click
 * first looks through the page for what covers it, which would be measured too.
 */
async function press(win: Page, button: Locator, times: number): Promise<void> {
  const box = await button.boundingBox();
  if (!box) throw new Error('the button is not there to press');
  for (let i = 0; i < times; i++) {
    await win.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await letTimePass(win, 250, 'between two presses');
  }
}
const nextTimes = (win: Page, times: number) => press(win, win.getByTestId('show-next').first(), times);

async function openLongPlaylist({ win }: Stage): Promise<void> {
  await win.getByTestId('playlist-node').filter({ hasText: LONG }).click();
  await expect(win.getByTestId('playlist-items')).toHaveAttribute('data-count', String(ROWS));
}

async function libraryPart(s: Stage): Promise<void> {
  const { win } = s;
  const sheet = '[data-testid="library-sheet"]';
  await act(s, 'library: open', () => win.getByTestId('library-button').click(), {
    until: `${sheet} [data-testid="presentation-row"]`,
  });
  const list = win.getByTestId('presentation-list');
  await act(s, 'library: scroll', () => wheel(win, list), {
    list: '[data-testid="presentation-list"]',
    settle: 300,
  });
  await win.getByTestId('library-search').click();
  await act(s, 'library: search', () => typeSlowly(win, 'placeholder kirtan 12'), {
    presses: ['input'],
    settle: 900,
  });
  await win.getByTestId('library-search').fill('');
  await act(s, 'library: media tab', () => win.getByRole('tab', { name: 'Media', exact: true }).click(), {
    until: '[data-testid="media-item"]',
    settle: 1200,
  });
  await act(s, 'media: scroll', () => wheel(win, win.getByTestId('media-list')), {
    list: '[data-testid="media-list"]',
    settle: 300,
  });
  await act(
    s,
    'library: presentations tab',
    () => win.getByRole('tab', { name: 'Presentations', exact: true }).click(),
    {
      until: '[data-testid="presentation-row"]',
    },
  );
}

/** A deck of 300 slides. */
async function deckPart(s: Stage): Promise<void> {
  const { win } = s;
  await win.getByTestId('library-button').click();
  await win.getByTestId('library-search').fill(DECK);
  const hit = win
    .getByTestId('library-sheet')
    .getByRole('button', { name: new RegExp(DECK, 'u') })
    .first();
  await expect(hit).toBeVisible();
  await act(s, 'deck of 300: open', () => hit.click(), {
    until: `[aria-label="Slides of ${DECK}"] [data-testid="slide-thumb"]`,
    settle: 2500,
  });
  await expect(win.getByTestId('slide-thumb')).toHaveCount(DECK_SLIDES);
  await win.getByTestId('library-close').click();
  await act(s, 'deck of 300: scroll', () => wheel(win, win.getByTestId('slide-list')), { settle: 300 });
  await win.getByTestId('slide-list').evaluate((el) => {
    el.scrollTop = 0;
  });
  await act(s, 'deck of 300: a slide clicked', () => win.getByTestId('slide-thumb').nth(1).click(), {
    show: true,
    until: live,
    presses: ['click'],
  });
  await act(s, 'next: in a deck of 300', () => nextTimes(win, 12), { show: true, presses: ['click'] });
  await act(
    s,
    'next: repeated fast',
    async () => {
      for (let i = 0; i < 20; i++) {
        await win.keyboard.press('ArrowRight');
        await letTimePass(win, 40, 'as a hand presses');
      }
    },
    { presses: ['keydown'], settle: 1500 },
  );
  await act(
    s,
    'next: held',
    async () => {
      for (let i = 0; i < 30; i++) {
        await win.keyboard.down('ArrowRight');
        await letTimePass(win, 30, 'as a hand presses');
      }
      await win.keyboard.up('ArrowRight');
    },
    { presses: ['keydown'] },
  );
  await act(s, 'back: in a deck of 300', () => press(win, win.getByTestId('show-back'), 8), {
    show: true,
    presses: ['click'],
  });
}

/** One song after another from the Library, and from an open playlist, as when a singer changes his mind. */
async function songsPart(s: Stage): Promise<void> {
  const { win } = s;
  await win.getByTestId('library-button').click();
  await win.getByTestId('library-search').fill('placeholder kirtan 1');
  const rows = win.getByTestId('search-hit').filter({ hasText: /^Placeholder kirtan/u });
  await expect(rows.nth(7)).toBeVisible();
  for (const at of [1, 4, 7, 2]) {
    const [name = ''] = (await rows.nth(at).innerText()).split('\n');
    await act(s, `song: from the Library, row ${String(at)}`, () => press(win, rows.nth(at), 1), {
      until: `[aria-label="Slides of ${name}"] [data-testid="slide-thumb"]`,
      presses: ['click'],
    });
    await act(
      s,
      `song: its first slide up, row ${String(at)}`,
      () => press(win, win.getByTestId('slide-thumb').first(), 1),
      {
        show: true,
        until: live,
        presses: ['click'],
      },
    );
  }
  await win.getByTestId('library-close').click();
}

/** A playlist of 200 rows. */
async function playlistPart(s: Stage): Promise<void> {
  const { win } = s;
  await act(s, 'playlist of 200: open', () => openLongPlaylist(s), {
    until: '[data-testid="playlist-items"] [data-testid="playlist-item"]',
    settle: 4000,
  });
  await act(s, 'playlist of 200: scroll', () => wheel(win, win.getByTestId('playlist-items')), {
    settle: 300,
  });
  await win.getByTestId('playlist-items').evaluate((el) => {
    el.scrollTop = 0;
  });
  await act(s, 'playlist of 200: a slide clicked', () => win.getByTestId('slide-thumb').first().click(), {
    show: true,
    until: `[data-testid="playlist-items"] ${live}`,
    presses: ['click'],
  });
  await act(s, 'next: in a playlist of 200', () => nextTimes(win, 12), { show: true, presses: ['click'] });
  await act(
    s,
    'next: by key, a hand just off the mouse',
    async () => {
      for (let i = 0; i < 4; i++) {
        await win.mouse.move(700 + i * 8, 400);
        await letTimePass(win, 500, 'a hand goes to the keyboard');
        await win.keyboard.press('ArrowRight');
        await letTimePass(win, 500, 'between two presses');
      }
    },
    { show: true, presses: ['keydown'] },
  );
  await act(s, 'playlist: a row chosen', () => win.getByTestId('playlist-item').first().click(), {
    until: '[data-testid="playlist-item"][data-marked="true"]',
    presses: ['click'],
  });
  await act(
    s,
    'playlist: a row dragged',
    async () => {
      const from = await win.getByTestId('playlist-item').first().boundingBox();
      const to = await win.locator('[data-item-row]').nth(2).boundingBox();
      if (!from || !to) throw new Error('no rows to drag');
      await win.mouse.move(from.x + 60, from.y + from.height / 2);
      await win.mouse.down();
      for (let i = 1; i <= 20; i++) {
        await win.mouse.move(from.x + 60, from.y + ((to.y + to.height - from.y) * i) / 20);
        await letTimePass(win, 16, 'as a hand presses');
      }
      await win.mouse.up();
    },
    { settle: 1500 },
  );
  const find = win.getByRole('button', { name: /^Find/u }).first();
  if ((await find.count()) > 0) {
    await find.click();
    await act(s, 'playlist: find while typing', () => typeSlowly(win, 'picture 12'), {
      presses: ['input'],
      settle: 900,
    });
    await win.keyboard.press('Escape');
  }
}

async function toolsPart(s: Stage): Promise<void> {
  const { win } = s;
  for (const tool of TOOLS)
    await act(s, `tool: ${tool}`, () => win.getByTestId(`tool-rail-${tool}`).click(), {
      until: `[data-tool-body="${tool}"]`,
    });
}

/** What the tools put over a show. */
async function overPart(s: Stage): Promise<void> {
  const { win } = s;
  await openLongPlaylist(s);
  await win.getByTestId('slide-thumb').first().click();
  const tool = async (id: (typeof TOOLS)[number]) => {
    const button = win.getByTestId(`tool-rail-${id}`);
    if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
    await letTimePass(win, 700, 'between two presses');
  };
  await tool('lower-thirds');
  const show = win.getByTestId('lower-third-show').first();
  await act(s, 'lower third: on', () => show.click(), { show: true, presses: ['click'], settle: 1500 });
  await act(s, 'lower third: off', () => show.click(), { show: true, presses: ['click'], settle: 1500 });
  await tool('messages');
  const message = win.getByTestId('message-row').first();
  await act(s, 'message: on', () => message.getByRole('button', { name: 'Show', exact: true }).click(), {
    show: true,
    presses: ['click'],
    settle: 1500,
  });
  await act(s, 'message: off', () => message.getByRole('button', { name: 'Take off' }).click(), {
    show: true,
    presses: ['click'],
    settle: 1500,
  });
  await tool('timers');
  const timer = win.getByTestId('timer-row').first();
  await act(
    s,
    'countdown: started',
    () => timer.getByRole('button', { name: 'Start', exact: true }).click(),
    {
      presses: ['click'],
    },
  );
  await act(s, 'countdown: running', () => Promise.resolve(), { settle: 4000 });
  await act(s, 'next: with a countdown running', () => nextTimes(win, 8), { show: true, presses: ['click'] });
  await timer.getByRole('button', { name: 'Reset', exact: true }).click();
}

async function panelsPart(s: Stage): Promise<void> {
  const { win, app } = s;
  const dialog = '[role="dialog"]';
  const opens = async (name: string, open: () => Promise<void>, until: string) => {
    await act(s, `${name}: open`, open, { until, settle: 1500 });
    await act(s, `${name}: close`, () => win.keyboard.press('Escape'), { settle: 900 });
  };
  await opens('Stream', () => win.getByTestId('open-stream').click(), dialog);
  await opens('Phones', () => win.getByTestId('open-network').click(), dialog);
  await opens('Screens', () => win.getByRole('button', { name: 'Screens', exact: true }).click(), dialog);
  await opens(
    'Wallpaper',
    () => win.getByTestId('wallpaper-choose').click(),
    '[data-testid="wallpaper-picker"]',
  );
  await opens('Appearance', () => chooseMenuItem(app, 'appearance-window'), dialog);
}

async function editorPart(s: Stage): Promise<void> {
  const { win, app } = s;
  await win.getByTestId('library-button').click();
  await win.getByTestId('presentation-row').first().click();
  await win.getByTestId('library-close').click();
  await expect(win.getByTestId('edit-slides')).toBeVisible();
  await act(
    s,
    'slide editor: open',
    async () => {
      const editor = app.waitForEvent('window', { predicate: isSlideEditor, timeout: 60_000 });
      await win.getByTestId('edit-slides').click();
      const page = await editor;
      await page.getByTestId('editor-canvas').waitFor({ timeout: 60_000 });
    },
    { settle: 1500 },
  );
  await act(
    s,
    'slide editor: close',
    async () => {
      const page = app.windows().find((p) => isSlideEditor(p) && !p.isClosed());
      const gone = page?.waitForEvent('close');
      // Its window may be gone before the key is up again, or before it has answered; that it goes is asked next.
      await page?.keyboard.press('Escape').catch(() => undefined);
      await page
        ?.evaluate(() => {
          window.close();
        })
        .catch(() => undefined);
      await gone;
    },
    { settle: 900 },
  );
}

/** The window made smaller and larger, and the modes. */
async function windowPart(s: Stage): Promise<void> {
  const { win, app } = s;
  await openLongPlaylist(s);
  await win.getByTestId('slide-thumb').first().click();
  await letTimePass(win, 2500, 'the playlist is drawn');
  await act(
    s,
    'window: resized',
    async () => {
      for (let i = 0; i <= 20; i++) {
        const by = i <= 10 ? i : 20 - i;
        await app.evaluate(
          ({ BrowserWindow }, size) => {
            BrowserWindow.getAllWindows()
              .find((b) => b.webContents.getURL().includes('index.html'))
              ?.setContentSize(size.width, size.height);
          },
          { width: 1440 - by * 30, height: 860 - by * 12 },
        );
        await letTimePass(win, 30, 'as a hand presses');
      }
    },
    { settle: 900 },
  );
  const simple = win.getByTestId('simple-mode-switch');
  await act(s, 'mode: to Simple', () => simple.dblclick(), {
    until: '[data-testid="simple-mode"]',
    settle: 3000,
  });
  await act(s, 'next: in Simple', () => nextTimes(win, 8), { show: true, presses: ['click'] });
  await act(s, 'mode: to Pro', () => win.getByTestId('simple-leave').dblclick(), {
    until: '[data-testid="tool-rail-audio"]',
    settle: 3000,
  });
}

/** The columns' dividers dragged by hand, out and back. */
async function columnsPart(s: Stage): Promise<void> {
  const { win } = s;
  await openLongPlaylist(s);
  await win.getByTestId('slide-thumb').first().click();
  await letTimePass(win, 2500, 'the playlist is drawn');
  for (const [name, way] of [
    ['Resize the playlists', 1],
    ['Resize the live column', -1],
  ] as const) {
    const bar = await win.getByRole('separator', { name, exact: true }).boundingBox();
    if (!bar) throw new Error(`no divider is called “${name}”`);
    const [x, y] = [bar.x + bar.width / 2, bar.y + bar.height / 2];
    await win.mouse.move(x, y);
    await act(
      s,
      `divider: ${name}`,
      async () => {
        await win.mouse.down();
        for (let i = 1; i <= 24; i++) {
          await win.mouse.move(x + way * 10 * (i <= 12 ? i : 24 - i), y);
          await letTimePass(win, 16, 'as a hand drags');
        }
        await win.mouse.up();
      },
      { presses: ['pointermove'] },
    );
  }
}

/** The first picture and the first slide of a sabha put up, and the next of each: `first` goes up first. */
async function livePart(s: Stage, first: 'picture' | 'slide'): Promise<void> {
  const { win, hall } = s;
  await watch(hall);
  await openLongPlaylist(s);
  // The moment LIVE's rehearsal is over, with what this window loads after it still to come (render/letters/studio-fonts.ts).
  await win.waitForFunction(
    () => document.querySelector('[data-testid="live-preview"] [data-warm-up]') === null,
    null,
    { polling: 'raf', timeout: 90_000 },
  );
  const over = { at: performance.now(), work: await workOf(s) };
  const rows = {
    picture: win.locator('[data-item-kind="media"] [data-testid="playlist-item"]'),
    slide: win.getByTestId('slide-thumb'),
  };
  const second = first === 'picture' ? 'slide' : 'picture';
  for (const [name, row] of [
    [`live: the first of all, a ${first}`, rows[first].nth(0)],
    [`live: then the first ${second}`, rows[second].nth(0)],
    [`live: another ${first}`, rows[first].nth(1)],
    [`live: another ${second}`, rows[second].nth(1)],
  ] as const) {
    if (!only.test(name)) continue;
    await row.scrollIntoViewIfNeeded();
    if (!name.includes('first of all')) await letTimePass(win, 1200, 'the list stands still');
    await act(s, name, () => press(win, row, 1), {
      show: true,
      hall: true,
      presses: ['click'],
      settle: 2500,
    });
  }
  // From the rehearsal's end until every font it loads is in, with the presses above in between, the same in each build.
  await win.waitForFunction(
    () => Array.from(document.fonts).every((f) => !f.family.includes('Yatra One') || f.status === 'loaded'),
    null,
    { timeout: 90_000 },
  );
  const work = workBetween(over.work, await workOf(s));
  const name = 'live: from the rehearsal to the last font';
  const shown = Math.round(performance.now() - over.at);
  appendFileSync(
    out,
    `${JSON.stringify({ build: s.build, round: s.round, action: name, shown, work, at: new Date().toISOString() })}\n`,
  );
  console.log(`${s.build.padEnd(6)} ${name} ${String(shown)} ms  ${workSaid(work)}`);
}

/** 30 photos brought in while the show runs. */
async function importPart(s: Stage): Promise<void> {
  const { win } = s;
  await openLongPlaylist(s);
  await win.getByTestId('slide-thumb').first().click();
  await letTimePass(win, 2500, 'the playlist is drawn');
  const photos = Array.from({ length: 30 }, (_, i) =>
    join(s.dir, 'files', `Placeholder new photo ${n3(i + 1)}.jpg`),
  );
  await act(
    s,
    'next: while 30 photos import',
    async () => {
      type Importing = PageGlobals & { a31Import?: { done: boolean } };
      await win.evaluate((paths) => {
        const g = globalThis as Importing;
        const state = { done: false };
        g.a31Import = state;
        void g.drashti.library.importPaths(paths).finally(() => {
          state.done = true;
        });
      }, photos);
      for (let i = 0; i < 200; i++) {
        await win.getByTestId('show-next').click();
        await letTimePass(win, 300, 'between two presses');
        if (await win.evaluate(() => (globalThis as Importing).a31Import?.done === true)) break;
      }
      await nextTimes(win, 6);
    },
    { show: true, presses: ['click'], settle: 1500 },
  );
}

const PARTS: Record<string, (s: Stage) => Promise<void>> = {
  library: libraryPart,
  deck: deckPart,
  songs: songsPart,
  playlist: playlistPart,
  tools: toolsPart,
  over: overPart,
  panels: panelsPart,
  editor: editorPart,
  window: windowPart,
  columns: columnsPart,
  picture: (s) => livePart(s, 'picture'),
  slide: (s) => livePart(s, 'slide'),
  import: importPart,
};

/** One part on a start of its own, with its own copy of the library. */
async function measured(build: { name: string; dir: string }, part: string, round: number): Promise<void> {
  const run = PARTS[part];
  if (!run) throw new Error(`no part is called “${part}”: ${Object.keys(PARTS).join(', ')}`);
  const folder = mkdtempSync(join(tmpdir(), 'drashti-a31-lag-'));
  cpSync(join(kept, 'library'), folder, { recursive: true, mode: constants.COPYFILE_FICLONE });
  // Let in again by this run's own stand-in list: the one the library was made with has gone.
  rmSync(join(folder, 'access.json'), { force: true });
  process.env['DRASHTI_E2E_APP_DIR'] = build.dir;
  const { app } = await launchApp({ ...SCREENS, ...pc.env }, folder, {}, pc.args);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // A button that is not there ends the run soon: others wait for the lane.
    // Watched closely (a profile, a trace), the app is several times slower.
    win.setDefaultTimeout((profiles ?? traces) === undefined && pc.times === 1 ? 20_000 : 90_000);
    const hall = await outputPage(app);
    await outputReady(hall);
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((b) => b.webContents.getURL().includes('index.html'))
        ?.setContentSize(1440, 860);
    });
    // The first go-live of all is measured as the opening ends, when a hurried operator makes it (livePart).
    if (part !== 'picture' && part !== 'slide')
      await letTimePass(win, 6000, 'the opening’s own work is done');
    await watch(win);
    await watchMain(app);
    pc.begin();
    await pc.slow(app);
    const s = { app, win, hall, build: build.name, round, dir: kept };
    await act(s, 'nothing', () => Promise.resolve(), { settle: 1500 });
    await run(s);
  } finally {
    // Let go first: a Drashti held still cannot quit.
    await pc.end();
    await app.close();
    rmSync(folder, { recursive: true, force: true });
  }
}

test('every everyday action on a big library, measured', async () => {
  const each = parts ?? Object.keys(PARTS);
  test.setTimeout(360_000 + rounds * builds.length * each.length * 150_000);
  mkdirSync(join(out, '..'), { recursive: true });
  await prepare();
  for (let round = 0; round < rounds; round++)
    for (const part of each)
      for (const build of round % 2 === 0 ? builds : [...builds].reverse())
        await measured(build, part, round);
});
