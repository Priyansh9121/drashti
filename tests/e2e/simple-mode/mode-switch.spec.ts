import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sizeWindow } from '../helpers/seeing/fit-sweep';
import { dispatch, LIVE } from '../helpers/seeing/hall-looks';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  testDisplays,
  windowShowing,
  type PageGlobals,
} from '../helpers/helpers';
import {
  chromiumLogArgs,
  faultsOf,
  recordNeverBlank,
  said,
  screenOf,
  spansIn,
  summaryLines,
  type NeverBlankReport,
  type Watched,
} from '../helpers/seeing/never-blank';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * A30-MODE-SWITCH-FLICKER (the owner, 19 Dec 2026, alpha.29: "when switching from pro to simple or other way around,
 * it flickers twice (the whole app) and then the live is black and then wallpaper comes in 2 seconds"; and "hall
 * screens and live stream, basically live goes blank when switched"). Pro -> Simple -> Pro by the window's own
 * double-click switches, with the wallpaper up, a slide up, and a video playing, while every screen is recorded frame by
 * frame (never-blank.ts): the operator window, its LIVE box, the hall (audience), the stage, a key and fill pair, the
 * stream and the Picture in Picture window, each also read back by Main as the GPU holds it. Nothing may go black or
 * blank that was not, the window and LIVE may not flicker, no screen may wait between its own frames, no process may
 * go, and the hall's video plays on. Each switch is drawn, and the window draws on, within SWITCH_BUDGET_MS. In every
 * whole run but GitHub's (playwright.config.ts), and by itself before each release (tests/README.md).
 */

const SCENE = `${LIVE} [data-testid="scene"]`;
/**
 * A switch drawn, and the window's longest wait between its own frames after it, within this: the app's own bound for
 * a live command (LIVE_COMMAND_MS, tests/perf/a30-budgets.probe.ts, as source-preparation-responsiveness.spec.ts asks).
 * alpha.29 here (19 Dec 2026): drawn in 57-86 ms run alone; with other runs on the Mac, the new mode in the page in
 * 234 ms at worst and the window held 179 ms at worst.
 */
const SWITCH_BUDGET_MS = 250;
/** What each mode draws first, as it is drawn: its way back. */
const DRAWN = { simple: '[data-testid="simple-leave"]', pro: '[data-testid="simple-mode-switch"]' } as const;
/**
 * The switches, and the time after each, as the owner made them (their log, 19 Dec 2026 00:19:48, :51, :55, :57 UTC):
 * Pro -> Simple -> Pro -> Simple -> Pro, 3, 4 and 2 s apart, and 3 s after the last (as long as they saw LIVE black, and
 * more).
 */
const SWITCHES = [
  { to: 'simple', after: 3000 },
  { to: 'pro', after: 4000 },
  { to: 'simple', after: 2000 },
  { to: 'pro', after: 3000 },
] as const;

/** A group of `role` on these displays (by their place in the test's list): its screens' output pages, in order. */
async function screensOf(
  app: ElectronApplication,
  win: Page,
  name: string,
  role: 'audience' | 'stage' | 'keyfill',
  at: readonly number[],
): Promise<Page[]> {
  const displays = await testDisplays(win);
  const ids = await win.evaluate(
    async ({ name, role, on }) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.screens.createGroup(name);
      if (!made.ok) throw new Error(made.message);
      const group = made.snapshot.groups.find((g) => g.name === name)?.id ?? '';
      if (role !== 'audience') {
        const set = await d.screens.setGroupRole(group, role);
        if (!set.ok) throw new Error(set.message);
      }
      for (const id of on) {
        const used = await d.screens.assignDisplay(group, id, { coverOperator: true });
        if (!used.ok) throw new Error(used.message);
      }
      if ((await d.screens.pending()) !== null) await d.screens.keep();
      return (await d.screens.get()).groups.find((g) => g.id === group)?.screens.map((s) => s.id) ?? [];
    },
    { name, role, on: at.map((i) => displays[i]?.id ?? -1) },
  );
  const pageOf = async (id: string): Promise<Page | null> => {
    for (const p of outputPages(app))
      if ((await p.getByTestId('output-root').getAttribute('data-screen')) === id) return p;
    return null;
  };
  const pages: Page[] = [];
  for (const id of ids) {
    await expect.poll(async () => (await pageOf(id)) !== null, { message: `${name}'s output` }).toBe(true);
    const found = await pageOf(id);
    if (!found) throw new Error(`${name}'s output did not open`);
    await outputReady(found);
    pages.push(found);
  }
  return pages;
}

