import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
  TIMER_DIGITS,
} from '../../../../src/shared/messages-and-timers/timer-look';
import { type Decoded, decodePng } from '../../helpers/seeing/png-decode';
import {
  launchApp,
  letTimePass,
  openSection,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
  slidesOf,
} from '../../helpers/helpers';
import { dispatch } from '../../helpers/seeing/hall-looks';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../../helpers/shows/placeholder-show';
import { engineState, holdClock } from '../../helpers/shows/placeholder-slides';

/*
 * The timers and the LIVE mark, as people see them who do not tell red from green, or blue from yellow, or see no colour
 * at all; and who asked their computer to hold still (alpha.31, the hard tests of 23 Dec 2026).
 *
 * How far a timer's figures stand out is read from two pictures that show other figures and are otherwise the same: where
 * they differ, one of them has a figure's stroke and the other what is behind it. A scene that goes on with the time (the
 * flight over its valley, a lamp lit for every moment gone) is not the same some seconds later: so each is read twice, a
 * few seconds apart, and as a longer and a shorter timer with the same share of its time left, where such a scene stands
 * at the same place; the pair of which less is another picture is the one the figures are read from.
 */
const OUT = process.env['A31_OUT'] ?? join('test-results', 'a31-eyes');
const EYES = ['none', 'protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia'] as const;

const linear = Float64Array.from({ length: 256 }, (_, v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const lightAt = (p: Decoded, at: number) =>
  0.2126 * (linear[p.rgba[at] ?? 0] ?? 0) +
  0.7152 * (linear[p.rgba[at + 1] ?? 0] ?? 0) +
  0.0722 * (linear[p.rgba[at + 2] ?? 0] ?? 0);
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** What each kind of eyes sees of a colour, in light (Machado, Oliveira and Fernandes 2009, the whole deficiency). */
const SEES: Record<(typeof EYES)[number], readonly number[]> = {
  none: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
  achromatopsia: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722],
};
const seenBy = (eyes: (typeof EYES)[number], p: Decoded, at: number) => {
  const [r, g, b] = [0, 1, 2].map((i) => linear[p.rgba[at + i] ?? 0] ?? 0) as [number, number, number];
  const m = SEES[eyes];
  const of = (row: number) =>
    Math.min(1, Math.max(0, (m[row] ?? 0) * r + (m[row + 1] ?? 0) * g + (m[row + 2] ?? 0) * b));
  return 0.2126 * of(0) + 0.7152 * of(3) + 0.0722 * of(6);
};

/** Where the two differ: how many pixels, and how far apart the middle one and the furthest tenth are, for these eyes. */
function apart(
  a: Decoded,
  b: Decoded,
  eyes: (typeof EYES)[number] = 'none',
): { n: number; middle: number; most: number } {
  const all: number[] = [];
  for (let at = 0; at < a.width * a.height * 4; at += 4) {
    const colour =
      Math.abs((a.rgba[at] ?? 0) - (b.rgba[at] ?? 0)) +
      Math.abs((a.rgba[at + 1] ?? 0) - (b.rgba[at + 1] ?? 0)) +
      Math.abs((a.rgba[at + 2] ?? 0) - (b.rgba[at + 2] ?? 0));
    if (colour > 24) all.push(ratio(seenBy(eyes, a, at), seenBy(eyes, b, at)));
  }
  all.sort((x, y) => x - y);
  return {
    n: all.length,
    middle: all[Math.floor(all.length / 2)] ?? 1,
    most: all[Math.floor(all.length * 0.9)] ?? 1,
  };
}

let app: ElectronApplication;
let win: Page;
let hall: Page;
test.beforeAll(async () => {
  test.setTimeout(240_000);
  mkdirSync(OUT, { recursive: true });
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' }, undefined, {}, [
    '--force-color-profile=srgb',
  ]));
  win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  await setUpPlaceholderShow(win);
  hall = await outputPage(app);
  await outputReady(hall);
  await hall.emulateMedia({ reducedMotion: 'reduce' });
  await win.emulateMedia({ reducedMotion: 'reduce' });
  const cdp = await hall.context().newCDPSession(hall);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 960,
    height: 540,
    deviceScaleFactor: 1,
    mobile: false,
  });
});
test.afterAll(async () => {
  await holdClock(app, null).catch(() => undefined);
  await app.close();
});

const timer = (name: string, look: Partial<AudienceTimerLook>, durationMs: number) =>
  win.evaluate(
    async ({ name, look, durationMs }) => {
      const made = await (globalThis as PageGlobals).drashti.timers.create({
        name,
        kind: 'countdown',
        durationMs,
        targetTime: null,
        allowsOverrun: false,
        look,
      } as never);
      if (!made.ok) throw new Error(made.message);
      return made.id;
    },
    { name, look: { ...DEFAULT_TIMER_LOOK, ...look }, durationMs },
  );
const startedAt = async (id: string) => {
  const at = (await engineState(win)).timers.find((t) => t.id === id)?.startedAt;
  if (at == null) throw new Error('not started');
  return at;
};

