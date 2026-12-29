import { expect, test, type CDPSession, type ElectronApplication, type Page } from '@playwright/test';
import type { Rectangle } from 'electron';
import { appendFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { oldComputer } from '../helpers/old-computer';
import { chooseView, type ViewLayout } from '../helpers/seeing/playlist-view';
import { engineState, goLive, makeSlides } from '../helpers/shows/placeholder-slides';

/*
 * The operator window made larger and smaller, minimised and brought back (alpha.33; the owner, 29 Dec 2026: "in
 * minimize and maximize in old mac like the intel mac, it shivers"). An Intel Mac asks the page for a whole new picture
 * at every step of the system's own movement, so what counts is what each step costs, and that nothing of ours moves the
 * window meanwhile. At the owner's iMac's window: 2048 × 1152 at two pixels to a point (A31_SIZE), on the slowed
 * computers of slow-computers.strict.ts (A31_COMPUTERS), nothing live and with a show.
 *
 * One line for each movement, in the output and in A31_OUT (minmax.jsonl):
 *   unasked   places and sizes the window took that nobody asked for, or went back to: a shiver
 *   ours      times Main itself placed or sized the window meanwhile
 *   lost      time in frames over 25 ms, frame the longest, task the longest piece of work (ms)
 *   layouts, styles, script: the page's work, each step's share; canvases: drawing buffers made anew, each step
 *   flips     parts of the page that grew and shrank again within one movement in one direction
 *   behind    frames drawn with a slide's picture, or LIVE's, not yet as large as its box, and by how much at most (px)
 * With a playlist of A31_ROWS presentations of 12 slides open (60), in the view A31_VIEW says (grid).
 * A31_PROFILE=1 says where the time went, too.
 *
 * Quiet, the system's zoom, the Dock and full screen are played: the same sizes, one each 16 ms, and the same events. The
 * real ones, and what the graphics chip makes of them, only a real Mac with its windows in sight shows.
 */
const CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled', DRASHTI_TEST_BRISK: '1' };
const COMPUTERS: Readonly<Record<string, { pc: string; env: Record<string, string> }>> = {
  imac2019: { pc: 'cdp4', env: CHIP },
  mac2015: { pc: 'cdp6', env: { ...CHIP, DRASHTI_TEST_PERFORMANCE: 'light' } },
  this: { pc: '', env: CHIP },
};
const wanted = (process.env['A31_COMPUTERS'] ?? 'imac2019,mac2015').split(',');
const [WIDE = 2048, HIGH = 1152] = (process.env['A31_SIZE'] ?? '2048x1152').split('x').map(Number);
const OUT = process.env['A31_OUT'];
const PROFILE = process.env['A31_PROFILE'] === '1';
const JUDGED = process.env['A31_JUDGE'] !== '0';
const ROWS = Number(process.env['A31_ROWS'] ?? '60');
const VIEW = (process.env['A31_VIEW'] ?? 'grid') as ViewLayout;

const SMALL: Rectangle = { x: 60, y: 60, width: 1440, height: 900 };
const LARGE: Rectangle = { x: 0, y: 25, width: WIDE, height: HIGH - 25 };
const WHOLE: Rectangle = { x: 0, y: 0, width: WIDE, height: HIGH };
/** The sizes between two, as the system's own movement goes through them: slow, quick, slow. */
const between = (from: Rectangle, to: Rectangle, steps = 15): Rectangle[] =>
  Array.from({ length: steps }, (_, i) => {
    const part = (1 - Math.cos((Math.PI * (i + 1)) / steps)) / 2;
    const at = (key: keyof Rectangle) => Math.round(from[key] + (to[key] - from[key]) * part);
    return { x: at('x'), y: at('y'), width: at('width'), height: at('height') };
  });

type MainWatch = typeof globalThis & {
  minmax33?: { ours: number; seen: Rectangle[]; given: Rectangle[]; asking: boolean };
};
type PageWatch = typeof globalThis & {
  minmax33?: {
    on: boolean;
    frames: number[];
    tasks: number[];
    canvases: number;
    behind: number;
    behindBy: number;
    sizes: Map<string, number[]>;
  };
};

/** Main writes down every place the window takes, and every time its own code asks for one. */
const watchMain = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'));
    if (!w) throw new Error('no operator window');
    const seen: NonNullable<MainWatch['minmax33']> = { ours: 0, seen: [], given: [], asking: false };
    (globalThis as MainWatch).minmax33 = seen;
    w.setMinimumSize(200, 200);
    const calls = [
      'setBounds',
      'setSize',
      'setPosition',
      'setContentSize',
      'setContentBounds',
      'setMinimumSize',
      'setBackgroundColor',
      'moveTop',
    ] as const;
    for (const name of calls) {
      const real = (w[name] as (...a: unknown[]) => unknown).bind(w);
      Object.assign(w, {
        [name]: (...a: unknown[]) => {
          if (!seen.asking) seen.ours++;
          return real(...a);
        },
      });
    }
    const took = () => {
      seen.seen.push(w.getBounds());
    };
    w.on('resize', took);
    w.on('move', took);
  });

