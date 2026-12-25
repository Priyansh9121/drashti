import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
} from '../../../src/shared/messages-and-timers/timer-look';
import { nodeScreenReady, waitsFor } from '../helpers/ci-virtual-mac';
import { device, networkOn, pairByQr, pairingCode } from '../helpers/shows/devices';
import { dispatch } from '../helpers/seeing/hall-looks';
import { importAndGetIds, outputPage, outputReady, type PageGlobals, setUpScreen } from '../helpers/helpers';
import { launchMain, launchNode, nodesStatus, pairNode } from '../helpers/shows/nodes';
import { engineState, holdClock } from '../helpers/shows/placeholder-slides';
import { type Decoded, decodePng } from '../helpers/seeing/png-decode';

/*
 * Nothing of the slide shows behind an animated timer (the owner's choice, 24 Dec 2026), on the hall, in LIVE, on a
 * second computer's screen and on a phone. The slide is a white page with black squares, a PDF's: what of it comes
 * through is read from the squares, however faint, and a second page has them the other way round, so that under a held
 * clock two pictures of the hall must be the same in every pixel. A31_OUT=<dir> keeps the pictures.
 */
const [ACROSS, DOWN] = [32, 18];
const OUT = process.env['A31_OUT'];
const MOMENTS = [100, 500, 1000, 3000];
/** The timer's own fade (AUDIENCE_TIMER_FADE_MS) and a few frames of a busy page. */
const FADED = 480;

/** A frame of a page with the timer up: when, how much its ground hides (1: all), and how far it falls short of an edge. */
interface Hidden {
  at: number;
  hides: number;
  bare: number;
}

const light = (p: Decoded, x: number, y: number) => {
  const at = (y * p.width + x) * 4;
  return 0.299 * (p.rgba[at] ?? 0) + 0.587 * (p.rgba[at + 1] ?? 0) + 0.114 * (p.rgba[at + 2] ?? 0);
};
const middle = (all: number[]) => all.sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0;

/**
 * How much lighter the page's white squares are than the black ones beside them (of 255), close to the border between
 * the two: over the whole picture, around its edge, and in the twelfth of it where that is most (what stands there, the
 * numbers, counts for a little).
 */
function through(p: Decoded): { all: number; edge: number; part: number } {
  const [w, h] = [p.width / ACROSS, p.height / DOWN];
  const mean = (x0: number, x1: number, y0: number, y1: number) => {
    let sum = 0;
    let n = 0;
    for (let y = Math.ceil(y0); y < y1; y++)
      for (let x = Math.ceil(x0); x < x1; x++, n++) sum += light(p, x, y);
    return sum / n;
  };
  const parts = new Map<string, number[]>();
  for (let j = 0; j < DOWN; j++)
    for (let i = 0; i < ACROSS; i++) {
      const [x, y] = [(i + 1) * w, (j + 1) * h];
      const more: number[] = [];
      if (i < ACROSS - 1)
        more.push(
          mean(x - 0.3 * w, x - 0.08 * w, y - 0.85 * h, y - 0.15 * h) -
            mean(x + 0.08 * w, x + 0.3 * w, y - 0.85 * h, y - 0.15 * h),
        );
      if (j < DOWN - 1)
        more.push(
          mean(x - 0.85 * w, x - 0.15 * w, y - 0.3 * h, y - 0.08 * h) -
            mean(x - 0.85 * w, x - 0.15 * w, y + 0.08 * h, y + 0.3 * h),
        );
      const of = ['all', `${String(Math.floor(i / 8))} ${String(Math.floor(j / 6))}`];
      if (i === 0 || j === 0 || i === ACROSS - 1 || j === DOWN - 1) of.push('edge');
      for (const part of of)
        parts.set(part, [...(parts.get(part) ?? []), ...more.map((one) => ((i + j) % 2 === 0 ? one : -one))]);
    }
  const at = (part: string) => Math.abs(middle([...(parts.get(part) ?? [])]));
  return { all: at('all'), edge: at('edge'), part: Math.max(...[...parts.keys()].map(at)) };
}

/** The pixels that are not the same in both, where `where` asks for them. */
function unlike(a: Decoded, b: Decoded, where: (x: number, y: number) => boolean = () => true): number {
  expect([b.width, b.height]).toEqual([a.width, a.height]);
  let n = 0;
  for (let i = 0; i < a.width * a.height; i++)
    if (
      (a.rgba[i * 4] !== b.rgba[i * 4] ||
        a.rgba[i * 4 + 1] !== b.rgba[i * 4 + 1] ||
        a.rgba[i * 4 + 2] !== b.rgba[i * 4 + 2]) &&
      where(i % a.width, Math.floor(i / a.width))
    )
      n++;
  return n;
}