test('the figures of every timer animation stand out for every eye, as it runs, in its warning and at its last seconds', async () => {
  test.setTimeout(900_000);
  const faults: string[] = [];
  const lines: string[] = [];
  const picture = async () => {
    await letTimePass(hall, 260, 'it is drawn for the moment held');
    return hall.screenshot({ caret: 'hide' });
  };
  // Moments of the longer timer: with 1:09 and 1:02, and with 9 and 6 left; the shorter has 1:02 and 8 at the first ones.
  const [LONG, SHORT] = [120_000, 108_000];
  const MOMENTS = [
    ['as it runs', 51_500, 58_500],
    ['at its last seconds', 111_500, 114_500],
  ] as const;
  for (const digits of TIMER_DIGITS) {
    /** Up in the hall; and its picture at a moment of its own time. */
    const up = async (durationMs: number) => {
      const id = await timer(`Placeholder ${digits}`, { digits, label: '' }, durationMs);
      await dispatch(win, { type: 'startTimer', timerId: id });
      await dispatch(win, { type: 'showAudienceTimer', timerId: id });
      const from = await startedAt(id);
      // Until its picture is there the time stands in plain figures: what is measured is the animation.
      if (digits !== 'letters' && digits !== 'dots')
        await expect(hall.locator(`canvas[data-timer-show="${digits}"]`)).toBeVisible({ timeout: 60_000 });
      return {
        at: async (ms: number) => {
          await holdClock(app, from + ms);
          return picture();
        },
        away: async () => {
          await holdClock(app, null);
          await dispatch(win, { type: 'hideAudienceTimer' });
          await dispatch(win, { type: 'resetTimer', timerId: id });
        },
      };
    };
    const long = await up(LONG);
    const seen: { when: string; one: Decoded; later: Decoded }[] = [];
    for (const [when, a, b] of MOMENTS) {
      const one = await long.at(a);
      if (when !== 'as it runs' || digits !== 'letters')
        writeFileSync(join(OUT, `${digits}-${when.replace(/ /gu, '-')}.png`), one);
      seen.push({ when, one: decodePng(one), later: decodePng(await long.at(b)) });
    }
    await long.away();
    const short = await up(SHORT);
    for (const [i, { when, one, later }] of seen.entries()) {
      const same = decodePng(await short.at(((MOMENTS[i]?.[1] ?? 0) * SHORT) / LONG));
      const pairs = { later: apart(one, later).n, 'as far': apart(one, same).n };
      const how = pairs['as far'] < pairs.later ? 'as far' : 'later';
      for (const eyes of EYES) {
        const { n, middle, most } = apart(one, how === 'later' ? later : same, eyes);
        lines.push(
          `${digits}, ${when}, ${eyes}: ${String(n)} px, middle ${middle.toFixed(1)}, most ${most.toFixed(1)} (${how}; ${JSON.stringify(pairs)})`,
        );
        if (n < 150 || Math.min(...Object.values(pairs)) < 150)
          faults.push(`${digits}, ${when}, ${eyes}: no other figures were seen`);
        // Large figures need 3 to 1 (WCAG 1.4.3); the whole of the strokes, but for their soft edges.
        else if (most < 3)
          faults.push(`${digits}, ${when}, ${eyes}: its figures stand out by ${most.toFixed(1)} only`);
      }
    }
    await short.away();
    // After each: a run cut short still says what it saw.
    writeFileSync(join(OUT, 'figures.txt'), lines.join('\n'));
  }
  expect(faults).toEqual([]);
});

test('what is LIVE is told from what is not by every eye, and never by a colour alone', async () => {
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  const cdp = await win.context().newCDPSession(win);
  const slides = slidesOf(win, KIRTAN);
  const faults: string[] = [];
  const shot = async (eyes: (typeof EYES)[number], at: number) => {
    await cdp.send('Emulation.setEmulatedVisionDeficiency', { type: eyes });
    await win.mouse.move(1, 1);
    await letTimePass(win, 300, 'the row is drawn');
    const box = await slides.nth(at).boundingBox();
    if (!box) throw new Error('no row');
    return { box, png: decodePng(await win.screenshot({ clip: box, caret: 'hide' })) };
  };
  for (const eyes of EYES) {
    await slides.nth(1).click();
    await expect(slides.nth(1)).toHaveAttribute('aria-current', 'true');
    const live = await shot(eyes, 1);
    await slides.nth(0).click();
    await expect(slides.nth(1)).not.toHaveAttribute('aria-current', 'true');
    const off = await shot(eyes, 1);
    let strong = 0;
    for (let at = 0; at < live.png.width * live.png.height * 4; at += 4)
      if (ratio(lightAt(live.png, at), lightAt(off.png, at)) >= 3) strong++;
    // A line of 2 px down its shorter side, at the least.
    const scale = live.png.width / live.box.width;
    const share = strong / (scale * scale) / (2 * Math.min(live.box.width, live.box.height));
    if (share < 0.9)
      faults.push(`${eyes}: the live slide's mark is ${share.toFixed(2)} of a 2 px line at 3 to 1`);
  }
  await cdp.send('Emulation.setEmulatedVisionDeficiency', { type: 'none' });
  // In words as well.
  await expect(win.getByTestId('live-status').locator('[data-badge]').first()).toHaveText('Live');
  await expect(slides.nth(0)).toHaveAttribute('aria-current', 'true');
  expect(faults).toEqual([]);
});