/** The window through these places, one each 16 ms as the system's movement does; then `after`'s event as macOS says it. */
const drive = (app: ElectronApplication, places: Rectangle[], after?: string) =>
  app.evaluate(
    async ({ BrowserWindow }, { places, after }) => {
      // On Main's own turn: no timer is started in the middle of its work (e2e-main-evaluate.test.ts).
      await new Promise<void>((resolve) => setImmediate(resolve));
      const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'));
      const watch = (globalThis as MainWatch).minmax33;
      if (!w || !watch) throw new Error('no operator window');
      watch.ours = 0;
      watch.seen = [];
      watch.given = [];
      for (const place of places) {
        watch.asking = true;
        w.setBounds(place);
        // As large as this Mac's own display lets it be.
        watch.given.push(w.getBounds());
        watch.asking = false;
        // eslint-disable-next-line no-restricted-syntax -- the system's own pace: a size each frame, whatever the page does
        await new Promise((next) => setTimeout(next, 16));
      }
      if (after) w.emit(after);
    },
    { places, after },
  );
const drove = (app: ElectronApplication) =>
  app.evaluate(() => {
    const watch = (globalThis as MainWatch).minmax33;
    return { ours: watch?.ours ?? -1, seen: watch?.seen ?? [], given: watch?.given ?? [] };
  });

