import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { Transition, TransitionKind } from '../../../src/shared/slides/model';
import designs from '../every-colour/a31-lower-thirds.json';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  windowShowing,
  type PageGlobals,
} from '../helpers/helpers';
import { dispatch, streamWatched } from '../helpers/seeing/hall-looks';
import {
  changeOver,
  engineState,
  goLive,
  holdClock,
  makeSlides,
  setTransition,
} from '../helpers/shows/placeholder-slides';

/*
 * alpha.33's hard tests of lower thirds and slide changes, on a real hall screen and the stream's page:
 *   mended   words mended while they are up over the stream's camera: what goes at Next is what was up, in every frame
 *   twice    a change the chip draws takes its pictures again part-way: its last one never stands over the words
 *   chip     the graphics process stops while a lower third with a story of its own stands, and in the middle of slide
 *            changes: the words keep a ground, a slide is there, and the next ones come; after two stops too
 *   storm    many quick presses through every change the chip draws, with names taken over one another: what stays drawn
 *            and held afterwards is no more than before it, and the last press is what the hall shows
 * Placeholder content only. A31_ONLY=CL,LG-02 takes the lower thirds whose names begin so.
 */
const only = process.env['A31_ONLY']?.split(',');
const FILMS = designs.filter(
  ({ id }) => /^(?:LG|CL)-/u.test(id) && (!only || only.some((one) => id.startsWith(one))),
);
const CUT: Transition = { kind: 'cut', durationMs: 0 };
const LONG = [
  'શ્રી પ્લેસહોલ્ડર નામ Placeholder Longfirstname प्लेसहोल्डर Verylongfamilyname',
  'Placeholder role',
  'role',
];

const film = (
  id: string,
  style: string,
  lines: readonly string[] = ['Placeholder name', 'Placeholder role', ''],
) => ({
  type: 'showLowerThird',
  lowerThird: {
    id,
    lines,
    look: {
      text: '#ffffff',
      band: '#101828',
      bandOpacity: 1,
      font: 'Noto Sans',
      weight: 700,
      size: 5,
      align: 'left',
      bottom: 8,
      style,
    },
    where: 'both',
    animation: 'slide-left-steady',
  },
});

interface Up {
  app: ElectronApplication;
  win: Page;
  hall: Page;
}
async function up(env: Record<string, string> = {}): Promise<Up> {
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    ...env,
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  await hall.emulateMedia({ reducedMotion: 'no-preference' });
  return { app, win, hall };
}
const slides = (win: Page, many: number, transition: Transition) =>
  makeSlides(
    win,
    'Placeholder changes',
    Array.from({ length: many }, (_, i) => ({
      background: i % 2 ? '#1e3a8a' : '#7c2d12',
      words: `Placeholder ${String(i + 1)}`,
      wordsColor: '#ffffff',
    })),
    transition,
  );

type Frames = typeof globalThis & { a33?: unknown[] };
/** What `look` sees in every frame of the page from now on; `seen` gives it. */
const watch = (page: Page, look: () => unknown) =>
  page.evaluate(`(() => {
    const look = ${look.toString()};
    globalThis.a33 = [];
    const next = () => { globalThis.a33.push(look()); requestAnimationFrame(next); };
    requestAnimationFrame(next);
  })()`);
const seen = <T>(page: Page) => page.evaluate(() => (globalThis as Frames).a33) as Promise<T[]>;

/** The graphics process stopped, as a driver begun anew does: every drawing surface of every window is gone. */
const stopGraphics = (app: ElectronApplication) =>
  app.evaluate(
    ({ app: electronApp, BrowserWindow }) =>
      new Promise<void>((resolve) => {
        setImmediate(() => {
          const gone = (_e: unknown, details: { type: string }) => {
            if (details.type !== 'GPU') return;
            electronApp.removeListener('child-process-gone', gone);
            resolve();
          };
          electronApp.on('child-process-gone', gone);
          const w = new BrowserWindow({ show: false });
          void w.webContents.loadURL('chrome://gpucrash').catch(() => undefined);
          setTimeout(() => {
            if (!w.isDestroyed()) w.destroy();
          }, 5000);
        });
      }),
  );

