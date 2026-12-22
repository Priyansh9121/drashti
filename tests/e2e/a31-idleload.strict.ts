import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
// Time itself is what is measured here, and one of these Drashtis has no page for letTimePass to wait in.
import { setTimeout as sleep } from 'node:timers/promises';
import { dispatch, makeClip, wallpaperAndPicture } from './hall-looks';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  LIVE_SECTIONS,
  openSection,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from './helpers';

/*
 * alpha.31, what Drashti keeps doing when nothing is asked of it (the owner, 22 Dec 2026: an older Intel Mac lags). The
 * real app with one windowed hall screen and placeholder content is left alone in one state after another. In each:
 *   for A31_IDLE_SECONDS (30; 8 to look for a cause), nothing looking: the processor time and memory of every process, IPC messages by channel;
 *   then for 10 s, traced: the frames each window really drew, the timers and frame callbacks its page ran, by the file
 *   that asked, and Main's timers.
 * One line of figures for each state goes to A31_IDLE_OUT (JSONL). Opt-in: it needs A31_IDLE=1, some 45 s a state.
 *   A31_IDLE_ONLY=idle,still      those states alone      A31_IDLE_KEEP=<folder>  their traces are kept there
 *   DRASHTI_E2E_APP_DIR=<app>     another build measured  A31_IDLE_JUDGE=0        figures only, nothing judged
 * /usr/sbin/taskpolicy -b before the playwright command holds the whole app to the slow cores, as an older computer.
 *
 * Judged, whatever the computer: a state in which nothing moves draws no frame in any window (STILL_FRAMES a second at
 * most, for a clock's minute or a report landing in the traced part) and wakes the computer STILL_WAKES times a second
 * at most in any process; and once a video plays, no page asks Main how its start goes.
 */

const SECONDS = Number(process.env['A31_IDLE_SECONDS'] ?? '30');
/** A short look for a cause (8 s, say) settles and traces for less. */
const LOOK = SECONDS < 20;
const TRACED_MS = LOOK ? 5000 : 10_000;
const OUT = process.env['A31_IDLE_OUT'] ?? join(process.cwd(), 'test-results', 'a31-idleload.jsonl');
const KEEP = process.env['A31_IDLE_KEEP'];
const ONLY = process.env['A31_IDLE_ONLY']?.split(',');
const JUDGED = process.env['A31_IDLE_JUDGE'] !== '0';
/** Whether this run asked for any such state. */
const wanted = (such: (name: string) => boolean) =>
  process.env['A31_IDLE'] === '1' && (ONLY === undefined || ONLY.some(such));
/** Frames a second a still window may draw. */
const STILL_FRAMES = 0.5;
/** Times a second a process may wake the computer meanwhile (a Mac says it; Windows says none). */
const STILL_WAKES = 50;

interface TraceEvent {
  name: string;
  cat: string;
  ph: string;
  pid: number;
  ts: number;
  args: { data?: Record<string, unknown>; [name: string]: unknown };
}
type Processes = Record<string, { cpu: number; mb: number; wakes: number }>;
interface Watch {
  ipc: Record<string, number>;
  timers: Record<string, number>;
  hook?: { disable(): void };
}
/** The two things asked of a Drashti here, so that one started with nothing watching its pages answers them too. */
type App = Pick<ElectronApplication, 'evaluate'>;
type WatchGlobals = typeof globalThis & { a31Idle?: Watch };