const watchPage = (win: Page) =>
  win.evaluate(() => {
    const seen: NonNullable<PageWatch['minmax33']> = {
      on: true,
      frames: [],
      tasks: [],
      canvases: 0,
      behind: 0,
      behindBy: 0,
      sizes: new Map(),
    };
    (globalThis as PageWatch).minmax33 = seen;
    new PerformanceObserver((list, own) => {
      if (!seen.on) own.disconnect();
      else for (const entry of list.getEntries()) seen.tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
    for (const key of ['width', 'height'] as const) {
      const own = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, key) ?? {};
      const g = globalThis as { minmax33Canvas?: Record<string, PropertyDescriptor> };
      g.minmax33Canvas ??= {};
      const real = (g.minmax33Canvas[key] ??= own);
      Object.defineProperty(HTMLCanvasElement.prototype, key, {
        ...real,
        set(this: HTMLCanvasElement, value: number) {
          if (seen.on) seen.canvases++;
          real.set?.call(this, value);
        },
      });
    }
    // The parts whose place in the window is laid out by what the page measures.
    const parts = document.querySelectorAll(
      '[data-testid="arrangement-grid"], [data-arrangement-slot], [data-zone], header, [data-testid="live-scroll"], [data-live-block], [data-live-lower], [data-testid="column-left"], [data-testid="column-middle"]',
    );
    const names = new Map(
      [...parts].map((el, i) => [
        el,
        `${String(i)} ${el.getAttribute('data-testid') ?? el.getAttribute('data-arrangement-slot') ?? el.getAttribute('data-zone') ?? el.localName}`,
      ]),
    );
    const sizes = new ResizeObserver((entries, own) => {
      if (!seen.on) {
        own.disconnect();
        return;
      }
      for (const { target, contentRect } of entries)
        for (const [side, px] of [
          ['w', contentRect.width],
          ['h', contentRect.height],
        ] as const) {
          const key = `${names.get(target) ?? '?'} ${side}`;
          seen.sizes.set(key, [...(seen.sizes.get(key) ?? []), Math.round(px)]);
        }
    });
    for (const el of parts) sizes.observe(el);
    // Heard after the page's own watchers, which are older, and before the frame is drawn: what it finds is drawn.
    const pictures = [...document.querySelectorAll<HTMLElement>('[data-box]')]
      .filter((el) => {
        const { top, bottom, width } = el.getBoundingClientRect();
        return width > 0 && top < innerHeight && bottom > 0 && !el.parentElement?.closest('[data-box]');
      })
      .slice(0, 40);
    const drawn = new ResizeObserver((entries, own) => {
      if (!seen.on) {
        own.disconnect();
        return;
      }
      let by = 0;
      for (const { target } of entries) {
        const box = target.getBoundingClientRect();
        const picture = target.firstElementChild?.getBoundingClientRect();
        if (picture)
          by = Math.max(
            by,
            Math.min(Math.abs(picture.width - box.width), Math.abs(picture.height - box.height)),
          );
      }
      if (by <= 1.5) return;
      seen.behind++;
      seen.behindBy = Math.max(seen.behindBy, by);
    });
    for (const el of pictures) drawn.observe(el);
    let last = 0;
    const step = (at: number) => {
      if (!seen.on) return;
      if (last > 0) seen.frames.push(at - last);
      last = at;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
const readPage = (win: Page) =>
  win.evaluate(() => {
    const seen = (globalThis as PageWatch).minmax33;
    if (!seen) throw new Error('nothing was watched');
    seen.on = false;
    const most = (of: number[]) => Math.round(Math.max(0, ...of));
    const flips: string[] = [];
    for (const [key, list] of seen.sizes) {
      let turned = 0;
      let way = 0;
      for (let i = 1; i < list.length; i++) {
        const by = (list[i] ?? 0) - (list[i - 1] ?? 0);
        if (Math.abs(by) < 2) continue;
        if (way !== 0 && Math.sign(by) !== way) turned++;
        way = Math.sign(by);
      }
      if (turned > 0) flips.push(`${key} ${list.join(',')}`.slice(0, 220));
    }
    return {
      frames: seen.frames.length,
      frame: most(seen.frames),
      lost: Math.round(seen.frames.reduce((sum, ms) => sum + (ms > 25 ? ms - 16.7 : 0), 0)),
      task: most(seen.tasks),
      tasks: Math.round(seen.tasks.reduce((sum, ms) => sum + ms, 0)),
      canvases: seen.canvases,
      behind: seen.behind,
      behindBy: Math.round(seen.behindBy),
      flips,
    };
  });

/** The page's own counts of its work until now. */
async function work(cdp: CDPSession): Promise<Record<string, number>> {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
}

interface ProfileNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number };
  children?: number[];
}
/** Where a movement's time went: the page's own code, and what the browser did for it. */
async function whereTo(
  cdp: CDPSession,
  app: ElectronApplication,
  go: () => Promise<void>,
): Promise<string[]> {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start');
  await app.evaluate(({ contentTracing }) =>
    contentTracing.startRecording({
      included_categories: [
        'devtools.timeline',
        'disabled-by-default-devtools.timeline',
        'disabled-by-default-devtools.timeline.invalidationTracking',
        'blink',
        'blink_style',
        'cc',
        'viz',
        'gpu',
        '__metadata',
      ],
      excluded_categories: ['*'],
    }),
  );
  await go();
  const file = join(tmpdir(), `drashti-minmax-${String(process.pid)}.json`);
  await app.evaluate(({ contentTracing }, to) => contentTracing.stopRecording(to), file);
  const { profile } = await cdp.send('Profiler.stop');
  const nodes = new Map((profile.nodes as ProfileNode[]).map((n) => [n.id, n]));
  const parents = new Map<number, number>();
  for (const n of nodes.values()) for (const child of n.children ?? []) parents.set(child, n.id);
  const own = new Map<string, number>();
  const whole = new Map<string, number>();
  const say = (n: ProfileNode) =>
    `${n.callFrame.functionName || '(anonymous)'} ${n.callFrame.url.split('/').at(-1) ?? ''}:${String(n.callFrame.lineNumber + 1)}:${String(n.callFrame.columnNumber + 1)}`;
  (profile.samples ?? []).forEach((id, i) => {
    const ms = (profile.timeDeltas?.[i] ?? 0) / 1000;
    const met = new Set<string>();
    for (let at: number | undefined = id; at !== undefined; at = parents.get(at)) {
      const node = nodes.get(at);
      if (!node) break;
      const name = say(node);
      if (at === id) own.set(name, (own.get(name) ?? 0) + ms);
      if (!met.has(name)) whole.set(name, (whole.get(name) ?? 0) + ms);
      met.add(name);
    }
  });
  const top = (of: Map<string, number>, n: number) =>
    [...of]
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([name, ms]) => `${ms.toFixed(0)} ms ${name}`);
  const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as {
    traceEvents: {
      name: string;
      ph: string;
      dur?: number;
      pid: number;
      tid: number;
      args: Record<string, unknown>;
    }[];
  };
  rmSync(file);
  const threads = new Map(
    traceEvents
      .filter((e) => e.name === 'thread_name')
      .map((e) => [`${String(e.pid)}/${String(e.tid)}`, String(e.args['name'])]),
  );
  const traced = new Map<string, number>();
  /** Why parts of the page were styled or laid out anew, and how many parts at each. */
  const why = new Map<string, number>();
  let styled = 0;
  const stylings: string[] = [];
  for (const e of traceEvents) {
    const data = (e.args['data'] ?? e.args['beginData'] ?? {}) as Record<string, unknown>;
    if (e.name.endsWith('InvalidationTracking')) {
      const key = [e.name, data['reason'], data['extraData'], data['nodeName']]
        .map(String)
        .join(' | ')
        .slice(0, 170);
      why.set(key, (why.get(key) ?? 0) + 1);
    }
    if (e.name === 'UpdateLayoutTree') {
      const parts = Number(e.args['elementCount'] ?? 0);
      styled += parts;
      stylings.push(`${((e.dur ?? 0) / 1000).toFixed(0)} ms for ${String(parts)}`);
    }
    if (e.ph !== 'X') continue;
    const key = `${e.name} [${threads.get(`${String(e.pid)}/${String(e.tid)}`) ?? '?'}]`;
    traced.set(key, (traced.get(key) ?? 0) + (e.dur ?? 0) / 1000);
  }
  return [
    '  own time:',
    ...top(own, 22),
    '  with what it called:',
    ...top(whole, 45),
    `  parts styled anew: ${String(styled)}, and why:`,
    `  ${stylings.slice(0, 60).join(', ')}`,
    ...[...why]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40)
      .map(([name, n]) => `${String(n)} ${name}`),
    '  the browser:',
    ...top(traced, 45),
  ];
}

