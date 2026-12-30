import { expect, test, type Page } from '@playwright/test';
import {
  launchApp,
  letTimePass,
  liveWarmUpOver,
  operatorPage,
  operatorReady,
  slidesOf,
  type PageGlobals,
} from '../helpers/helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { decodePng } from '../helpers/seeing/png-decode';

/*
 * The window is calm while something is live (the owner, 23 Dec 2026, of the moving colours: "such design can cause issues
 * while live sabha, distraction"): every light that moves by itself slows down to rest where it stands, and stays there with
 * the screens cleared, as between two kirtans. It goes on from there once nothing has been live for five minutes on end
 * (light-pace.test.ts, by a clock of its own). In Bold, where the most moves, in a colour of each kind: Palace Sunrise's
 * five pools and its run along the metal, the three pools of two of Jewels and metals, and a Shiny with the light over its bar alone.
 */

type Action = Parameters<PageGlobals['drashti']['engine']['dispatch']>[0];
const dispatch = (win: Page, action: Action) =>
  win.evaluate((a) => (globalThis as PageGlobals).drashti.engine.dispatch(a), action);
const html = (win: Page) => win.locator('html');

async function choose(win: Page, id: string): Promise<void> {
  expect(await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), id)).toEqual({
    ok: true,
  });
  await expect(html(win)).toHaveAttribute('data-appearance', id);
}
/** The light over the bar begins its way 2.6 s after Moving is turned on: so a test knows where it is. */
async function movingAgain(win: Page): Promise<void> {
  for (const on of [false, true]) {
    await win.evaluate((to) => (globalThis as PageGlobals).drashti.appearance.setMoving(to), on);
    await expect(html(win)).toHaveAttribute('data-moving', on ? 'on' : 'off');
  }
}

async function shown(run: (win: Page) => Promise<void>): Promise<void> {
  const { app } = await launchApp({
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
  });
  try {
    const win = await operatorPage(app);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await expect(html(win)).toHaveAttribute('data-opened', '');
    await expect(html(win)).toHaveAttribute('data-chip', 'yes');
    await run(win);
  } finally {
    await app.close();
  }
}

/** The light passing over the bar: whether it runs, and how far on its way it is (ms). */
const passing = (win: Page) =>
  win.evaluate(() => {
    const [pass] = document
      .querySelector('[data-look-touch="sweep"]')
      ?.getAnimations()
      .filter((a) => a.playState !== 'finished') ?? [undefined];
    return pass ? { state: pass.playState, at: Number(pass.currentTime) } : null;
  });

/** Pixels of the window that differ between two pictures of it, LIVE's own picture left out. */
function changed(
  a: Buffer,
  b: Buffer,
  live: { x: number; y: number; width: number; height: number },
  wide: number,
) {
  const [one, two] = [decodePng(a), decodePng(b)];
  expect([two.width, two.height]).toEqual([one.width, one.height]);
  const scale = one.width / wide;
  const inLive = (x: number, y: number) =>
    x >= Math.floor(live.x * scale) &&
    x < Math.ceil((live.x + live.width) * scale) &&
    y >= Math.floor(live.y * scale) &&
    y < Math.ceil((live.y + live.height) * scale);
  let count = 0;
  let first = '';
  for (let i = 0; i < one.rgba.length; i += 4) {
    if (
      one.rgba[i] === two.rgba[i] &&
      one.rgba[i + 1] === two.rgba[i + 1] &&
      one.rgba[i + 2] === two.rgba[i + 2]
    )
      continue;
    const x = (i / 4) % one.width;
    const y = Math.floor(i / 4 / one.width);
    if (inLive(x, y)) continue;
    count += 1;
    first ||= `the first at ${String(x)}, ${String(y)}`;
  }
  return count === 0 ? 'none' : `${String(count)} px, ${first}`;
}

// Each colour in a window of its own: in one that has shown something its lights rest for five minutes.
for (const id of ['s51', 's63', 's75', 's31'])
  test(`${id}: with a slide live not one pixel of the window changes in three seconds, outside LIVE’s own picture`, async () => {
    test.setTimeout(240_000);
    await shown(async (win) => {
      // LIVE's own unseen warm-up over first: it goes on beside the show since alpha.33, and as its layers go, the edges
      // of the frame's round corners are drawn 1 or 2 of 255 lighter or darker, which nobody sees.
      await liveWarmUpOver(win);
      await choose(win, id);
      await movingAgain(win);
      // The light over the bar is on its way as the slide goes up, so it too has to come to rest.
      await expect.poll(async () => (await passing(win))?.at ?? 0, { timeout: 10_000 }).toBeGreaterThan(900);
      const moving = await win.screenshot();
      await letTimePass(win, 400, `${id}: its light moves`);
      const live = await win.getByTestId('live-preview').boundingBox();
      const wide = await win.evaluate(() => innerWidth);
      if (!live) throw new Error('LIVE’s picture is not on screen');
      const differs = (a: Buffer, b: Buffer) => changed(a, b, live, wide);
      expect(differs(moving, await win.screenshot()), `${id}: with nothing live its light is seen`).not.toBe(
        'none',
      );
      await slidesOf(win, KIRTAN).first().click();
      await expect(win.locator('#live-preview-title')).toHaveAttribute('data-lit', 'true');
      // The pointer away from what it pressed; LIVE's three breaths and the lights' slowing down over.
      await win.mouse.move(live.x + live.width / 2, live.y + live.height / 2);
      await expect
        .poll(
          () => win.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length),
          { message: `${id}: the breaths have ended`, timeout: 20_000 },
        )
        .toBe(0);
      // The pools are moved by hand, not by an animation: they rest a step before or after the light over the bar does.
      const light = win.getByTestId('moving-light');
      if ((await light.count()) > 0)
        await expect(light, `${id}: its pools rest`).toHaveAttribute('data-rests');
      const pictures = [await win.screenshot()];
      for (let second = 1; second <= 3; second++) {
        await letTimePass(win, 1000, `${id}: a slide is live`);
        pictures.push(await win.screenshot());
      }
      const [first = Buffer.alloc(0), ...later] = pictures;
      expect(
        later.map((picture) => differs(first, picture)),
        `${id}: after 1, 2 and 3 s`,
      ).toEqual(['none', 'none', 'none']);
    });
  });