/** Every process of the app by what it is (a page's by its file): processor seconds since it started, and memory. */
const processes = (app: App): Promise<Processes> =>
  app.evaluate(({ app: electron, webContents }) => {
    const pages = new Map<number, string[]>();
    for (const w of webContents.getAllWebContents()) {
      if (w.isDestroyed()) continue;
      const file = /([\w-]+)\.html/u.exec(w.getURL())?.[1] ?? 'page';
      const pid = w.getOSProcessId();
      pages.set(pid, [...(pages.get(pid) ?? []), file]);
    }
    const all: Record<string, { cpu: number; mb: number; wakes: number }> = {};
    for (const m of electron.getAppMetrics()) {
      const kind = m.type === 'Browser' ? 'main' : m.type === 'GPU' ? 'gpu' : (m.name ?? m.type);
      let name = pages.get(m.pid)?.sort().join('+') ?? kind;
      while (all[name]) name += '’';
      all[name] = {
        cpu: m.cpu.cumulativeCPUUsage ?? 0,
        mb: Math.round(m.memory.workingSetSize / 1024),
        wakes: m.cpu.idleWakeupsPerSecond,
      };
    }
    return all;
  });

/** Count Main's IPC messages both ways, by channel, from now on (page > main, main > page). */
const countMessages = (app: App) =>
  app.evaluate(({ app: electron, ipcMain, webContents }) => {
    const g = globalThis as WatchGlobals;
    if (g.a31Idle) return;
    const watch: Watch = { ipc: {}, timers: {} };
    g.a31Idle = watch;
    const add = (line: string) => {
      watch.ipc[line] = (watch.ipc[line] ?? 0) + 1;
    };
    const file = (url: string) => /([\w-]+)\.html/u.exec(url)?.[1] ?? 'page';
    const patched = new WeakSet<object>();
    const follow = (w: Electron.WebContents) => {
      w.on('ipc-message', (_event, channel) => {
        add(`${file(w.getURL())} > ${channel}`);
      });
      const frames = Object.getPrototypeOf(w.mainFrame) as {
        send(this: Electron.WebFrameMain, channel: string, ...args: unknown[]): void;
      };
      if (patched.has(frames)) return;
      patched.add(frames);
      const send: (this: Electron.WebFrameMain, channel: string, ...args: unknown[]) => void = Reflect.get(
        frames,
        'send',
      );
      frames.send = function (channel, ...args) {
        add(`main > ${file(this.url)}: ${channel}`);
        send.call(this, channel, ...args);
      };
    };
    for (const w of webContents.getAllWebContents()) if (!w.isDestroyed()) follow(w);
    // What pages ask (ipcRenderer.invoke) comes as no event: each answerer Electron keeps is counted as it is called.
    type Answer = (event: Electron.IpcMainInvokeEvent, ...args: unknown[]) => unknown;
    const answers = (ipcMain as unknown as { _invokeHandlers: Map<string, Answer> })._invokeHandlers;
    for (const [channel, answer] of answers)
      answers.set(channel, (event, ...args) => {
        add(`${file(event.sender.getURL())} > ${channel}`);
        return answer(event, ...args);
      });
    electron.on('web-contents-created', (_event, w) => {
      follow(w);
    });
  });

const messages = (app: App): Promise<Record<string, number>> =>
  app.evaluate(() => ({ ...(globalThis as WatchGlobals).a31Idle?.ipc }));