for (const name of wanted) {
  const computer = COMPUTERS[name];
  if (!computer) throw new Error(`A31_COMPUTERS: no “${name}”`);
  test(`the window made larger, smaller, minimised and brought back on ${name}`, async () => {
    test.setTimeout(400_000);
    const old = oldComputer(computer.pc);
    let app: ElectronApplication | null = null;
    const wrong: string[] = [];
    try {
      ({ app } = await launchApp(
        {
          DRASHTI_WINDOWED_OUTPUTS: '1',
          DRASHTI_TEST_MOTION_AT_START: 'lively',
          ...old.env,
          ...computer.env,
        },
        undefined,
        {},
        ['--force-device-scale-factor=2', ...old.args],
      ));
      const running = app;
      const win = await operatorPage(running);
      await operatorReady(win);
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      await setUpScreen(win, 'Main Hall', 0);
      await outputReady(await outputPage(running));
      const deck = await makeSlides(
        win,
        'Placeholder slides',
        Array.from({ length: 12 }, (_, i) => ({ words: `Placeholder words ${String(i + 1)}` })),
        { kind: 'dissolve', durationMs: 300 },
      );
      if (ROWS > 0) {
        await win.evaluate(
          async ({ deck, rows }) => {
            const { playlists } = (globalThis as PageGlobals).drashti;
            const made = await playlists.create('Placeholder long sabha', null, false);
            if (!made.ok) throw new Error(made.message);
            const added = await playlists.addItems(
              made.ids[0] ?? '',
              null,
              Array.from({ length: rows }, () => ({ kind: 'presentation' as const, presentationId: deck })),
            );
            if (!added.ok) throw new Error(added.message);
          },
          { deck, rows: ROWS },
        );
        await win
          .getByTestId('playlist-tree')
          .getByTestId('playlist-node')
          .filter({ hasText: 'Placeholder long sabha' })
          .click();
        await expect(win.locator('[data-item-row]')).toHaveCount(ROWS);
        if (VIEW !== 'list') await chooseView(win.getByTestId('open-playlist'), VIEW);
        await expect.poll(() => win.getByTestId('slide-thumb').count(), { timeout: 60_000 }).toBe(ROWS * 12);
      }
      await watchMain(running);
      await drive(running, [SMALL]);
      await letTimePass(win, 10_000, 'the start is over');
      await old.slow(running);
      const cdp = await running.context().newCDPSession(win);
      await cdp.send('Performance.enable');

      /** Out of sight as in the Dock, or in sight again: a quiet window draws on unless it is told it may rest. */
      const sight = (up: boolean) =>
        running.evaluate(({ BrowserWindow }, up) => {
          const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'));
          if (!w) throw new Error('no operator window');
          if (!up) w.webContents.setBackgroundThrottling(true);
          if (up) w.showInactive();
          else w.hide();
          if (up) w.webContents.setBackgroundThrottling(false);
        }, up);
      const act = async (what: string, places: Rectangle[], after?: string, ms = 1200) => {
        await watchPage(win);
        await letTimePass(win, 100, 'the watch is on');
        const before = await work(cdp);
        const go = async () => {
          if (after === 'restore') await sight(true);
          await drive(running, places, after);
          await letTimePass(win, ms, 'what it began');
        };
        const where = PROFILE ? await whereTo(cdp, running, go) : (await go(), []);
        const done = await work(cdp);
        const { ours, seen, given } = await drove(running);
        const page = await readPage(win);
        const same = (a: Rectangle | undefined, b: Rectangle) =>
          a?.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
        // Every place it took is one that was asked for, in the order they were.
        let at = 0;
        let unasked = 0;
        for (const took of seen) {
          const next = given.findIndex((place, i) => i >= at && same(took, place));
          if (next < 0) unasked++;
          else at = next;
        }
        const by = (key: string) => (done[key] ?? 0) - (before[key] ?? 0);
        const steps = Math.max(1, places.length);
        const line = {
          build: process.env['A31_BUILD'] ?? 'this',
          computer: name,
          what,
          steps,
          unasked,
          ours,
          ...page,
          layouts: Number((by('LayoutCount') / steps).toFixed(1)),
          styles: Number((by('RecalcStyleCount') / steps).toFixed(1)),
          layoutMs: Math.round(by('LayoutDuration') * 1000),
          styleMs: Math.round(by('RecalcStyleDuration') * 1000),
          scriptMs: Math.round(by('ScriptDuration') * 1000),
          workMs: Math.round(by('TaskDuration') * 1000),
        };
        console.log(JSON.stringify(line));
        if (where.length > 0) console.log(where.map((l) => `    ${l}`).join('\n'));
        if (OUT) {
          appendFileSync(join(OUT, 'minmax.jsonl'), `${JSON.stringify(line)}\n`);
          if (where.length > 0)
            writeFileSync(join(OUT, `${name}-${what.replace(/\W+/gu, '-')}.txt`), where.join('\n'));
        }
        if (unasked > 0) wrong.push(`${what}: ${String(unasked)} places nobody asked for`);
        if (ours > 0) wrong.push(`${what}: Main moved the window ${String(ours)} times`);
      };
      const reached = (size: Rectangle) => expect.poll(() => win.evaluate(() => innerWidth)).toBe(size.width);

      const round = async (show: string) => {
        await act(`zoom, ${show}`, between(SMALL, LARGE), 'maximize');
        await reached(LARGE);
        await act(`unzoom, ${show}`, between(LARGE, SMALL), 'unmaximize');
        await reached(SMALL);
        await act(`into full screen, ${show}`, between(SMALL, WHOLE), 'enter-full-screen');
        await reached(WHOLE);
        await act(`out of full screen, ${show}`, between(WHOLE, SMALL), 'leave-full-screen');
        await act(
          `dragged through sizes, ${show}`,
          [
            ...between(SMALL, { ...SMALL, width: 1024, height: 640 }, 40),
            ...between({ ...SMALL, width: 1024, height: 640 }, LARGE, 60),
            ...between(LARGE, SMALL, 20),
          ],
          undefined,
        );
        await act(`minimised, ${show}`, [], 'minimize');
        await sight(false);
        await letTimePass(await outputPage(running), 4000, 'it lies in the Dock');
        await act(`brought back, ${show}`, [], 'restore', 2000);
      };
      await round('nothing live');
      await goLive(win, deck, 0);
      await letTimePass(win, 1500, 'the first slide is up');
      await round('a show');
      expect((await engineState(win)).layers.slide?.slideIndex, 'the show stood still').toBe(0);
      if (JUDGED) expect(wrong, `on ${name}`).toEqual([]);
    } finally {
      await app?.close();
      await old.end();
    }
  });
}