/** The wallpaper's picture drawn on a screen, by its own markup (as hall-looks.ts reads it). */
const wallpaperDrawn = (page: Page) =>
  page.evaluate(() => {
    const img = document.querySelector(
      '[data-testid="output-root"] [data-testid="wallpaper-picture"][data-wallpaper-role="current"] img',
    );
    return (
      document.querySelector('[data-testid="output-root"] [data-testid="wallpaper"]') !== null ||
      (img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0)
    );
  });

/** The hall's video: where it is and whether it plays (null: none). */
const videoNow = (page: Page) =>
  page.evaluate(() => {
    const v = document.querySelector<HTMLVideoElement>('[data-testid="output-root"] video');
    return v ? { at: v.currentTime, paused: v.paused, wall: Date.now() } : null;
  });

/**
 * The switch by the window's own double-click: when the new mode was in the page (the first frame that had it, ms since
 * the epoch, the page's clock) and when it was drawn (the next frame's start: the frame with it was made by then). Read
 * frame by frame in the page from before the double-click, so no round trip is counted.
 */
async function switchTo(win: Page, mode: 'simple' | 'pro'): Promise<{ inPage: number; drawn: number }> {
  const watch = win.evaluate(
    (selector) =>
      new Promise<{ inPage: number; drawn: number }>((done, fail) => {
        let frames = 0;
        const now = () => performance.timeOrigin + performance.now();
        const tick = () => {
          if (document.querySelector(selector)) {
            const inPage = now();
            requestAnimationFrame(() => {
              done({ inPage, drawn: now() });
            });
          } else if (++frames > 900) fail(new Error(`${selector} not drawn in 900 frames`));
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    DRAWN[mode],
  );
  await win.locator(mode === 'simple' ? DRAWN.pro : DRAWN.simple).dblclick();
  return watch;
}

interface CaseResult {
  name: string;
  report: NeverBlankReport;
  switches: { to: string; inPageMs: number; drawnMs: number; frozenMs: number; liveBackMs: number }[];
  video: { before: unknown; after: unknown } | null;
}

/** A photo as a phone takes it (4032 x 3024, a JPEG of several MB): light, shade and grain, nowhere one colour. */
async function makePhoto(win: Page, file: string): Promise<string> {
  const base64 = await win.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 4032;
    canvas.height = 3024;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    const sky = ctx.createLinearGradient(0, 0, 4032, 3024);
    sky.addColorStop(0, '#1e3a8a');
    sky.addColorStop(0.5, '#7c3aed');
    sky.addColorStop(1, '#f59e0b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 4032, 3024);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `hsla(${String(Math.round(rnd() * 360))}, 60%, 50%, 0.35)`;
      ctx.beginPath();
      ctx.arc(rnd() * 4032, rnd() * 3024, 40 + rnd() * 400, 0, Math.PI * 2);
      ctx.fill();
    }
    const img = ctx.getImageData(0, 0, 4032, 3024);
    for (let i = 0; i < img.data.length; i += 4) {
      const grain = (rnd() - 0.5) * 40;
      img.data[i] = (img.data[i] ?? 0) + grain;
      img.data[i + 1] = (img.data[i + 1] ?? 0) + grain;
      img.data[i + 2] = (img.data[i + 2] ?? 0) + grain;
    }
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.92).split(',')[1] ?? '';
  });
  writeFileSync(file, Buffer.from(base64, 'base64'));
  return file;
}