/** What the pages and Main did over `ms`, traced: frames drawn, frame callbacks and timers, by window and by file. */
async function traced(app: App, ms: number, keepAs: string | null) {
  const names = await app.evaluate(({ webContents }) => {
    const pages: Record<string, string> = {};
    for (const w of webContents.getAllWebContents())
      if (!w.isDestroyed())
        pages[String(w.getOSProcessId())] = /([\w-]+)\.html/u.exec(w.getURL())?.[1] ?? 'page';
    return pages;
  });
  await app.evaluate(async ({ contentTracing }) => {
    // Main's own timers: each Timeout as it fires, by how often it is set and how it begins.
    const { createHook, executionAsyncResource } = process.getBuiltinModule('node:async_hooks');
    const g = globalThis as WatchGlobals;
    const timers: Record<string, number> = {};
    const hook = createHook({
      before() {
        const t = executionAsyncResource() as { _onTimeout?: unknown; _idleTimeout?: number };
        if (typeof t._onTimeout !== 'function') return;
        const said = String(t._onTimeout).replace(/\s+/gu, ' ');
        const line = `${String(t._idleTimeout)} ms: ${said.slice(0, 90)}`;
        timers[line] = (timers[line] ?? 0) + 1;
      },
    });
    if (g.a31Idle) Object.assign(g.a31Idle, { timers, hook });
    await contentTracing.startRecording({
      included_categories: [
        'devtools.timeline',
        'disabled-by-default-devtools.timeline',
        'disabled-by-default-devtools.timeline.frame',
        'disabled-by-default-devtools.timeline.stack',
        'viz',
        // What asks for a task, whom to blame: A31_IDLE_ALSO=toplevel,ipc,disabled-by-default-v8.cpu_profiler
        ...(process.env['A31_IDLE_ALSO']?.split(',') ?? []),
      ],
      excluded_categories: ['*'],
    });
    hook.enable();
  });
  await sleep(ms);
  const { path, timers } = await app.evaluate(async ({ contentTracing }) => {
    const watch = (globalThis as WatchGlobals).a31Idle;
    watch?.hook?.disable();
    return { path: await contentTracing.stopRecording(), timers: watch?.timers ?? {} };
  });
  const { traceEvents } = JSON.parse(readFileSync(path, 'utf8')) as { traceEvents: TraceEvent[] };
  if (keepAs) {
    mkdirSync(dirname(keepAs), { recursive: true });
    copyFileSync(path, keepAs);
  }
  rmSync(path, { force: true });
  /** Frames drawn by each page's own drawing, and by the GPU for all windows together (a playing video's are only there). */
  const frames: Record<string, number> = {};
  const callbacks: Record<string, number> = {};
  const pageTimers: Record<string, number> = {};
  /** Who asked for a page's timer or frame, by its id: the file and line of the first call outside a library. */
  const asked = new Map<string, string>();
  const a = (all: Record<string, number>, line: string) => {
    all[line] = Math.round(((all[line] ?? 0) + 1000 / ms) * 100) / 100;
  };
  for (const e of traceEvents) {
    if (e.name === 'SkiaRenderer::SwapBuffers' && e.ph === 'X') a(frames, 'all windows');
    const page = names[String(e.pid)];
    if (page === undefined) continue;
    const data = e.args.data ?? {};
    if (e.name === 'DrawFrame') a(frames, page);
    if (e.name === 'TimerInstall' || e.name === 'RequestAnimationFrame') {
      const stack = (data['stackTrace'] ?? []) as { url: string; lineNumber: number; functionName: string }[];
      const at = stack[0];
      asked.set(
        `${String(e.pid)}/${e.name}/${String(data['timerId'] ?? data['id'])}`,
        `${at ? `${at.url.split('/').at(-1) ?? ''}:${String(at.lineNumber)} ${at.functionName}` : 'its start'}${
          typeof data['timeout'] === 'number' ? ` ${String(data['timeout'])} ms` : ''
        }`,
      );
    }
    if (e.name === 'FireAnimationFrame')
      a(
        callbacks,
        `${page}: ${asked.get(`${String(e.pid)}/RequestAnimationFrame/${String(data['id'])}`) ?? 'before'}`,
      );
    if (e.name === 'TimerFire')
      a(
        pageTimers,
        `${page}: ${asked.get(`${String(e.pid)}/TimerInstall/${String(data['timerId'])}`) ?? `set before #${String(data['timerId'])}`}`,
      );
  }
  const mainTimers = Object.fromEntries(
    Object.entries(timers).map(([line, n]) => [line, Math.round((n * 100_000) / ms) / 100]),
  );
  return { frames, callbacks, pageTimers, mainTimers };
}

/** JavaScript's own memory in a page, its rubbish taken out first (KB): what grows here is kept. */
async function heapOf(app: ElectronApplication, page: Page): Promise<number> {
  const cdp = await app.context().newCDPSession(page);
  try {
    await cdp.send('HeapProfiler.collectGarbage');
    return Math.round((await cdp.send('Runtime.getHeapUsage')).usedSize / 1024);
  } finally {
    await cdp.detach();
  }
}