/** The operator window's place, whether it fills its display, and the sizes its page has been drawn at. */
const placeOf = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow, screen }) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'));
    if (!w) throw new Error('no operator window');
    return { at: w.getBounds(), filled: w.isMaximized(), room: screen.getPrimaryDisplay().workArea };
  });

/** The system's own zoom and back, from a small window: how many sizes it took on the way, and how long Main stood. */
async function zoomed(env: Record<string, string>) {
  const { app } = await launchApp(env);
  try {
    await operatorReady(await operatorPage(app));
    const zoom = (how: 'maximize' | 'unmaximize') =>
      app.evaluate(async ({ BrowserWindow }, how) => {
        // On Main's own turn, as in drive().
        await new Promise<void>((resolve) => setImmediate(resolve));
        const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'));
        if (!w) throw new Error('no operator window');
        if (how === 'maximize') w.setBounds({ x: 60, y: 60, width: 1024, height: 640 });
        const sizes = new Set<string>();
        const took = () => sizes.add(JSON.stringify(w.getSize()));
        w.on('resize', took);
        const from = performance.now();
        w[how]();
        const held = Math.round(performance.now() - from);
        // eslint-disable-next-line no-restricted-syntax -- longer than macOS's own movement takes
        await new Promise((over) => setTimeout(over, 1000));
        w.off('resize', took);
        return { sizes: sizes.size, held };
      }, how);
    const there = await zoom('maximize');
    const back = await zoom('unmaximize');
    console.log(JSON.stringify({ build: process.env['A31_BUILD'] ?? 'this', env, there, back }));
    return [there.sizes, back.sizes];
  } finally {
    await app.close();
  }
}