/**
 * The window as Drashti starts, and as the owner had it (the arrangement Night and the layout Ek just chosen, a window
 * about 1960 px wide), its wallpaper edited in the Picture editor, as an owner's photo often is.
 */
const LOOKS = [
  { name: 'as Drashti starts', arrangement: null, layout: null, size: null, edited: false },
  {
    name: 'Console at 1960 px, the wallpaper edited',
    arrangement: 'console',
    layout: 'saral',
    size: { width: 1960, height: 1100 },
    edited: true,
  },
] as const;

for (const look of LOOKS)
  test(`A30-MODE-SWITCH-FLICKER (${look.name}): Pro -> Simple -> Pro, twice at the owner's pace, never blanks LIVE, the window, the hall, stage, key and fill, stream or PiP (wallpaper, slide, video)`, async () => {
    test.setTimeout(420_000);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-a30-mode-'));
    const chromiumLog = join(dir, 'chromium.log');
    const { app } = await launchApp(
      { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '3' },
      undefined,
      {},
      chromiumLogArgs(chromiumLog),
    );
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (look.size) await sizeWindow(app, win, 'index.html', look.size);
      if (look.arrangement) {
        expect(
          await win.evaluate(
            (choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice),
            `arrangement:${look.arrangement}`,
          ),
        ).toEqual({ ok: true });
        await expect(win.getByTestId('arrangement-grid')).toHaveAttribute(
          'data-arrangement',
          look.arrangement,
        );
      }
      if (look.layout) {
        await expect(win.locator('html')).toHaveAttribute('data-layout', look.layout);
      }
      const [hall] = await screensOf(app, win, 'Main Hall', 'audience', [0]);
      const [stage] = await screensOf(app, win, 'Placeholder stage', 'stage', [1]);
      const [fill, key] = await screensOf(app, win, 'Placeholder switcher', 'keyfill', [2, 3]);
      if (!hall || !stage || !fill || !key) throw new Error('the screens did not open');
      await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.watchPreview(true));
      const stream = await windowShowing(app, (p) => p.url().includes('stream.html'), 'stream');
      await expect(stream.getByTestId('program-root')).toBeVisible();
      await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('slides'));
      await win.getByTestId('open-pip').click();
      const pip = await windowShowing(app, (p) => new URL(p.url()).pathname.endsWith('/pip.html'), 'PiP');
      // A phone's photo as the wallpaper, a slide of words, a 40 s video (never looping inside a case).
      const [wallId = ''] = await importAndGetIds(win, [
        await makePhoto(win, join(dir, 'Placeholder wall.jpg')),
      ]);
      if (look.edited)
        expect(
          await win.evaluate(
            (id) =>
              (globalThis as PageGlobals).drashti.media.setLook(id, {
                zoom: 1,
                x: 0,
                y: 0,
                brightness: 0.1,
                contrast: 0.1,
                colour: 0.2,
                sharpness: 0.6,
              }),
            wallId,
          ),
        ).toMatchObject({ ok: true });
      await win.evaluate(async (id) => {
        const d = (globalThis as PageGlobals).drashti;
        const added = await d.wallpapers.add([id], null);
        if (!added.ok) throw new Error(added.message);
        const chosen = await d.wallpapers.choose(added.ids[0] ?? null);
        if (!chosen.ok) throw new Error(chosen.message);
      }, wallId);
      const presentationId = await win.evaluate(async () => {
        const made = await (globalThis as PageGlobals).drashti.library.newFromWords(
          'Placeholder mode switch',
          'Placeholder one\n\nPlaceholder two',
        );
        if (!made.ok) throw new Error(made.message);
        return made.id;
      });
      const [videoId = ''] = await importAndGetIds(win, [
        await makeTestVideo(win, join(dir, 'Placeholder mode switch.webm'), {
          seconds: 40,
          hue: 30,
          tone: 440,
        }),
      ]);
      const watched: Watched[] = [
        { name: 'operator', page: win },
        { name: 'LIVE', page: win, part: SCENE },
        { name: 'hall', page: hall },
        { name: 'stage', page: stage },
        { name: 'fill', page: fill },
        { name: 'key', page: key },
        { name: 'stream', page: stream },
        { name: 'PiP', page: pip },
      ];
      const cases: { name: string; up: () => Promise<void> }[] = [
        {
          name: 'wallpaper',
          up: async () => {
            await dispatch(win, { type: 'clearAll' });
            await dispatch(win, { type: 'setWallpaper', on: true });
            await expect.poll(() => wallpaperDrawn(hall), { timeout: 30_000 }).toBe(true);
          },
        },
        {
          name: 'slide',
          up: async () => {
            await dispatch(win, { type: 'setWallpaper', on: false });
            await dispatch(win, { type: 'clearAll' });
            await dispatch(win, { type: 'goLive', presentationId, slideIndex: 0 });
            await expect(hall.getByTestId('output-root')).toContainText('Placeholder one', {
              timeout: 30_000,
            });
          },
        },
        {
          name: 'video',
          up: async () => {
            await dispatch(win, { type: 'clearAll' });
            await dispatch(win, {
              type: 'setBackground',
              background: { kind: 'media', mediaId: videoId, media: 'video', fit: 'fill', loop: true },
            });
            await expect
              .poll(async () => (await videoNow(hall))?.at ?? 0, { timeout: 30_000 })
              .toBeGreaterThan(1);
          },
        },
      ];
      const results: CaseResult[] = [];
      for (const c of cases) {
        await c.up();
        // Its size again: Drashti makes its window fit the display as the room there changes (alpha.33), and on a Mac's
        // own screen LIVE then stood past the window's edge, where nothing can be read back.
        if (look.size) await sizeWindow(app, win, 'index.html', look.size);
        await letTimePass(win, 1500, 'every screen settled on it before recording');
        // Every frame kept, to look at, when asked for (A30_KEEP_FRAMES=<folder>).
        const keep = process.env['A30_KEEP_FRAMES'];
        const rec = await recordNeverBlank(app, watched, {
          chromiumLog,
          readback: true,
          ...(keep ? { keepFrames: join(keep, `${look.arrangement ?? 'start'}-${c.name}`) } : {}),
        });
        const before = c.name === 'video' ? await videoNow(hall) : null;
        await letTimePass(win, 500, 'a still start for the recording');
        const liveNode = await win.locator(LIVE).elementHandle();
        const hallScene = await hall.getByTestId('scene').first().elementHandle();
        const streamScene = await stream.getByTestId('scene').first().elementHandle();
        const switches: CaseResult['switches'] = [];
        for (const { to, after } of SWITCHES) {
          const asked = rec.mark(`to ${to}`);
          const drawn = await switchTo(win, to);
          expect(await liveNode.evaluate((node) => node.isConnected)).toBe(true);
          expect(await hallScene.evaluate((node) => node.isConnected)).toBe(true);
          expect(await streamScene.evaluate((node) => node.isConnected)).toBe(true);
          expect(await win.locator(LIVE).evaluate((node, original) => node === original, liveNode)).toBe(
            true,
          );
          await letTimePass(win, after, "the owner's time after this switch");
          switches.push({
            to,
            inPageMs: Math.round(drawn.inPage - asked),
            drawnMs: Math.round(drawn.drawn - asked),
            frozenMs: 0,
            liveBackMs: NaN,
          });
        }
        const after = c.name === 'video' ? await videoNow(hall) : null;
        const report = await rec.stop();
        // LIVE back: the end of its last black or absent run after each switch, from the switch. Frozen: the window's
        // longest wait between two of its own frames begun in the 1.5 s after it.
        const live = screenOf(report, 'LIVE');
        const operator = screenOf(report, 'operator');
        report.marks.forEach((m, i) => {
          const end = report.marks[i + 1]?.t ?? report.until;
          const runs = spansIn([...live.black, ...live.absent], m.t, end);
          const s = switches[i];
          if (!s) return;
          s.liveBackMs = runs.length ? Math.round(Math.max(...runs.map((r) => r.to)) - m.t) : 0;
          s.frozenMs = Math.max(0, ...spansIn(operator.gaps, m.t, m.t + 1500).map((g) => g.ms));
        });
        results.push({
          name: c.name,
          report,
          switches,
          video: c.name === 'video' ? { before, after } : null,
        });
        const lines = [
          `${c.name}: ${switches.map((s) => `to ${s.to} in the page in ${String(s.inPageMs)} ms, drawn in ${String(s.drawnMs)} ms, frozen ${String(s.frozenMs)} ms, LIVE back ${String(s.liveBackMs)} ms`).join('; ')}`,
          ...summaryLines(report),
        ];
        console.log(`A30_MODE_SWITCH ${look.name}: ${lines.join('\n  ')}`);
        await test.info().attach(`a30-mode-switch-${c.name}.json`, {
          body: JSON.stringify({ switches, video: { before, after }, report }),
          contentType: 'application/json',
        });
      }
      writeFileSync(
        test.info().outputPath('a30-mode-switch-summary.txt'),
        results
          .map((r) => [`${r.name}: ${JSON.stringify(r.switches)}`, ...summaryLines(r.report)].join('\n'))
          .join('\n\n'),
      );
      // Judged once every case is recorded, so one run says them all.
      for (const r of results) {
        const where = (screen: string) => `${r.name}, ${screen}`;
        const f = (screen: string) => faultsOf(screenOf(r.report, screen));
        expect.soft(said(r.report, f('LIVE').black), `${where('LIVE')}: black frames`).toEqual([]);
        expect.soft(said(r.report, f('LIVE').transient), `${where('LIVE')}: flicker frames`).toEqual([]);
        expect.soft(said(r.report, f('LIVE').readBack), `${where('LIVE')}: read back blank`).toEqual([]);
        expect
          .soft(said(r.report, f('operator').blank), `${where('operator window')}: blank frames`)
          .toEqual([]);
        expect
          .soft(said(r.report, f('operator').transient), `${where('operator window')}: flash frames`)
          .toEqual([]);
        for (const screen of ['hall', 'stage', 'fill', 'key', 'stream', 'PiP']) {
          expect.soft(said(r.report, f(screen).black), `${where(screen)}: black frames`).toEqual([]);
          expect.soft(said(r.report, f(screen).blank), `${where(screen)}: blank frames`).toEqual([]);
          expect
            .soft(said(r.report, f(screen).gaps), `${where(screen)}: waits between its own frames`)
            .toEqual([]);
          expect
            .soft(said(r.report, f(screen).readBack), `${where(screen)}: read back blank or unreadable`)
            .toEqual([]);
        }
        for (const sw of r.switches) {
          expect.soft(sw.drawnMs, `${r.name}: to ${sw.to} drawn (ms)`).toBeLessThanOrEqual(SWITCH_BUDGET_MS);
          expect
            .soft(sw.frozenMs, `${r.name}: to ${sw.to}, the window's longest wait after it (ms)`)
            .toBeLessThanOrEqual(SWITCH_BUDGET_MS);
        }
        expect.soft(r.report.processes, `${r.name}: no GPU or page process gone`).toEqual([]);
        expect.soft(r.report.gpuPid.after, `${r.name}: the same GPU process`).toBe(r.report.gpuPid.before);
        if (r.video) {
          const { before, after } = r.video as {
            before: { at: number; wall: number } | null;
            after: { at: number; wall: number; paused: boolean } | null;
          };
          expect.soft(after?.paused, `${r.name}: the hall's video plays on`).toBe(false);
          expect
            .soft((after?.at ?? 0) - (before?.at ?? 0), `${r.name}: the hall's video moved on with the clock`)
            .toBeGreaterThan((((after?.wall ?? 0) - (before?.wall ?? 0)) / 1000) * 0.8);
        }
      }
    } finally {
      await app.close();
    }
  });