/** What the page moves by itself: each animation still running, by its name and what it moves. */
const movingIn = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === 'running')
      .map((a) => {
        const { target = null, pseudoElement = '' } = (a.effect ?? {}) as Partial<KeyframeEffect>;
        const named = target?.closest('[data-testid]')?.getAttribute('data-testid') ?? '';
        const what =
          a instanceof CSSAnimation ? a.animationName : a instanceof CSSTransition ? 'transition' : a.id;
        return `${what || 'script'} on ${named} ${target?.tagName.toLowerCase() ?? ''}${pseudoElement ?? ''}, ${String(
          a.effect?.getComputedTiming().iterations,
        )} times`;
      })
      .slice(0, 12),
  );

/** Left alone for SECONDS, nothing looking; then `between` looks at the pages; then it is traced. */
async function leftAlone(app: App, state: string, between: () => Promise<void>) {
  const sentBefore = await messages(app);
  const before = await processes(app);
  const began = Date.now();
  await sleep(SECONDS * 1000);
  const after = await processes(app);
  const seconds = (Date.now() - began) / 1000;
  const sent = await messages(app);
  await between();
  const seen = await traced(app, TRACED_MS, KEEP ? join(KEEP, `${state}.json`) : null);
  // Percent of one core, as Activity Monitor says it.
  const cpu: Record<string, number> = {};
  const mb: Record<string, [number, number]> = {};
  const wakes: Record<string, number> = {};
  let total = 0;
  for (const [name, now] of Object.entries(after)) {
    const used = ((now.cpu - (before[name]?.cpu ?? now.cpu)) / seconds) * 100;
    total += used;
    cpu[name] = Math.round(used * 100) / 100;
    mb[name] = [before[name]?.mb ?? now.mb, now.mb];
    wakes[name] = now.wakes;
  }
  const ipc: Record<string, number> = {};
  for (const [line, n] of Object.entries(sent)) {
    const during = n - (sentBefore[line] ?? 0);
    if (during > 0) ipc[line] = Math.round((during / seconds) * 100) / 100;
  }
  return { state, total: Math.round(total * 100) / 100, cpu, ...seen, ipc, wakes, mb };
}

function say(row: Awaited<ReturnType<typeof leftAlone>> & Record<string, unknown>): void {
  mkdirSync(dirname(OUT), { recursive: true });
  appendFileSync(OUT, `${JSON.stringify(row)}\n`);
  console.log(
    `A31_IDLE ${row.state}: ${String(row.total)} % of a core; frames ${JSON.stringify(row.frames)}`,
  );
}

/**
 * A Drashti with nothing watching its pages, only its main process asked (Node's inspector, as Playwright asks it).
 * Playwright's own watching tells every page it is in sight, so a hidden window would be measured as a visible one.
 */