test('mended: words mended while they are up over the stream’s camera never turn back as they go', async () => {
  test.setTimeout(180_000);
  const { app, win } = await up();
  try {
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.watchPreview(true));
    const stream = await windowShowing(app, (p) => p.url().includes('stream.html'), 'stream');
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('camera'));
    await expect(stream.getByTestId('program-root')).toHaveAttribute('data-layout', 'camera');
    const id = await slides(win, 3, CUT);
    expect(await goLive(win, id, 0)).toMatchObject({ ok: true });
    const third = stream.getByTestId('lower-third');
    await expect(third).toContainText('Placeholder 1');
    await win.evaluate(async (id) => {
      const { library } = (globalThis as PageGlobals).drashti;
      const opened = await library.slidesForEdit(id);
      if (!opened.ok) throw new Error(opened.message);
      const text = opened.doc.groups[0]?.slides[0]?.elements.find((e) => e.kind === 'text');
      if (text?.kind !== 'text') throw new Error('no words');
      text.text = 'Placeholder mended';
      text.runs = text.runs?.slice(0, 1).map((run) => ({ ...run, text: 'Placeholder mended' }));
      const saved = await library.saveSlides(id, opened.doc, opened.stamp);
      if (!saved.ok) throw new Error(saved.message);
    }, id);
    await expect(third).toContainText('Placeholder mended');
    await expect(third).toHaveAttribute('data-lt-phase', 'still');
    await watch(stream, () => document.querySelector('[data-testid="lower-third"]')?.textContent ?? '');
    expect(await goLive(win, id, 1)).toMatchObject({ ok: true });
    await expect(third).toHaveText('Placeholder 2');
    const words = [...new Set(await seen<string>(stream))];
    console.log(`the stream's words, frame by frame: ${JSON.stringify(words)}`);
    expect(words.filter((one) => one.includes('Placeholder 1'))).toEqual([]);
    expect(words.some((one) => one.includes('mended') && one.includes('Placeholder 2'))).toBe(true);
  } finally {
    await app.close();
  }
});

test('twice: a change that takes its pictures again never leaves the last one over the words', async () => {
  test.setTimeout(240_000);
  const { app, win, hall } = await up();
  try {
    const id = await slides(win, 2, CUT);
    await watch(hall, () => {
      const canvas = document.querySelector<HTMLElement>(
        '[data-layer="slide"] canvas[data-transition-shader]',
      );
      const words = [...document.querySelectorAll<HTMLElement>('[data-words-in], [data-words-out]')];
      return {
        drawn: canvas !== null && canvas.style.display !== 'none',
        words: Math.max(0, ...words.map((one) => Number(one.style.opacity || 1))),
      };
    });
    let on = 0;
    for (const kind of ['gl-ripple', 'gl-noise', 'gl-curtain', 'gl-page', 'gl-swirl', 'gl-pixel'] as const) {
      await setTransition(win, id, CUT);
      expect(await goLive(win, id, on)).toMatchObject({ ok: true });
      await setTransition(win, id, { kind, durationMs: 1500 });
      await letTimePass(win, 300, 'the slide before stands');
      on = 1 - on;
      expect(await goLive(win, id, on)).toMatchObject({ ok: true });
      await expect(hall.locator('canvas[data-transition-shader]')).toBeVisible();
      // As a face of the slide's words that comes only now is said by the browser.
      await hall.evaluate(() => document.fonts.dispatchEvent(new Event('loadingdone')));
      await changeOver(win);
      await expect(hall.locator('[data-fading="true"]')).toHaveCount(0);
    }
    const frames = await seen<{ drawn: boolean; words: number }>(hall);
    const twice = frames.filter((frame) => frame.drawn && frame.words > 0.02);
    console.log(
      `${String(frames.filter((f) => f.drawn).length)} frames drawn by the chip, ${String(twice.length)} with the words twice`,
    );
    expect(twice).toEqual([]);
  } finally {
    await app.close();
  }
});