test('a light slows down where it is and stays there with the screens cleared: no jump, and nothing at all in the first half second after a slide goes up', async () => {
  test.setTimeout(120_000);
  await shown(async (win) => {
    await choose(win, 's75');
    await movingAgain(win);
    await expect.poll(async () => (await passing(win))?.at ?? 0, { timeout: 10_000 }).toBeGreaterThan(300);
    await win.evaluate(() => {
      interface Seen {
        t: number;
        pools: number[][];
        rate: number;
      }
      const seen: Seen[] = [];
      const lit = document.getElementById('live-preview-title');
      const marks: { up?: number; down?: number } = {};
      new MutationObserver(() => {
        marks[lit?.dataset['lit'] === 'true' ? 'up' : 'down'] = performance.now();
      }).observe(lit ?? document.body, { attributes: true, attributeFilter: ['data-lit'] });
      const pools = [...document.querySelectorAll<HTMLElement>('[data-pool]')];
      const look = () => {
        const pass = document.querySelector('[data-look-touch="sweep"]')?.getAnimations()[0];
        seen.push({
          t: performance.now(),
          pools: pools.map((el) => (el.style.transform.match(/-?[\d.]+/gu) ?? []).map(Number)),
          rate: pass?.playState === 'paused' ? 0 : (pass?.playbackRate ?? 1),
        });
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
      Object.assign(globalThis, { calmSeen: seen, calmMarks: marks });
    });
    await letTimePass(win, 700, 'the lights at their whole pace');
    await slidesOf(win, KIRTAN).first().click();
    await letTimePass(win, 4500, 'the lights come to rest');
    const rest = await passing(win);
    expect(rest?.state).toBe('paused');
    expect(rest?.at).toBeGreaterThan(300);
    expect(rest?.at).toBeLessThan(6500);
    await dispatch(win, { type: 'clearAll' });
    await expect(win.locator('#live-preview-title')).toHaveAttribute('data-lit', 'false');
    await letTimePass(win, 3000, 'the screens are cleared, and the lights rest on');
    expect(await passing(win), 'the light over the bar has not moved').toEqual(rest);
    const { seen, marks } = await win.evaluate(() => {
      const w = globalThis as unknown as {
        calmSeen: { t: number; pools: number[][]; rate: number }[];
        calmMarks: { up: number; down: number };
      };
      return { seen: w.calmSeen, marks: w.calmMarks };
    });
    expect(marks.up).toBeGreaterThan(0);
    expect(marks.down).toBeGreaterThan(marks.up);
    // How far the pool that moved the most went between two frames, for each 84 ms step there was time for.
    const steps = seen.slice(1).map((now, i) => {
      const before = seen[i] ?? now;
      const far = Math.max(
        ...now.pools.map((at, n) =>
          Math.hypot(...at.map((v, axis) => v - (before.pools[n]?.[axis] ?? Number.NaN))),
        ),
      );
      return { t: now.t, far, each: far / Math.ceil((now.t - before.t) / 84 + 0.01) };
    });
    const between = (from: number, to: number) => steps.filter(({ t }) => t >= from && t < to);
    const most = (part: typeof steps) => Math.max(...part.map(({ each }) => each));
    const count = (part: typeof steps) => part.filter(({ far }) => far > 0).length;
    const whole = most(between(0, marks.up));
    expect(whole, 'they moved').toBeGreaterThan(0.05);
    // As before in the first half second: the same steps, no more of them, and the light over the bar untouched.
    // Six in 450 ms, one each 84 ms. The first frame after the slide went up also shows a step due since the frame
    // before it: on a busy computer that one is long ago, so the time counted is the frames' own, from that one on.
    const after = between(marks.up, marks.up + 450);
    const since = seen.filter(({ t }) => t < marks.up).at(-1)?.t ?? marks.up;
    const time = (after.at(-1)?.t ?? marks.up) - since;
    expect(count(after), `steps in ${time.toFixed(0)} ms`).toBeLessThanOrEqual(
      Math.max(6, Math.floor(time / 84) + 1),
    );
    expect(count(after), 'they go on for that while').toBeGreaterThan(0);
    expect(
      seen.filter(({ t }) => t >= marks.up && t < marks.up + 450).every(({ rate }) => rate === 1),
      'the light over the bar goes on untouched',
    ).toBe(true);
    // No jump anywhere on the way to rest (their pace turns a little by itself, so a fifth more is allowed).
    expect(most(between(marks.up, Infinity)), 'no step longer than their own').toBeLessThanOrEqual(
      whole * 1.2,
    );
    // At rest: nothing at all, with the slide up and three seconds after Clear all.
    expect(between(marks.down, Infinity).at(-1)?.t, 'looked at for three seconds more').toBeGreaterThan(
      marks.down + 2900,
    );
    expect(count(between(marks.up + 3500, Infinity)), 'at rest, and still so').toBe(0);
  });
});