/** The largest picture of the show on this page, alone. */
async function seen(page: Page, name = ''): Promise<Decoded> {
  const clip = await page.evaluate(() => {
    const all = [...document.querySelectorAll('[data-canvas]')].map((el) => el.getBoundingClientRect());
    const r = all.sort((a, b) => b.width - a.width)[0];
    return { x: r?.x ?? 0, y: r?.y ?? 0, width: r?.width ?? 0, height: r?.height ?? 0 };
  });
  const png = await page.screenshot({ clip, caret: 'hide' });
  if (OUT && name !== '') writeFileSync(join(OUT, `${name.replace(/[ ,.]+/gu, '-')}.png`), png);
  return decodePng(png);
}

test('nothing of the slide shows behind an animated timer: hall, LIVE, a node, a phone; in a corner its own box alone is dark; gone, the slide is whole', async () => {
  test.setTimeout(300_000);
  if (OUT) mkdirSync(OUT, { recursive: true });
  const HELD = { DRASHTI_TEST_CLOCK_HOLD: '1' };
  const main = await launchMain(HELD);
  const node = await launchNode(HELD);
  const phone = await device('chromium');
  const { app, win } = main;
  try {
    const nodeId = await pairNode(main, node);
    await setUpScreen(win, 'Placeholder Hall', 1);
    const displays = () =>
      win.evaluate(
        async (id) =>
          (
            (await (globalThis as PageGlobals).drashti.screens.get()).nodes.find((n) => n.id === id)
              ?.displays ?? []
          ).map((d) => d.id),
        nodeId,
      );
    await expect
      .poll(async () => (await nodesStatus(win)).nodes.find((n) => n.id === nodeId)?.online)
      .toBe(true);
    await expect.poll(async () => (await displays()).length).toBeGreaterThanOrEqual(2);
    await win.evaluate(
      async ({ nodeId, displayId }) => {
        const { screens } = (globalThis as PageGlobals).drashti;
        const group = (await screens.get()).groups.find((g) => g.name === 'Placeholder Hall');
        await screens.assignNodeDisplay(group?.id ?? '', nodeId, displayId);
      },
      { nodeId, displayId: (await displays())[1] ?? -1 },
    );
    const [hall, away] = [await outputPage(app), await outputPage(node.app)];
    await outputReady(hall);
    await nodeScreenReady(await waitsFor(win), away);
    const { base } = await networkOn(win);
    await pairByQr(phone.page, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    for (const page of [hall, away]) {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const cdp = await page.context().newCDPSession(page);
      const size = { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false };
      await cdp.send('Emulation.setDeviceMetricsOverride', size);
    }
    const pages = { hall, LIVE: win, node: away, phone: phone.page };

    // The two pages, as a word processor's PDF.
    const pdf = await app.evaluate(
      async ({ BrowserWindow }, [across, down]) => {
        const page = (black: number) =>
          `<div style="width:1280px;height:720px;overflow:hidden;break-after:page;position:relative;background:#fff">${Array.from(
            { length: across * down },
            (_, k) => [k % across, Math.floor(k / across)] as const,
          )
            .filter(([i, j]) => (i + j) % 2 === black)
            .map(
              ([i, j]) =>
                `<i style="position:absolute;left:${String(i * 40)}px;top:${String(j * 40)}px;width:40px;height:40px;background:#000"></i>`,
            )
            .join('')}</div>`;
        const w = new BrowserWindow({ show: false });
        await w.loadURL(
          `data:text/html,${encodeURIComponent(`<body style="margin:0">${page(1)}${page(0)}`)}`,
        );
        const made = await w.webContents.printToPDF({
          pageSize: { width: 1280 / 96, height: 720 / 96 },
          margins: { top: 0, bottom: 0, left: 0, right: 0 },
          printBackground: true,
        });
        w.destroy();
        return made.toString('base64');
      },
      [ACROSS, DOWN] as const,
    );
    const file = join(mkdtempSync(join(tmpdir(), 'drashti-behind-')), 'Placeholder squares.pdf');
    writeFileSync(file, Buffer.from(pdf, 'base64'));
    const [deck = ''] = await importAndGetIds(win, [file]);
    const slide = async (slideIndex: number, on: Page[]) => {
      await dispatch(win, { type: 'goLive', presentationId: deck, slideIndex });
      for (const page of on)
        await expect
          .poll(async () => Math.sign(Math.round(squares(await seen(page)) / 60)), { timeout: 30_000 })
          .toBe(slideIndex === 0 ? 1 : -1);
    };
    /** The slide itself: more than nothing for the first page, less for the second. */
    const squares = (p: Decoded) => {
      const at = (i: number, j: number) =>
        light(p, Math.round(((i + 0.5) * p.width) / ACROSS), Math.round(((j + 0.5) * p.height) / DOWN));
      return at(0, 0) - at(1, 0) + (at(ACROSS - 2, DOWN - 1) - at(ACROSS - 1, DOWN - 1)) * -1;
    };

    const timer = (look: Partial<AudienceTimerLook>) =>
      win.evaluate(
        async (look) => {
          const { timers } = (globalThis as PageGlobals).drashti;
          const made = await timers.create({
            name: 'Placeholder timer',
            kind: 'countdown',
            durationMs: 300_000,
            targetTime: null,
            allowsOverrun: false,
            look,
          });
          if (!made.ok) throw new Error(made.message);
          return made.id;
        },
        { ...DEFAULT_TIMER_LOOK, digits: 'volcano' as const, ...look },
      );
    const show = async (timerId: string) => {
      await dispatch(win, { type: 'startTimer', timerId });
      await dispatch(win, { type: 'showAudienceTimer', timerId });
      return (await engineState(win)).timers.find((t) => t.id === timerId)?.startedAt ?? 0;
    };
    const faults: string[] = [];

    await slide(0, Object.values(pages));
    const before = await seen(hall, 'hall before');
    for (const [name, page] of Object.entries(pages)) {
      const there = through(await seen(page)).all;
      console.log(`BEHIND ${name}: the slide alone ${there.toFixed(0)}`);
      expect(there, `${name}: the slide's squares are seen when no timer is up`).toBeGreaterThan(200);
      // Each frame from when it is there: how much of the slide its ground hides, and whether it lies over all of it.
      await page.evaluate(() => {
        const frames: Hidden[] = [];
        (globalThis as unknown as { behind: Hidden[] }).behind = frames;
        const look = () => {
          const timer = document.querySelector('[data-layer="timer"]');
          if (timer) document.body.dataset['up'] ??= String(performance.now());
          const at = performance.now() - Number(document.body.dataset['up'] ?? performance.now());
          const ground = timer?.querySelector('[data-timer-show]')?.parentElement ?? null;
          const scene = timer?.closest('[data-canvas]')?.getBoundingClientRect();
          const box = ground?.getBoundingClientRect();
          let hides = ground
            ? Number(/^rgba\(.*, ([\d.]+)\)$/u.exec(getComputedStyle(ground).backgroundColor)?.[1] ?? 1)
            : 0;
          for (let el = ground; el && !el.hasAttribute('data-canvas'); el = el.parentElement)
            hides *= Number(getComputedStyle(el).opacity);
          const bare =
            scene && box
              ? Math.max(
                  box.left - scene.left,
                  box.top - scene.top,
                  scene.right - box.right,
                  scene.bottom - box.bottom,
                )
              : 0;
          if (timer) frames.push({ at, hides, bare });
          if (at < 5000) requestAnimationFrame(look);
        };
        look();
      });
    }
    // Made and put up at once, so its first second is the time alone, as on the day.
    const whole = await timer({});
    const since = (page: Page) =>
      page.evaluate(() => performance.now() - Number(document.body.dataset['up'] ?? Infinity));
    const started = await show(whole);
    await Promise.all(
      Object.entries(pages).map(async ([name, page]) => {
        for (const moment of MOMENTS) {
          await page.waitForFunction(
            (moment) => performance.now() - Number(document.body.dataset['up'] ?? Infinity) >= moment,
            moment,
          );
          const from = await since(page);
          const picture = await seen(page, `${name} ${String(moment)}`);
          const left = through(picture);
          const when = `${name}, ${from.toFixed(0)} to ${(await since(page)).toFixed(0)} ms after it went up`;
          console.log(
            `BEHIND ${when}: ${left.all.toFixed(2)}, its edge ${left.edge.toFixed(2)}, the most in a part ${left.part.toFixed(1)}`,
          );
          // The old ground let 46 of 255 through.
          if (from >= FADED && (left.all > 0.5 || left.edge > 0.5 || left.part > 6))
            faults.push(`${when}: the slide shows through (${JSON.stringify(left)} of 255)`);
        }
        const frames = await page.evaluate(() => (globalThis as unknown as { behind: Hidden[] }).behind);
        const whole = frames.find(({ hides }) => hides === 1)?.at ?? Infinity;
        const later = frames.filter(({ at }) => at >= FADED);
        const bare = later.filter((f) => f.hides < 1 || f.bare > 0.5);
        console.log(
          `BEHIND ${name}: all of the slide hidden after ${whole.toFixed(0)} ms, ${String(frames.length)} frames, ${String(bare.length)} of the ${String(later.length)} after its fade let it through`,
        );
        if (later.length < 20 || bare.length > 0)
          faults.push(
            `${name}: ${String(bare.length)} of ${String(later.length)} frames after its fade do not hide the slide, first ${JSON.stringify(bare[0])}`,
          );
      }),
    );

    /** The hall's and the node's pictures of this moment, over the one page and over the other. */
    const over = async (moment: number, name: string) => {
      const at = async (page: Page, title: string) => {
        await expect(page.locator('[data-layer="timer"] canvas[data-timer-show]')).toHaveAttribute(
          'data-moment',
          String(moment),
        );
        return seen(page, title);
      };
      const both = async (which: string) => {
        await expect(hall.locator('[data-layer="slide"]')).toHaveCount(1);
        await expect(away.locator('[data-layer="slide"]')).toHaveCount(1);
        for (const one of [app, node.app]) await holdClock(one, moment);
        const pictures = [await at(hall, `${name} ${which} hall`), await at(away, `${name} ${which} node`)];
        for (const one of [app, node.app]) await holdClock(one, null);
        return pictures;
      };
      const first = await both('one');
      const gone = await win.evaluate(
        async () =>
          (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.slide?.slide.id,
      );
      await dispatch(win, { type: 'goLive', presentationId: deck, slideIndex: 1 });
      for (const page of [hall, away])
        await expect(page.locator(`[data-slide="${gone ?? ''}"]`)).toHaveCount(0);
      const second = await both('other');
      await dispatch(win, { type: 'goLive', presentationId: deck, slideIndex: 0 });
      return ['the hall', 'the node'].map((screen, i) => ({ screen, one: first[i], other: second[i] }));
    };
    for (const { screen, one, other } of await over(started + 5_300, 'full')) {
      const n = one && other ? unlike(one, other) : -1;
      console.log(`BEHIND ${screen}, full screen: ${String(n)} pixels tell one slide from another`);
      if (n !== 0)
        faults.push(`${screen}, full screen: ${String(n)} pixels tell which slide is behind the timer`);
    }
    await dispatch(win, { type: 'hideAudienceTimer' });
    for (const page of [hall, away]) await expect(page.locator('[data-layer="timer"]')).toHaveCount(0);
    await slide(0, [hall, away]);
    const back = unlike(before, await seen(hall, 'hall after'));
    console.log(`BEHIND the hall once it is gone: ${String(back)} pixels are not the slide's`);
    if (back !== 0)
      faults.push(`the hall, once the timer is gone: ${String(back)} pixels are not the slide's`);

    const small = await timer({ place: 'bottom-right' });
    const from = await show(small);
    await expect(hall.locator('[data-layer="timer"] canvas[data-timer-show]')).toBeVisible();
    // In the picture's own pixels.
    const box = await hall.evaluate((across) => {
      const el = document.querySelector<HTMLElement>(
        '[data-layer="timer"] canvas[data-timer-show]',
      )?.parentElement;
      const r = el?.getBoundingClientRect();
      const scene = el?.closest('[data-canvas]')?.getBoundingClientRect();
      if (!el || !r || !scene) throw new Error('no timer');
      const by = across / scene.width;
      const [l, t] = [(r.left - scene.left) * by, (r.top - scene.top) * by];
      const round = (parseFloat(getComputedStyle(el).borderRadius) * r.width * by) / el.offsetWidth;
      return { l, t, r: l + r.width * by, b: t + r.height * by, round };
    }, before.width);
    const outside = (x: number, y: number) =>
      x < Math.floor(box.l) || y < Math.floor(box.t) || x >= Math.ceil(box.r) || y >= Math.ceil(box.b);
    const inside = (x: number, y: number) => {
      const [dx, dy] = [Math.min(x - box.l, box.r - 1 - x), Math.min(y - box.t, box.b - 1 - y)];
      return dx >= 1 && dy >= 1 && (dx >= box.round || dy >= box.round);
    };
    for (const { screen, one, other } of await over(from + 5_300, 'corner')) {
      if (!one || !other) throw new Error('no picture');
      const [around, own] = [unlike(before, one, outside), unlike(one, other, inside)];
      console.log(
        `BEHIND ${screen}, a corner: ${String(around)} pixels around its box changed, ${String(own)} in it tell one slide from another`,
      );
      if (around !== 0)
        faults.push(`${screen}, in a corner: ${String(around)} pixels outside its box are not the slide's`);
      if (own !== 0)
        faults.push(`${screen}, in a corner: ${String(own)} pixels in its box tell which slide is behind it`);
    }
    expect(faults).toEqual([]);
  } finally {
    await phone.close();
    await node.app.close();
    await app.close();
  }
});