/** How solid the ground behind a film's words is, 0 to 255 at its most: its drawing's, or its plain plate's. */
const ground = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector<HTMLElement>('[data-film]');
    const canvas = root?.querySelector('canvas');
    const plate = canvas?.nextElementSibling;
    if (!root || !canvas || !(plate instanceof HTMLElement)) return -1;
    if (root.dataset['film'] === 'card') {
      const { visibility, opacity } = getComputedStyle(plate);
      return visibility === 'visible' && plate.offsetWidth > 0 ? Math.round(255 * Number(opacity)) : 0;
    }
    const copy = document.createElement('canvas');
    [copy.width, copy.height] = [64, 16];
    const pen = copy.getContext('2d', { willReadFrequently: true });
    pen?.drawImage(canvas, 0, 0, 64, 16);
    return Math.max(...(pen?.getImageData(0, 0, 64, 16).data.filter((_, i) => i % 4 === 3) ?? [0]));
  });

// A fresh Drashti each: after two stops within minutes Chromium gives no page WebGL for a while.
for (const d of FILMS)
  test(`chip: the graphics process stops under ${d.id} that stands: its words keep their ground`, async () => {
    test.setTimeout(120_000);
    const { app, win, hall } = await up();
    try {
      expect(await dispatch(win, film(`placeholder-${d.id}`, `lt30-${d.id}`))).toMatchObject({ ok: true });
      await expect(hall.locator(`[data-lt30="${d.id}"]`)).toHaveAttribute('data-lt-phase', 'still', {
        timeout: 15_000,
      });
      const by = () => hall.locator('[data-film]').getAttribute('data-film');
      const before = [await by(), await ground(hall)];
      await stopGraphics(app);
      await letTimePass(win, 2500, 'Chromium has its graphics back');
      const after = [await by(), await ground(hall)];
      console.log(`${d.id}: its ground ${JSON.stringify(before)}, then ${JSON.stringify(after)}`);
      expect(before[0], 'drawn by the chip').toBe('graphics');
      expect(before[1], 'before').toBeGreaterThan(120);
      expect(after[1], 'after').toBeGreaterThan(120);
      await expect(hall.locator('[data-film]')).toContainText('Placeholder name');
    } finally {
      await app.close();
    }
  });

/** What stands in the hall within a slide change: how solid the change's own drawing is, 0 to 1, and its slides. */
const standing = (page: Page) =>
  page.evaluate(() => {
    const seen = (el: Element | null) =>
      el instanceof HTMLElement ? Number(getComputedStyle(el).opacity) : 0;
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-transition-shader]');
    let drawn = 0;
    if (canvas && canvas.style.display !== 'none') {
      const gl = canvas.getContext('webgl2');
      if (gl) drawn = gl.isContextLost() ? 0 : 1;
      else {
        const copy = document.createElement('canvas');
        [copy.width, copy.height] = [64, 36];
        const pen = copy.getContext('2d', { willReadFrequently: true });
        pen?.drawImage(canvas, 0, 0, 64, 36);
        const ink = pen?.getImageData(0, 0, 64, 36).data ?? [];
        let sum = 0;
        for (let i = 3; i < ink.length; i += 4) sum += ink[i] ?? 0;
        drawn = sum / (255 * 64 * 36);
      }
    }
    const slides =
      seen(document.querySelector('[data-slide-in]')) + seen(document.querySelector('[data-slide-out]'));
    return { drawn: Number(drawn.toFixed(2)), slides };
  });