test('twenty running timers and their gallery with reduced motion: nothing moves but the figures', async () => {
  test.setTimeout(300_000);
  const ids: string[] = [];
  for (const [i, digits] of TIMER_DIGITS.slice(2).entries())
    ids.push(await timer(`Placeholder still ${String(i)}`, { digits, label: '' }, 600_000));
  for (const id of ids) await dispatch(win, { type: 'startTimer', timerId: id });
  await openSection(win, 'timers');
  await win.mouse.move(1, 1);
  const faults: string[] = [];
  /**
   * The pictures of a page over two seconds: they must all be one. The outputs' clock is held; the operator window's runs
   * on, so there the figures themselves and the show's own pictures are left out (and there must be some).
   */
  const oneBy = async (page: Page, where: string, counts = false) => {
    const out = counts
      ? await page.evaluate(() => {
          const boxes = [...document.querySelectorAll('[data-a11y-picture], [data-testid="scene"]')];
          const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          let figures = 0;
          for (let n = words.nextNode(); n; n = words.nextNode())
            if (/^\s*-?\d+(:\d+)*\s*$/u.test(n.textContent ?? '') && n.parentElement) {
              boxes.push(n.parentElement);
              figures += 1;
            }
          const all = boxes.map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
          return { figures, width: innerWidth, boxes: all.map((r) => [r.left, r.top, r.right, r.bottom]) };
        })
      : { figures: 0, width: 1, boxes: [] };
    if (counts) expect(out.figures, `${where}: figures that count`).toBeGreaterThan(5);
    const without = (png: Decoded) => {
      const scale = png.width / out.width;
      for (const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] of out.boxes)
        for (
          let y = Math.max(0, Math.floor((y0 - 2) * scale));
          y < Math.min(png.height, (y1 + 2) * scale);
          y++
        )
          png.rgba.fill(
            0,
            (y * png.width + Math.max(0, Math.floor((x0 - 2) * scale))) * 4,
            (y * png.width + Math.min(png.width, Math.ceil((x1 + 2) * scale))) * 4,
          );
      return png;
    };
    const one = await page.screenshot({ caret: 'hide' });
    const first = without(decodePng(one));
    for (let i = 0; i < 6; i++) {
      await letTimePass(page, 330, 'time for something to move');
      const other = await page.screenshot({ caret: 'hide' });
      const seen = apart(first, without(decodePng(other)));
      if (seen.n > 0) {
        const name = where.replace(/[ ,]+/gu, '-');
        writeFileSync(join(OUT, `${name}-1.png`), one);
        writeFileSync(join(OUT, `${name}-2.png`), other);
        faults.push(`${where}: ${String(seen.n)} pixels changed (${name}-1.png, -2.png)`);
        return;
      }
    }
  };
  const running = (page: Page) =>
    page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running')
        .map(
          (a) =>
            `${(a.effect as KeyframeEffect | null)?.target?.closest('[data-testid]')?.getAttribute('data-testid') ?? '?'} ${a instanceof CSSAnimation ? a.animationName : ''}`,
        ),
    );
  for (const [i, id] of ids.entries()) {
    await dispatch(win, { type: 'showAudienceTimer', timerId: id });
    await expect(hall.locator('[data-layer="timer"]')).toHaveCount(1);
    // By when it went up, not when it was started: all twenty have run since then, and before it goes up nothing is there.
    const shown = (await engineState(win)).layers.timer?.shownAt;
    if (shown == null) throw new Error('not shown');
    await holdClock(app, shown + 2_500);
    // Figures are drawn as their next second comes, so they may be a second late for the clock that is held.
    await letTimePass(hall, 1500, 'it has come on, for the moment that is held');
    await oneBy(hall, `the hall, ${TIMER_DIGITS[i + 2] ?? ''}`);
    // It stands still because it is held, not because nothing is there: a later moment is another picture.
    const now = decodePng(await hall.screenshot({ caret: 'hide' }));
    await holdClock(app, shown + 13_500);
    const later = await expect
      .poll(async () => apart(now, decodePng(await hall.screenshot({ caret: 'hide' }))).n, { timeout: 4000 })
      .toBeGreaterThan(150)
      .then(
        () => true,
        () => false,
      );
    if (!later)
      faults.push(
        `the hall, ${TIMER_DIGITS[i + 2] ?? ''}: eleven seconds later it is the same picture: nothing was seen`,
      );
    await holdClock(app, shown + 2_500);
    if (i === 0) await oneBy(win, 'the window with twenty timers', true);
    for (const [page, name] of [
      [win, 'the window'],
      [hall, 'the hall'],
    ] as const)
      faults.push(...(await running(page)).map((a) => `${name}, ${TIMER_DIGITS[i + 2] ?? ''}: ${a} runs`));
    await holdClock(app, null);
  }
  await dispatch(win, { type: 'hideAudienceTimer' });
  expect([...new Set(faults)]).toEqual([]);
});