test('the system’s own zoom: an Intel Mac’s window takes its new size at once, an Apple one’s keeps macOS’s movement', async () => {
  test.skip(process.platform !== 'darwin', 'a Mac’s own movement of a window');
  expect(await zoomed({ ...CHIP }), 'sizes there and back, on an Intel Mac').toEqual([1, 1]);
  test.skip(process.arch !== 'arm64', 'this Mac is an Intel one');
  for (const sizes of await zoomed({ DRASHTI_TEST_GPU_COMPOSITING: 'enabled' }))
    expect(sizes, 'sizes on the way, on an Apple Mac').toBeGreaterThan(2);
});

test('closed as it filled its display, the window comes back filling it, and can go back to a size of its own', async () => {
  const first = await launchApp();
  let { app } = first;
  try {
    await operatorReady(await operatorPage(app));
    const small = await placeOf(app);
    expect(small.filled).toBe(false);
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((b) => b.webContents.getURL().includes('index.html'))
        ?.maximize();
    });
    await expect.poll(async () => (await placeOf(app)).filled).toBe(true);
    const large = await placeOf(app);
    await app.close();
    ({ app } = await launchApp({}, first.userData));
    const win = await operatorPage(app);
    // The first size its page has is the one it keeps: nothing is laid out for a small window first.
    const began = await win.evaluate(() => innerWidth);
    await operatorReady(win);
    const again = await placeOf(app);
    console.log(JSON.stringify({ small, large, began, again }));
    expect(again.filled).toBe(true);
    expect(again.at).toEqual(large.at);
    expect(began).toBe(again.at.width);
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((b) => b.webContents.getURL().includes('index.html'))
        ?.unmaximize();
    });
    await expect.poll(async () => (await placeOf(app)).at.width).toBe(small.at.width);
    await app.close();
    ({ app } = await launchApp({}, first.userData));
    await operatorReady(await operatorPage(app));
    expect((await placeOf(app)).filled, 'closed small, it fills its display').toBe(false);
  } finally {
    await app.close();
  }
});
