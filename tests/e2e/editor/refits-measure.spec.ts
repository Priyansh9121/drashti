import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeTestPptx } from '../../../src/main/import/testing/make-pptx';
import { LOWER_THIRD_FONT_CHOICES } from '../../../src/shared/lower-thirds/templates/lower-third-fonts';
import { newStageBox } from '../../../src/shared/stage/stage-layouts';
import {
  closeLibrary,
  closePlaylistIfOpen,
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  outputPages,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * R03 (alpha.27, reports/n-a27-refits.md): what the Lower Thirds studio's faces cost each window as they arrive. Each of
 * Drashti's own windows loads them one at a time once it has drawn (render/letters/studio-fonts.ts), and every drawing that
 * measures or fits its words listened to every font's arrival. Measured, never judged, in the windows that draw those
 * drawings, each first while the faces arrive and then over as long again with none arriving, doing the same, so a
 * window's own work is taken away in the same run (two runs' runners differ too much to compare their times):
 *   M1 the operator window, its library a few dozen imported decks (every thumbnail a deck's own box), opened and
 *      scrolled; its status bar's room for its words throughout;
 *   M2 an audience screen with a deck's slide live;
 *   M3 a stage screen with a layout: a clock and the current slide fitted, a stage message in a box of its own, the
 *      audience picture; then the Standard stage screen with a long message (fitted smaller).
 * Each window records, from its start (an init script): the arrivals and the faces each named; React's components
 * drawn, by name; each `loadingdone` listener's calls, own time and layout reads (by where it was added); long tasks;
 * and frame gaps over 50 ms. Live captions fit only a video's own captions, so they are not in this walk; nor is the
 * stream's page, which needs a stream.
 *
 * Only when asked, so it never slows the suite:
 *   DRASHTI_REFITS=1 node_modules/.bin/playwright test tests/e2e/editor/refits-measure.spec.ts
 * or a CI quick check naming tests/e2e/editor/refits-measure.spec.ts (both OS, repeat=2, keep=1: its JSON is attached).
 */

const asked =
  process.env['DRASHTI_REFITS'] === '1' || (process.env['SPECS'] ?? '').includes('refits-measure.spec.ts');
test.skip(!asked, 'Only when asked: DRASHTI_REFITS=1, or named in a CI quick check');

/** How many decks the library gets, and how many slides each (every one a deck's own text box). */
const DECKS = 48;
const SLIDES = 6;
const SIZE = { width: 1280, height: 800 } as const;
const SCREENS = {
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_EXTRA_DISPLAYS: '1',
  DRASHTI_TEST_DECK_CONVERTER: '1',
};
/** The studio's own families, as a face's family is compared (unquoted, in lower case). */
const STUDIO = LOWER_THIRD_FONT_CHOICES.filter((choice) => choice.bundled === 'studio').flatMap((choice) =>
  choice.families.map((family) => family.toLowerCase()),
);
const LONG_MESSAGE = `Placeholder: ${Array.from({ length: 40 }, (_, i) => ['wait', 'for', 'the', 'next', 'song'][i % 5]).join(' ')}`;

/** Recorded in every window from its start. */
function instrument(studio: string[]): void {
  interface Fiber {
    tag: number;
    flags: number;
    type: unknown;
    alternate: Fiber | null;
    child: Fiber | null;
    sibling: Fiber | null;
  }
  interface Heard {
    calls: number;
    ms: number;
    reads: number;
  }
  const studioFamilies = new Set(studio);
  const m = {
    since: performance.now(),
    arrivals: [] as { at: number; faces: string[]; studio: boolean }[],
    byName: new Map<string, number>(),
    commits: 0,
    long: [] as { at: number; ms: number }[],
    gaps: [] as { at: number; ms: number }[],
    heard: new Map<string, Heard>(),
    reset() {
      m.since = performance.now();
      m.arrivals = [];
      m.byName.clear();
      m.commits = 0;
      m.long = [];
      m.gaps = [];
      m.heard.clear();
    },
  };
  Object.defineProperty(window, '__refits', { value: m, configurable: true });
  const nameOf = (type: unknown): string => {
    if (typeof type === 'function') {
      const f = type as { displayName?: string; name?: string };
      const name = f.displayName ?? f.name ?? '';
      return name === '' ? '(anonymous)' : name;
    }
    if (type && typeof type === 'object') {
      const o = type as { displayName?: string; type?: unknown; render?: unknown };
      if (o.displayName) return o.displayName;
      if (o.type) return nameOf(o.type);
      if (o.render) return nameOf(o.render);
    }
    return '(other)';
  };
  // Function, class, forwardRef and simple memo components: the fibers that run a component's own code.
  const components = new Set([0, 1, 11, 15]);
  const hook = {
    supportsFiber: true,
    isDisabled: false,
    renderers: new Map<number, unknown>(),
    inject(renderer: unknown) {
      const id = hook.renderers.size + 1;
      hook.renderers.set(id, renderer);
      return id;
    },
    onCommitFiberRoot(_id: number, root: { current: Fiber }) {
      m.commits += 1;
      const stack: Fiber[] = [root.current];
      for (let f = stack.pop(); f; f = stack.pop()) {
        const was = f.alternate;
        if (components.has(f.tag) && (!was || (f.flags & 1) === 1)) {
          const name = nameOf(f.type);
          m.byName.set(name, (m.byName.get(name) ?? 0) + 1);
        }
        if (was?.child === f.child) continue;
        for (let c = f.child; c; c = c.sibling) stack.push(c);
      }
    },
    onPostCommitFiberRoot() {
      // Counted at the commit.
    },
    onCommitFiberUnmount() {
      // Not counted.
    },
    checkDCE() {
      // Not checked.
    },
    setStrictMode() {
      // Not followed.
    },
  };
  Object.defineProperty(window, '__REACT_DEVTOOLS_GLOBAL_HOOK__', { value: hook, configurable: true });
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) m.long.push({ at: e.startTime, ms: e.duration });
    }).observe({ type: 'longtask', buffered: true });
  } catch {
    // Not in this Chromium.
  }
  let last = performance.now();
  const frame = (now: number) => {
    if (now - last > 50) m.gaps.push({ at: last, ms: now - last });
    last = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // Layout reads made inside a `loadingdone` listener, counted to it.
  let inside: Heard | null = null;
  const counted = (proto: object, name: string) => {
    const d = Object.getOwnPropertyDescriptor(proto, name);
    // eslint-disable-next-line @typescript-eslint/unbound-method -- the browser's own getter, called on each element
    const read = d?.get;
    if (!read) return;
    Object.defineProperty(proto, name, {
      configurable: true,
      get(this: unknown) {
        if (inside) inside.reads += 1;
        return read.call(this) as unknown;
      },
    });
  };
  for (const name of ['offsetHeight', 'offsetWidth']) counted(HTMLElement.prototype, name);
  for (const name of ['scrollHeight', 'scrollWidth', 'clientHeight', 'clientWidth'])
    counted(Element.prototype, name);
  for (const proto of [Element.prototype, Range.prototype]) {
    const rect = Object.getOwnPropertyDescriptor(proto, 'getBoundingClientRect')?.value as (
      this: unknown,
    ) => DOMRect;
    Object.defineProperty(proto, 'getBoundingClientRect', {
      configurable: true,
      writable: true,
      value(this: unknown) {
        if (inside) inside.reads += 1;
        return rect.call(this);
      },
    });
  }
  const fonts = document.fonts;
  fonts.addEventListener('loadingdone', (e) => {
    const faces = [...e.fontfaces].map((f) => f.family.replace(/^["']|["']$/gu, '').toLowerCase());
    m.arrivals.push({
      at: performance.now(),
      faces,
      studio: faces.length > 0 && faces.every((f) => studioFamilies.has(f)),
    });
  });
  // Every other `loadingdone` listener, wrapped: its calls, its own time and its layout reads, by where it was added.
  const wrapped = new WeakMap<object, EventListener>();
  const add = fonts.addEventListener.bind(fonts);
  const remove = fonts.removeEventListener.bind(fonts);
  const where = () =>
    (new Error().stack ?? '')
      .split('\n')
      .slice(3, 6)
      .map((line) =>
        line
          .trim()
          .replace(/^at /u, '')
          .replace(/\?[^:)]*/gu, ''),
      )
      .join(' < ');
  Object.defineProperty(fonts, 'addEventListener', {
    configurable: true,
    value(
      type: string,
      fn: EventListenerOrEventListenerObject | null,
      options?: AddEventListenerOptions | boolean,
    ) {
      // No listener: nothing added, as the browser does.
      if (!fn) return;
      if (type !== 'loadingdone' || typeof fn !== 'function') {
        add(type, fn, options);
        return;
      }
      const key = where();
      const wrapper: EventListener = (e) => {
        const heard = m.heard.get(key) ?? { calls: 0, ms: 0, reads: 0 };
        m.heard.set(key, heard);
        heard.calls += 1;
        const was = inside;
        inside = heard;
        const t0 = performance.now();
        try {
          fn.call(fonts, e);
        } finally {
          heard.ms += performance.now() - t0;
          inside = was;
        }
      };
      wrapped.set(fn, wrapper);
      add(type, wrapper, options);
    },
  });
  Object.defineProperty(fonts, 'removeEventListener', {
    configurable: true,
    value(
      type: string,
      fn: EventListenerOrEventListenerObject | null,
      options?: EventListenerOptions | boolean,
    ) {
      if (!fn) return;
      const wrapper = typeof fn === 'function' ? wrapped.get(fn) : undefined;
      remove(type, wrapper ?? fn, options);
    },
  });
}

interface Recorded {
  ms: number;
  arrivals: number;
  studioArrivals: number;
  commits: number;
  drawn: Record<string, number>;
  long: number[];
  gaps: number[];
  heard: Record<string, { calls: number; ms: number; reads: number }>;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/** What a window recorded since its start or its last reset. */
function recorded(page: Page): Promise<Recorded> {
  return page.evaluate(() => {
    const m = (
      window as unknown as {
        __refits: {
          since: number;
          arrivals: { studio: boolean }[];
          byName: Map<string, number>;
          commits: number;
          long: { at: number; ms: number }[];
          gaps: { at: number; ms: number }[];
          heard: Map<string, { calls: number; ms: number; reads: number }>;
        };
      }
    ).__refits;
    const inWindow = (at: number) => at >= m.since;
    return {
      ms: performance.now() - m.since,
      arrivals: m.arrivals.length,
      studioArrivals: m.arrivals.filter((a) => a.studio).length,
      commits: m.commits,
      drawn: Object.fromEntries(m.byName),
      long: m.long.filter((l) => inWindow(l.at)).map((l) => l.ms),
      gaps: m.gaps.filter((g) => inWindow(g.at)).map((g) => g.ms),
      heard: Object.fromEntries(m.heard),
    };
  });
}

/** The studio's faces have all come: one has, and none for 3 s (60 s at most). */
async function facesIn(page: Page): Promise<void> {
  let seen = -1;
  let still = 0;
  for (let i = 0; i < 120 && still < 6; i++) {
    const now = await page.evaluate(() => {
      const m = (window as unknown as { __refits: { arrivals: { studio: boolean }[] } }).__refits;
      return m.arrivals.filter((a) => a.studio).length;
    });
    still = now > 0 && now === seen ? still + 1 : 0;
    seen = now;
    await letTimePass(
      page,
      500,
      'the faces come one at a time: their count unchanged for 3 s is all of them',
    );
  }
}

/** A window's work while the faces arrive, less its work over as long again with none arriving. */
function report(name: string, arriving: Recorded, quiet: Recorded): Record<string, unknown> {
  const drawn: Record<string, number> = {};
  for (const [component, n] of Object.entries(arriving.drawn)) {
    const more = n - (quiet.drawn[component] ?? 0);
    if (more > 0) drawn[component] = more;
  }
  const top = Object.entries(drawn)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12);
  const heard = Object.entries(arriving.heard)
    .map(([where, h]) => ({ where, calls: h.calls, ms: r1(h.ms), reads: h.reads }))
    .sort((a, b) => b.ms - a.ms);
  const line = {
    scenario: name,
    arrivingMs: Math.round(arriving.ms),
    quietMs: Math.round(quiet.ms),
    arrivals: arriving.arrivals,
    studioArrivals: arriving.studioArrivals,
    commits: `${String(arriving.commits)} vs ${String(quiet.commits)}`,
    drawnMore: Object.values(drawn).reduce((a, b) => a + b, 0),
    topDrawnMore: top.map(([c, n]) => `${c} ×${String(n)}`).join(', '),
    longTasks: `${arriving.long.map((ms) => String(Math.round(ms))).join('/') || '-'} vs ${quiet.long.map((ms) => String(Math.round(ms))).join('/') || '-'}`,
    gapsOver50: `${arriving.gaps.map((ms) => String(Math.round(ms))).join('/') || '-'} vs ${quiet.gaps.map((ms) => String(Math.round(ms))).join('/') || '-'}`,
    listeners: heard,
  };
  console.log(`REFITS ${JSON.stringify(line)}`);
  return line;
}

async function outputWith(app: ElectronApplication, role: string): Promise<Page> {
  let found: Page | undefined;
  await expect
    .poll(async () => {
      for (const p of outputPages(app))
        if ((await p.getByTestId('output-root').getAttribute('data-role')) === role) found = p;
      return found !== undefined;
    })
    .toBe(true);
  if (!found) throw new Error(`No ${role} output is open`);
  return found;
}

/** A window loaded again, its show drawn, the faces arriving; then the same with none: both recorded. */
async function measure(
  name: string,
  page: Page,
  ready: () => Promise<void>,
  doing: () => Promise<void>,
  results: Record<string, unknown>[],
): Promise<void> {
  try {
    await page.reload();
    await ready();
    await doing();
    await facesIn(page);
    const arriving = await recorded(page);
    await page.evaluate(() => {
      (window as unknown as { __refits: { reset(): void } }).__refits.reset();
    });
    await doing();
    const left = arriving.ms - (await recorded(page)).ms;
    if (left > 0)
      await letTimePass(page, Math.round(left), 'the window with no face arriving, as long as the one with');
    results.push(report(name, arriving, await recorded(page)));
  } catch (error) {
    console.log(`REFITS-MISSED ${name}: ${error instanceof Error ? error.message : String(error)}`);
    results.push({ scenario: name, missed: error instanceof Error ? error.message : String(error) });
  }
}

test('the studio’s faces arriving in the operator window, an audience screen and a stage screen: measured', async () => {
  test.setTimeout(30 * 60_000);
  const { app } = await launchApp(SCREENS);
  const results: Record<string, unknown>[] = [];
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, SIZE);
    await closePlaylistIfOpen(win);

    // A library of imported decks: each slide's words a deck's own box (sourceShapeId, its paragraphs).
    const dir = mkdtempSync(join(tmpdir(), 'drashti-e2e-refits-'));
    const files = Array.from({ length: DECKS }, (_, d) => {
      const file = join(dir, `Placeholder deck ${String(d + 1).padStart(2, '0')}.pptx`);
      writeFileSync(
        file,
        makeTestPptx(
          Array.from({ length: SLIDES }, (_, s) => ({
            color: ['204060', '305020', '503020'][s % 3] ?? '204060',
            text: `Placeholder deck ${String(d + 1)} slide ${String(s + 1)}`,
            font: s % 2 === 0 ? 'Arial' : 'Calibri',
          })),
        ),
      );
      return file;
    });
    const ids = await importAndGetIds(win, files);
    expect(ids.filter((id) => id !== '')).toHaveLength(DECKS);

    // The screens: the hall's on the first display, a stage screen on the second; a deck's slide live.
    await setUpScreen(win, 'Main Hall', 0);
    await setUpScreen(win, 'Stage one', 1);
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const group = (await d.screens.get()).groups.find((g) => g.name === 'Stage one');
      const set = await d.screens.setGroupRole(group?.id ?? '', 'stage');
      if (!set.ok) throw new Error(set.message);
    });
    await win.evaluate(
      (id) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'goLive',
          presentationId: id,
          slideIndex: 0,
        }),
      ids[0] ?? '',
    );
    const hall = await outputWith(app, 'audience');
    const stage = await outputWith(app, 'stage');
    await app.context().addInitScript(instrument, STUDIO);

    // M1: the operator window, its library opened and scrolled.
    const library = async () => {
      await openLibrary(win);
      const list = win.getByTestId('library-sheet').getByTestId('presentation-list');
      await list.hover();
      for (let i = 0; i < 20; i++) await win.mouse.wheel(0, 600);
      for (let i = 0; i < 20; i++) await win.mouse.wheel(0, -600);
      await closeLibrary(win);
    };
    await measure(
      'M1 operator, deck library opened and scrolled',
      win,
      async () => {
        await operatorReady(win);
        await sizeOperatorWindow(app, win, SIZE);
        await closePlaylistIfOpen(win);
      },
      library,
      results,
    );

    // M2: the audience screen, a deck's slide live.
    const shown = (page: Page) => async () => {
      await expect(page.getByTestId('output-root')).toBeVisible({ timeout: 30_000 });
    };
    await measure(
      'M2 audience screen, a deck slide live',
      hall,
      shown(hall),
      () => Promise.resolve(),
      results,
    );

    // M3: the stage screen, a layout of fitted boxes and a stage message in a box of its own.
    await openSection(win, 'stage');
    const panel = win.getByTestId('stage-message-control');
    const layout = await win.evaluate(
      async (boxes) => {
        const saved = await (globalThis as PageGlobals).drashti.stageLayouts.save(null, {
          name: 'Placeholder fitted boxes',
          background: '#000000',
          boxes,
        });
        if (!saved.ok) throw new Error(saved.message);
        return saved.id;
      },
      [
        { ...newStageBox('clock', 'clock'), frame: { x: 40, y: 40, width: 600, height: 160 } },
        { ...newStageBox('current', 'current'), frame: { x: 40, y: 240, width: 1100, height: 600 } },
        { ...newStageBox('stageMessage', 'message'), frame: { x: 1180, y: 40, width: 700, height: 300 } },
        { ...newStageBox('audience', 'audience'), frame: { x: 1180, y: 380, width: 700, height: 394 } },
      ],
    );
    await panel.getByTestId('stage-layout-choice').selectOption(layout);
    await win.evaluate(
      (text) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'setStageMessage',
          text,
          size: 'standard',
        }),
      LONG_MESSAGE,
    );
    await measure(
      'M3 stage screen, a layout of fitted boxes and a message',
      stage,
      shown(stage),
      () => Promise.resolve(),
      results,
    );

    // M3b: the Standard stage screen, the long message fitted smaller.
    await panel.getByTestId('stage-layout-choice').selectOption('standard');
    await win.evaluate(
      (text) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'setStageMessage', text, size: 'huge' }),
      LONG_MESSAGE,
    );
    await measure(
      'M3b Standard stage screen, a long message fitted',
      stage,
      shown(stage),
      () => Promise.resolve(),
      results,
    );
  } finally {
    await test.info().attach('refits-measure.json', {
      body: Buffer.from(JSON.stringify(results, null, 2)),
      contentType: 'application/json',
    });
    await app.close();
  }
});