for (const kind of [
  'liquid',
  'whirlwind',
  'universes',
  'gl-ripple',
  'gold-dust',
  'letter-portal',
  'line-drawing',
  'photo-tunnel',
] satisfies TransitionKind[])
  test(`chip: it stops in the middle of ${kind}: a slide is in the hall all the same, and the next ones come`, async () => {
    test.setTimeout(180_000);
    const { app, win, hall } = await up({ DRASHTI_TEST_CLOCK_HOLD: '1' });
    try {
      const id = await slides(win, 4, CUT);
      expect(await goLive(win, id, 0)).toMatchObject({ ok: true });
      await expect(hall.locator('[data-fading="true"]')).toHaveCount(0);
      await setTransition(win, id, { kind, durationMs: 2000 });
      const worlds = () =>
        expect(hall.locator('html')).toHaveAttribute('data-worlds', 'ready', { timeout: 60_000 });
      if (kind === 'universes') await worlds();
      await holdClock(app, 0);
      expect(await goLive(win, id, 1)).toMatchObject({ ok: true });
      const at = (await engineState(win)).layers.slide?.shownAt ?? 0;
      // The words of a WebGL change are the page's own again after 600 ms.
      await holdClock(app, at + (kind === 'gl-ripple' ? 300 : 700));
      await expect(hall.locator('canvas[data-transition-shader]')).toBeVisible({ timeout: 15_000 });
      const before = await standing(hall);
      await stopGraphics(app);
      await letTimePass(win, 2500, 'Chromium has its graphics back');
      const after = await standing(hall);
      console.log(
        `${kind}: ${JSON.stringify(before)}, and once the graphics are back ${JSON.stringify(after)}`,
      );
      expect(before.drawn, 'drawn by the chip').toBeGreaterThan(0.5);
      expect.soft(Math.max(after.drawn, after.slides), 'a slide is there').toBeGreaterThan(0.9);
      await holdClock(app, null);
      await expect(hall.locator('[data-fading="true"]')).toHaveCount(0, { timeout: 15_000 });
      await expect(hall.locator('[data-layer="slide"]')).toContainText('Placeholder 2');
      if (kind === 'universes') await worlds();
      expect(await goLive(win, id, 2)).toMatchObject({ ok: true });
      await expect(hall.locator('[data-layer="slide"]')).toContainText('Placeholder 3');
      await expect(hall.locator('[data-fading="true"]')).toHaveCount(0, { timeout: 15_000 });
    } finally {
      await app.close();
    }
  });

test('chip: it stops twice, and Chromium gives no page WebGL for a while: each change is a Fade, a slide in every frame', async () => {
  test.setTimeout(180_000);
  const { app, win, hall } = await up();
  try {
    const id = await slides(win, 4, CUT);
    expect(await goLive(win, id, 0)).toMatchObject({ ok: true });
    for (let stop = 0; stop < 2; stop++) {
      await stopGraphics(app);
      await letTimePass(win, 2500, 'Chromium has its graphics back');
    }
    const given = await hall.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    console.log(`after two stops a canvas of the page's own ${given ? 'has' : 'is refused'} WebGL`);
    await watch(hall, () => {
      const seen = (el: Element | null) =>
        el instanceof HTMLElement ? Number(getComputedStyle(el).opacity) : 0;
      const canvas = document.querySelector<HTMLElement>('canvas[data-transition-shader]');
      return {
        fades: document.querySelector('[data-fading="true"]') !== null,
        drawn: canvas !== null && canvas.style.display !== 'none',
        slides:
          seen(document.querySelector('[data-slide-in]')) + seen(document.querySelector('[data-slide-out]')),
      };
    });
    for (const [i, kind] of (['universes', 'liquid', 'gl-ripple'] as const).entries()) {
      await setTransition(win, id, { kind, durationMs: 1500 });
      await letTimePass(win, 1500, 'what the change needs is asked for');
      expect(await goLive(win, id, i + 1)).toMatchObject({ ok: true });
      await expect(hall.locator('[data-layer="slide"]')).toContainText(`Placeholder ${String(i + 2)}`);
      await changeOver(win);
      await expect(hall.locator('[data-fading="true"]')).toHaveCount(0, { timeout: 15_000 });
    }
    const frames = await seen<{ fades: boolean; drawn: boolean; slides: number }>(hall);
    const fading = frames.filter((frame) => frame.fades);
    const least = Math.min(...fading.filter((frame) => !frame.drawn).map((frame) => frame.slides));
    console.log(
      `${String(fading.length)} frames of changes, ${String(fading.filter((f) => f.drawn).length)} drawn by the chip; the slides together at their least ${String(least)}`,
    );
    expect(fading.length).toBeGreaterThan(20);
    expect(least).toBeGreaterThan(0.9);
    if (!given) expect(fading.filter((frame) => frame.drawn)).toEqual([]);
  } finally {
    await app.close();
  }
});