async function startUnwatched(program: string, env: Record<string, string>) {
  const child = spawn(program, ['--inspect=0', process.env['DRASHTI_E2E_APP_DIR'] ?? '.'], {
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const address = await new Promise<string>((found, failed) => {
    let said = '';
    child.stderr.on('data', (bytes: Buffer) => {
      said += bytes.toString();
      const url = /ws:\/\/\S+/u.exec(said)?.[0];
      if (url) found(url);
    });
    child.once('exit', () => {
      failed(new Error(`It stopped as it started: ${said.slice(-500)}`));
    });
  });
  const line = new WebSocket(address);
  await once(line, 'open');
  let asked = 0;
  interface Answer {
    id?: number;
    result?: { result: { value?: unknown }; exceptionDetails?: { exception?: { description?: string } } };
  }
  const waiting = new Map<number, (answer: Answer) => void>();
  line.addEventListener('message', (event) => {
    const answer = JSON.parse(String(event.data)) as Answer;
    if (answer.id !== undefined) waiting.get(answer.id)?.(answer);
  });
  const evaluate = async (fn: unknown, arg?: unknown): Promise<unknown> => {
    const id = ++asked;
    const answered = new Promise<Answer>((done) => waiting.set(id, done));
    const expression = `(${String(fn)})(require('electron'), ${arg === undefined ? 'undefined' : JSON.stringify(arg)})`;
    const params = { expression, awaitPromise: true, returnByValue: true, includeCommandLineAPI: true };
    line.send(JSON.stringify({ id, method: 'Runtime.evaluate', params }));
    const { result } = await answered;
    if (!result || result.exceptionDetails)
      throw new Error(result?.exceptionDetails?.exception?.description ?? 'Main gave no answer');
    return result.result.value;
  };
  return {
    app: { evaluate } as App,
    stop: async () => {
      const gone = once(child, 'exit');
      child.kill();
      // Node waits at its end for whoever still asks it things.
      line.close();
      await Promise.race([gone, sleep(10_000)]);
      child.kill('SIGKILL');
    },
  };
}

const slide = (id: string, slideIndex: number) => ({ type: 'goLive', presentationId: id, slideIndex });

test('what Drashti keeps doing when nothing is asked of it', async () => {
  test.skip(!wanted((name) => !name.startsWith('window-')), 'Opt-in: A31_IDLE=1 (about 45 s a state)');
  test.setTimeout(3_600_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a31-idle-'));
  // As installed: its own motion (Lively) and a known graphics chip.
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MOTION_AT_START: '',
    DRASHTI_TEST_SOUND_METER: 'off',
  });
  const busy: string[] = [];
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    await wallpaperAndPicture(win, dir);
    const [videoId = ''] = await importAndGetIds(win, [
      makeClip(join(dir, 'Placeholder a31 clip.mp4'), 'owner', 20),
    ]);
    const { still, lyric, timer } = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const words = async (name: string, text: string) => {
        const made = await d.library.newFromWords(name, text);
        if (!made.ok) throw new Error(made.message);
        return made.id;
      };
      const made = await d.timers.create({
        name: 'Placeholder countdown',
        kind: 'countdown',
        durationMs: 3_600_000,
        targetTime: null,
        allowsOverrun: false,
      } as never);
      return {
        still: await words('Placeholder slides', 'Placeholder one\n\nPlaceholder two'),
        lyric: await words('Placeholder kirtan', 'સ્વાગત\nsvāgat\n\nકીર્તન\nkīrtan'),
        timer: (made as unknown as { id: string }).id,
      };
    });
    const must = async (command: Record<string, unknown>) => {
      const done = await dispatch(win, command);
      if (!done.ok) throw new Error(`${String(command['type'])} was refused: ${JSON.stringify(done)}`);
    };
    const video = {
      type: 'setBackground',
      background: { kind: 'media', mediaId: videoId, media: 'video', fit: 'fill', loop: true },
    };
    const nothingUp = async () => {
      await must({ type: 'setBlackout', on: false });
      await must({ type: 'clearAll' });
      await must({ type: 'setWallpaper', on: false });
    };
    const attribute = (name: string, value: string) =>
      win.evaluate(
        ([n, v]) => {
          document.documentElement.dataset[n] = v;
        },
        [name, value] as const,
      );
    const closePanel = async () => {
      await win.keyboard.press('Escape');
      await letTimePass(win, 600, 'the panel has gone');
    };
    interface State {
      name: string;
      /** Nothing in it moves by itself: no window may draw. */
      still: boolean;
      set: () => Promise<unknown>;
      after?: () => Promise<unknown>;
    }
    const none = () => Promise.resolve();
    const states: State[] = [
      { name: 'idle', still: true, set: none },
      { name: 'still', still: true, set: () => must(slide(still, 0)), after: nothingUp },
      {
        // The same once a pointer has pressed anywhere: LIVE's dot breathes for as long as something is live (M1-11).
        name: 'still-pressed',
        still: false,
        set: async () => {
          await must(slide(still, 0));
          await letTimePass(win, 1500, 'the quiet after a show change, when nothing starts to move, is over');
          await win.getByTestId('live-dot').click({ force: true });
        },
        after: nothingUp,
      },
      {
        name: 'lyric-wallpaper',
        still: true,
        set: async () => {
          await must({ type: 'setWallpaper', on: true });
          await must(slide(lyric, 0));
        },
        after: nothingUp,
      },
      {
        name: 'countdown',
        still: false,
        set: async () => {
          await must({ type: 'startTimer', timerId: timer });
          await must({ type: 'showAudienceTimer', timerId: timer });
        },
        after: async () => {
          await must({ type: 'resetTimer', timerId: timer });
          await nothingUp();
        },
      },
      ...LIVE_SECTIONS.filter((t) => t !== 'picture-in-picture').map((tool) => ({
        name: `tool-${tool}`,
        still: true,
        set: () => openSection(win, tool),
      })),
      {
        name: 'phones-panel',
        still: true,
        set: () => win.getByTestId('open-network').click(),
        after: closePanel,
      },
      {
        name: 'stream-panel',
        // Its preview is a moving picture of the stream's page.
        still: false,
        set: () => win.getByTestId('open-stream').click(),
        after: closePanel,
      },
      { name: 'stream-panel-shut', still: true, set: none },
      {
        // No colour of the 51 moves (appearance-moving.spec.ts): what one would cost, were it to come back.
        name: 'moving-touch',
        still: false,
        set: () => attribute('lookMotion', 'drift shimmer'),
        after: () => attribute('lookMotion', ''),
      },
      {
        name: 'reduce-motion',
        still: true,
        set: async () => {
          await win.emulateMedia({ reducedMotion: 'reduce' });
          await must(slide(still, 0));
        },
        after: async () => {
          await win.emulateMedia({ reducedMotion: 'no-preference' });
          await nothingUp();
        },
      },
      {
        name: 'simple',
        still: true,
        set: async () => {
          await must(slide(still, 0));
          await win.getByTestId('simple-mode-switch').dblclick();
          await expect(win.getByTestId('simple-leave')).toBeVisible();
        },
        after: async () => {
          await win.getByTestId('simple-leave').dblclick();
          await nothingUp();
        },
      },
      { name: 'idle-again', still: true, set: none },
      // Last: what plays them stays ready for 30 s after, which is no part of any other state.
      {
        name: 'video',
        still: false,
        set: () => must(video),
        after: nothingUp,
      },
      {
        // Nothing has played for a while, but something did: what was opened to play it is let go of again.
        name: 'after-video',
        still: true,
        set: async () => {
          await must(video);
          await letTimePass(win, 3000, 'the video plays with its sound');
          await nothingUp();
          await letTimePass(win, 40_000, 'long enough for all that played it to rest');
        },
        // And it plays again after its rest: its sound moves on in the sound page.
        after: async () => {
          await must(video);
          const sound = app.windows().find((w) => w.url().includes('audio.html'));
          const at = () => sound?.evaluate(() => document.querySelector('audio')?.currentTime ?? 0);
          await expect.poll(at, { timeout: 5000 }).toBeGreaterThan(0.5);
          await nothingUp();
        },
      },
    ];
    await letTimePass(
      win,
      LOOK ? 12_000 : 25_000,
      'the start’s own work (warm-ups, the imports’ after-work) is over',
    );
    await countMessages(app);
    for (const state of states) {
      if (ONLY && !ONLY.includes(state.name)) continue;
      await state.set();
      await letTimePass(win, LOOK ? 2500 : 5000, `${state.name} has settled`);
      const heap = { operator: await heapOf(app, win), hall: await heapOf(app, hall) };
      let moves: string[] = [];
      let heapAfter = heap;
      const measured = await leftAlone(app, state.name, async () => {
        moves = [...(await movingIn(win)), ...(await movingIn(hall)).map((m) => `hall: ${m}`)];
        heapAfter = { operator: await heapOf(app, win), hall: await heapOf(app, hall) };
      });
      say({
        ...measured,
        moves,
        heapKb: { operator: [heap.operator, heapAfter.operator], hall: [heap.hall, heapAfter.hall] },
      });
      if (state.still) {
        for (const [page, perSecond] of Object.entries(measured.frames))
          if (perSecond > STILL_FRAMES)
            busy.push(`${state.name}: ${page} drew ${String(perSecond)} frames a second with nothing moving`);
        for (const [name, perSecond] of Object.entries(measured.wakes))
          if (perSecond > STILL_WAKES)
            busy.push(`${state.name}: ${name} woke ${String(perSecond)} times a second`);
      }
      for (const [line, perSecond] of Object.entries(measured.ipc))
        if (line.endsWith('media:served'))
          busy.push(
            `${state.name}: ${line}, ${String(perSecond)} times a second, its first frame long shown`,
          );
      await state.after?.();
    }
  } finally {
    await app.close();
  }
  if (JUDGED) expect(busy, 'what went on with nothing asked of it').toEqual([]);
});