test('storm: quick presses through every change the chip draws, and names over one another, leave nothing behind', async () => {
  test.setTimeout(600_000);
  const { app, win, hall } = await up();
  try {
    const stream = await streamWatched(app, win);
    const pages = [hall, stream];
    for (const page of pages)
      await page.evaluate(() => {
        const made: WeakRef<WebGLRenderingContext>[] = [];
        (globalThis as Frames).a33 = made;
        // eslint-disable-next-line @typescript-eslint/unbound-method -- called on the canvas it was asked of, below
        const given = HTMLCanvasElement.prototype.getContext as (...args: unknown[]) => unknown;
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
          const context = given.apply(this, args);
          if (context && String(args[0]).startsWith('webgl'))
            made.push(new WeakRef(context as WebGLRenderingContext));
          return context;
        } as typeof HTMLCanvasElement.prototype.getContext;
      });
    /** The chip's surfaces that this page holds of those made since, and the points of the canvases in it. */
    const held = (page: Page) =>
      page.evaluate(() => {
        const all = ((globalThis as Frames).a33 as WeakRef<WebGLRenderingContext>[]).flatMap(
          (ref) => ref.deref() ?? [],
        );
        const live = [...new Set(all)].filter((gl) => !gl.isContextLost()).length;
        return { made: all.length, live, inPage: document.querySelectorAll('canvas').length };
      });
    const kinds = [
      'liquid',
      'mandir-doors',
      'whirlwind',
      'gl-swirl',
      'universes',
      'gl-page',
      'gold-dust',
      'letter-portal',
    ] as const;
    const id = await slides(win, 12, CUT);
    const rounds: string[] = [];
    let on = 0;
    for (const [round, kind] of kinds.entries()) {
      await setTransition(win, id, { kind, durationMs: 1200 });
      for (let press = 0; press < 15; press++) {
        on = (on + 1) % 12;
        await goLive(win, id, on);
        if (press % 3 === 0) {
          const d = FILMS[(round * 5 + press) % FILMS.length];
          if (d)
            await dispatch(
              win,
              film(`placeholder-storm-${String(round)}-${String(press)}`, `lt30-${d.id}`, LONG),
            );
        }
        // From one that comes over another at once to one that is let run a little.
        await letTimePass(win, press % 5 === 4 ? 500 : 60, 'as a hurried volunteer presses');
      }
      rounds.push(`${kind} ${JSON.stringify(await held(hall))}`);
    }
    console.log(rounds.join('\n'));
    await dispatch(win, { type: 'hideLowerThird' });
    for (const page of pages) {
      await expect(page.locator('[data-layer="slide"]').first()).toContainText(
        `Placeholder ${String(on + 1)}`,
      );
      await expect(page.locator('[data-fading="true"]')).toHaveCount(0, { timeout: 15_000 });
      await expect(page.locator('[data-lt30]')).toHaveCount(0);
    }
    // The worlds are kept 20 s for Back; three seconds later the page makes ready what it had not come to.
    await setTransition(win, id, CUT);
    await letTimePass(win, 40_000, 'what is no longer wanted is let go');
    for (const [i, page] of pages.entries()) {
      const left = await held(page);
      console.log(`${i ? 'stream' : 'hall'}, 40 s after: ${JSON.stringify(left)}`);
      expect.soft(left.live, 'surfaces of the chip still held').toBeLessThanOrEqual(3);
      expect.soft(left.inPage).toBeLessThanOrEqual(2);
    }
  } finally {
    await app.close();
  }
});