test('what it keeps doing with the operator window out of sight', async () => {
  test.skip(!wanted((name) => name.startsWith('window-')), 'Opt-in: A31_IDLE=1');
  test.setTimeout(600_000);
  // A Drashti with a slide and a hall screen, stopped; then the same one started with nothing watching its pages.
  const { app, userData } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MOTION_AT_START: '',
    DRASHTI_TEST_SOUND_METER: 'off',
  });
  const started = await (async () => {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    return app.evaluate(() => ({
      program: process.execPath,
      env: { ...process.env } as Record<string, string>,
    }));
  })().finally(() => app.close());
  expect(started.env['DRASHTI_USER_DATA_DIR'], 'the same data folder').toBe(userData);
  const alone = await startUnwatched(started.program, started.env);
  try {
    await sleep(LOOK ? 15_000 : 25_000);
    await countMessages(alone.app);
    /** In the operator window's page, by Main. */
    const inPage = (code: string) =>
      alone.app.evaluate(async ({ BrowserWindow }, code) => {
        const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'));
        return (await w?.webContents.executeJavaScript(code)) as unknown;
      }, code);
    const up = await inPage(
      `drashti.library.listPresentations().then((all) => drashti.engine.dispatch({ type: 'goLive', presentationId: all[0].id, slideIndex: 0 })).then((done) => done.ok)`,
    );
    expect(up, 'a slide is live').toBe(true);
    await sleep(1500);
    for (const what of ['shown', 'hidden', 'minimised'] as const) {
      if (ONLY && !ONLY.includes(`window-${what}`)) continue;
      await alone.app.evaluate(({ BrowserWindow }, what) => {
        const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'));
        if (!w) throw new Error('No operator window');
        w.webContents.setBackgroundThrottling(false);
        w.showInactive();
        // A press anywhere: from it LIVE's dot breathes while something is live, as in any service.
        const at = { x: 400, y: 12, button: 'left', clickCount: 1 } as const;
        w.webContents.sendInputEvent({ type: 'mouseDown', ...at });
        w.webContents.sendInputEvent({ type: 'mouseUp', ...at });
        // A quiet test keeps every window drawing; an installed Drashti's operator window may rest (operator-window.ts).
        w.webContents.setBackgroundThrottling(what !== 'shown');
        if (what === 'minimised') w.minimize();
        if (what === 'hidden') w.hide();
      }, what);
      await sleep(LOOK ? 3000 : 10_000);
      const seenAs = await inPage('document.visibilityState');
      const moves = await inPage('document.getAnimations().map((a) => a.playState + " " + a.id)');
      const measured = await leftAlone(alone.app, `window-${what}`, () => Promise.resolve());
      say({ ...measured, seenAs, moves });
      if (what !== 'shown') {
        expect(seenAs, `${what}: the page knows it is out of sight`).toBe('hidden');
        expect(measured.frames['index'] ?? 0, `${what}: it draws nothing`).toBeLessThanOrEqual(STILL_FRAMES);
      }
    }
  } finally {
    await alone.stop();
  }
});
