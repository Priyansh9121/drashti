import { DEFAULT_DARK, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APPROVED_COLOURS_30 } from '../../../src/shared/appearance/colours/approved-look';
import { FOLLOW } from '../../../src/shared/appearance/colours/appearances';
import { failuresOf, flashWindow, type Results } from '../flash/flash';
import {
  chooseMenuItem,
  holdStill,
  launchApp,
  operatorPage,
  operatorReady,
  OWN_APPEARANCE,
  type PageGlobals,
} from '../helpers/helpers';
import { logText } from '../helpers/log-lines';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { nativePartsFollow } from '../helpers/native-parts';

/*
 * Moving colours (Session 60, the owner's Q60-36 (3), his motion safety rule "Yes, A" and Q60-45; and the owner's
 * "rich movable colours", 23 Dec 2026): soft lights behind the panels in Signature and in Jewels and metals, a light
 * along the metal under the top bar, and one that passes over a shiny top bar. Behind every word and every control,
 * never on LIVE or the show's controls, by transform and opacity alone; never without a graphics chip (CI's Windows
 * draws without one: there it must never move), and Moving: Off, interface motion Off and Reduce motion hold it still,
 * as does streaming or recording on a slow computer (four logical cores or fewer); it comes back by itself. While
 * anything is live, on air or recorded, every light rests where it is, on every computer (live-calm.spec.ts has the
 * window's pixels). A still colour never draws it. Placeholder content only; recording into a folder of the test's own,
 * never to the internet.
 *
 * alpha.29 had no moving colour set, so its tests of what moves were retired (16 Dec); alpha.31's shiny colours bring
 * them back here, in the new lights' own terms. A saved alpha.28 choice other than Black or White is still read as
 * Follow the computer (migrateLegacyColourChoice), which opens in the first dark or the first light colour of the list,
 * as anyone's on a new computer: since 25 Dec 2026 the night and the day of glass, which stand still by the owner's own
 * pictures. The five black and white of Signature stood still for part of 23 Dec 2026 (the
 * owner: what moves "can cause issues while live sabha, distraction"); that evening he asked for "the button and shiny and
 * other required animations in all appearances", so a light passes over their bar too, and rests while anything is live.
 */

/** The one of Signature whose light moves behind the panels: Palace Sunrise. */
const MOVER = 's75';

const html = (win: Page) => win.locator('html');

/** The window has opened settled (ui/movement/motion.ts): only then may anything move. */
async function opened(win: Page): Promise<void> {
  await expect(html(win)).toHaveAttribute('data-opened', '');
}

/** Where each light is, with its strength: the pools behind the panels, and the run along the metal. */
const lights = (win: Page) =>
  win.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.light31 [data-pool], .light31[data-run31] > span')].map(
      (el) => `${el.style.transform} ${el.style.opacity}`,
    ),
  );
/** The light that passes over the bar has its layer only while it may move. */
const passing = (win: Page) => win.getByTestId('look-motion-header');
/** Touches of a look animating anywhere (Web Animations). */
const touches = (win: Page) =>
  win.evaluate(
    () =>
      document.getAnimations().filter((a) => {
        const target = (a.effect as KeyframeEffect | null)?.target ?? null;
        return target !== null && target.closest('[data-touch-layer], .light31') !== null;
      }).length,
  );

/** Every light moves (none is left standing), and the bar's own passing light has its layer. */
async function expectMoving(win: Page, count: number, why: string): Promise<void> {
  await expect(passing(win), why).toHaveCount(1);
  await expect.poll(async () => (await lights(win)).length, why).toBe(count);
  const before = await lights(win);
  await expect.poll(async () => (await lights(win)).filter((at, n) => at === before[n]), why).toEqual([]);
}

/** Every light rests where it is, and nothing passes over the bar. */
async function expectHeld(win: Page, count: number, why: string): Promise<void> {
  await expect(passing(win), why).toHaveCount(0);
  const before = await lights(win);
  expect(before, why).toHaveLength(count);
  await holdStill(
    async () =>
      JSON.stringify(await lights(win)) === JSON.stringify(before) &&
      (await passing(win).count()) === 0 &&
      (await touches(win)) === 0,
    1500,
    why,
  );
}

/**
 * The show is on, or was in the last five minutes: every light rests where it is, and so does the bar's own, whose layer
 * stays (light-pace.ts). It has half a second untouched and a second and a half to slow down in; then nothing of it
 * moves at all.
 */
async function expectResting(win: Page, count: number, why: string): Promise<void> {
  const facts = async () =>
    JSON.stringify([
      await lights(win),
      await win.evaluate(() =>
        document.getAnimations().flatMap((a) => {
          const target = (a.effect as KeyframeEffect | null)?.target ?? null;
          return target?.closest('[data-touch-layer], .light31') && a.playState !== 'finished'
            ? [`${a.playState} ${String(a.currentTime)}`]
            : [];
        }),
      ),
    ]);
  let before = '';
  await expect
    .poll(
      async () => {
        const earlier = before;
        before = await facts();
        return before === earlier && !before.includes('running');
      },
      { message: `${why}: every light slows down to rest`, intervals: [500] },
    )
    .toBe(true);
  expect(await lights(win), why).toHaveLength(count);
  await holdStill(async () => (await facts()) === before, 1500, why);
}

/** Palace Sunrise: five pools and the run; Jewels and metals: three pools; every other shiny one: only the bar's. */
const PALACE = 6;
const JEWELS = 3;
const choose = async (win: Page, id: string) => {
  expect(await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), id)).toEqual({
    ok: true,
  });
  await expect(html(win)).toHaveAttribute('data-appearance', id);
};

/** The tests' chip switch (stream-warm.spec.ts's WITH_A_CHIP): so a missing chip never holds a live look here. */
const WITH_A_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };

test('a saved alpha.28 live appearance (Diwali, Moving On) opens without error as the first dark or light colour by the computer, still as glass is, and a colour that moves moves', async () => {
  // alpha.28's own file, as its writeAppearance wrote it (d516cc4d0 "Release 1.0.0-alpha.28": no arrangement, no
  // colourState), Diwali chosen (a live look: its glow in the header, its light on the surfaces) and Moving On. In Ek,
  // so the file is seen read: one set aside starts in Saral (CHANGES-29 Colour §4: "Saral, Ek and Rekha are
  // untouched").
  const userData = mkdtempSync(join(tmpdir(), 'drashti-e2e-'));
  writeFileSync(
    join(userData, 'drashti-appearance.json'),
    JSON.stringify(
      {
        version: 1,
        choice: 'diwali',
        motion: 'calm',
        layout: 'ek',
        own: [],
        seconds: {},
        moving: true,
        favourites: [],
      },
      null,
      2,
    ),
  );
  // Its own appearance (not the run's switch), with a graphics chip, Calm and no Reduce motion: nothing holds its light
  // (shared/appearance/drawing/moving.ts movingNow).
  const { app } = await launchApp({ ...OWN_APPEARANCE, ...WITH_A_CHIP }, userData);
  try {
    const win = await operatorPage(app);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await operatorReady(win);
    await opened(win);
    await expect(html(win)).toHaveAttribute('data-chip', 'yes');
    await expect(html(win)).toHaveAttribute('data-window-visible', 'yes');
    // Opened without error: the file read, never set aside or said unreadable, its settings kept.
    expect(readdirSync(userData).filter((name) => name.startsWith('drashti-appearance.unreadable'))).toEqual(
      [],
    );
    expect(logText(userData)).not.toContain('drashti-appearance.json could not be read');
    await expect(html(win)).toHaveAttribute('data-layout', 'saral');
    await expect(html(win)).toHaveAttribute('data-interface-motion', 'calm');
    await expect(html(win)).toHaveAttribute('data-moving', 'on');
    // Follow the computer (59c653fd4), so the first dark colour on a dark computer and the first light one on a light one.
    const computer = await app.evaluate(({ nativeTheme }) => ({
      source: nativeTheme.themeSource,
      dark: nativeTheme.shouldUseDarkColors,
    }));
    expect(computer.source).toBe('system');
    const first = computer.dark ? DEFAULT_DARK : DEFAULT_LIGHT;
    await expect(html(win)).toHaveAttribute('data-appearance', first.id);
    // Of glass since 25 Dec 2026 (the owner's recordings): its light is painted and stands still, with Moving On too.
    await expect(html(win)).toHaveAttribute('data-look-motion', '');
    await expect(win.locator('.light31')).toHaveCount(0);
    await expectHeld(win, 0, `${first.id}: a colour of glass moves nothing`);
    // No error notice: none in the operator window's notice place (Pro's, in the tool slot: ArrangementNotices.tsx;
    // a warning's or an error's card is an alert, Notice.tsx and StatusBar.tsx NoticeCard), none in the Appearance
    // window, which has Follow chosen, Moving On and says that the shown colour is still, and offers no Diwali.
    const notices = win.locator('[data-arrangement-slot="tool"] [data-testid="notice-place"]');
    await expect(notices).toHaveCount(1);
    await expect(notices.getByRole('alert')).toHaveCount(0);
    await chooseMenuItem(app, 'appearance-window');
    const sheet = win.getByTestId('appearance-dialog');
    await expect(sheet).toBeVisible();
    const follow = sheet.locator(`[data-testid="appearance-choice"][data-choice="${FOLLOW}"]`);
    await expect(follow).toHaveAttribute('aria-checked', 'true');
    await expect(follow).toContainText(`(now ${first.name})`);
    await expect(sheet.locator('[data-testid="appearance-choice"][aria-checked="true"]')).toHaveCount(1);
    await expect(sheet.getByRole('switch', { name: 'Moving' })).toHaveAttribute('aria-checked', 'true');
    await expect(sheet.getByTestId('appearance-moving-words')).toContainText(`${first.name} is still.`);
    await expect(sheet.locator('[data-choice="diwali"]')).toHaveCount(0);
    await expect(sheet.getByTestId('appearance-problem')).toHaveCount(0);
    await expect(sheet.getByRole('alert')).toHaveCount(0);
    // The computer turning dark, then light (Electron's own setting stands in for it): each as still.
    for (const [source, set] of [
      ['dark', DEFAULT_DARK],
      ['light', DEFAULT_LIGHT],
    ] as const) {
      await app.evaluate(({ nativeTheme }, s) => {
        nativeTheme.themeSource = s;
      }, source);
      await expect(html(win)).toHaveAttribute('data-appearance', set.id);
      await expect(follow).toContainText(`(now ${set.name})`);
      await expect(sheet.getByTestId('appearance-moving-words')).toContainText(`${set.name} is still.`);
      await expect(html(win)).toHaveAttribute('data-moving', 'on');
      await expect(html(win)).toHaveAttribute('data-look-motion', '');
      await expectHeld(win, 0, `${set.id}: a colour of glass moves nothing`);
    }
    // The Moving On that was kept is at work: the first black and white of metal have their light as they are chosen.
    for (const id of ['s76', 's79']) {
      await choose(win, id);
      await expect(html(win)).toHaveAttribute('data-look-motion', 'sweep');
      await expect(sheet.getByTestId('appearance-moving-words')).toContainText(
        'moves: a soft light passes over the top bar.',
      );
      await expectMoving(win, 0, `${id}: the light over its bar, and no other`);
    }
  } finally {
    await app.close();
  }
});

test('Moving: Off, interface motion Off and Reduce motion hold every light where it is, and it comes back by itself', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ ...WITH_A_CHIP, DRASHTI_TEST_MOTION_AT_START: 'calm' });
  try {
    const win = await operatorPage(app);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await operatorReady(win);
    await opened(win);
    for (const [id, count] of [
      [MOVER, PALACE],
      ['s55', JEWELS],
      ['s31', 0],
    ] as const) {
      await choose(win, id);
      await expectMoving(win, count, `${id}: moves`);
      const setMoving = (on: boolean) =>
        win.evaluate((v) => (globalThis as PageGlobals).drashti.appearance.setMoving(v), on);
      await setMoving(false);
      await expect(html(win)).toHaveAttribute('data-moving', 'off');
      await expectHeld(win, count, `${id}: Moving Off`);
      await setMoving(true);
      await expectMoving(win, count, `${id}: Moving On again`);
      const setMotion = (motion: 'off' | 'calm') =>
        win.evaluate((v) => (globalThis as PageGlobals).drashti.appearance.setMotion(v), motion);
      await setMotion('off');
      await expect(html(win)).toHaveAttribute('data-interface-motion', 'off');
      await expectHeld(win, count, `${id}: interface motion Off`);
      await setMotion('calm');
      await expectMoving(win, count, `${id}: interface motion Calm again`);
      await win.emulateMedia({ reducedMotion: 'reduce' });
      await expectHeld(win, count, `${id}: the computer reduces motion`);
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      await expectMoving(win, count, `${id}: motion allowed again`);
    }
    // The two simple ones have none at all.
    for (const id of ['s01', 's02']) {
      await choose(win, id);
      await expect(html(win)).toHaveAttribute('data-look-motion', '');
      await expect(win.locator('.light31')).toHaveCount(0);
      await expectHeld(win, 0, `${id}: a still colour draws no light`);
    }
  } finally {
    await app.close();
  }
});

/** What runs in the window by itself; a press's own answer and LIVE's three beats end (ui/drawing/signature.ts). */
const running = (win: Page) =>
  win.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);

test('the black and white of Signature stand completely still while a slide is live, the light over their bar too: not one pixel of the window changes', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ ...WITH_A_CHIP, DRASHTI_TEST_MOTION_AT_START: 'calm' });
  try {
    const win = await operatorPage(app);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await operatorReady(win);
    await opened(win);
    // Five since the owner took Black Platinum out (23 Dec 2026).
    const five = APPROVED_COLOURS_30.filter((c) => c.group === 'Signature' && c.id !== MOVER);
    expect(five).toHaveLength(5);
    // The light is on its way over the bar as the slide goes up, so it has to come to rest there.
    await choose(win, five[0]?.id ?? '');
    const pass = () =>
      win.evaluate(() => {
        const [a] = document.querySelector('[data-look-touch="sweep"]')?.getAnimations() ?? [];
        return a ? { state: a.playState, at: Number(a.currentTime) } : null;
      });
    await expect
      .poll(async () => (await pass())?.at ?? 0, {
        message: 'the light passes over the bar',
        timeout: 10_000,
      })
      .toBeGreaterThan(900);
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const [p] = await d.library.listPresentations();
      await d.engine.dispatch({ type: 'goLive', presentationId: p?.id ?? '', slideIndex: 0 });
    });
    // LIVE's warm-up draws under its show in small lots (alpha.33): a colour may be one step off for the frame it is in.
    await expect(win.locator('[data-testid="live-preview"] [data-warm-up]')).toHaveCount(0, {
      timeout: 60_000,
    });
    for (const { id, name } of five) {
      await choose(win, id);
      await expect(html(win)).toHaveAttribute('data-moving', 'on');
      await expect(html(win)).toHaveAttribute('data-look-motion', 'sweep');
      await expect(win.locator('.light31')).toHaveCount(0);
      await nativePartsFollow(app, win);
      await expect
        .poll(() => running(win), { message: `${name}: LIVE's beats have ended, and the light rests` })
        .toBe(0);
      expect((await pass())?.state, `${name}: the light stands where it was`).toBe('paused');
      const before = await win.screenshot();
      await holdStill(async () => (await running(win)) === 0, 1500, `${name}: nothing starts by itself`);
      expect(before.equals(await win.screenshot()), `${name}: the same picture 1.5 s later`).toBe(true);
    }
  } finally {
    await app.close();
  }
});

test('the light lies behind every word and control in Pro and Simple Mode, takes no press, moves by transform and opacity alone, and is gone in forced colours and with more contrast', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ ...WITH_A_CHIP, DRASHTI_TEST_MOTION_AT_START: 'calm' });
  try {
    const win = await operatorPage(app);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await operatorReady(win);
    await opened(win);
    for (const mode of ['pro', 'simple'] as const) {
      if (mode === 'simple') {
        await win.getByTestId('simple-mode-switch').dblclick();
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      } else await choose(win, MOVER);
      await expectMoving(win, PALACE, `${mode}: moves`);
      const got = await win.evaluate(() => {
        const layers = [...document.querySelectorAll<HTMLElement>('.light31, [data-touch-layer]')];
        const facts = layers.map((el) => ({
          hidden: el.getAttribute('aria-hidden'),
          inert: el.inert,
          press: getComputedStyle(el).pointerEvents,
        }));
        const over: string[] = [];
        let read = 0;
        // Drawn over it, not only pressed through it: with the lights able to be found, the control still comes first.
        for (const layer of layers) {
          layer.inert = false;
          layer.style.pointerEvents = 'auto';
        }
        const controls = 'button, input, select, textarea, a[href], [role], h1, h2, h3, [data-badge]';
        for (const el of document.querySelectorAll<HTMLElement>(controls)) {
          const box = el.getBoundingClientRect();
          if (box.width < 2 || box.height < 2 || el.closest('.light31, [data-touch-layer]')) continue;
          if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
          const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
          read += 1;
          if (document.elementFromPoint(x, y)?.closest('.light31, [data-touch-layer]'))
            over.push(`${el.tagName} ${el.dataset['testid'] ?? el.textContent.slice(0, 24)}`);
        }
        for (const layer of layers) {
          layer.inert = true;
          layer.style.pointerEvents = '';
        }
        return {
          read,
          over,
          facts,
          // A script's own styles are a light's place and strength alone (its size is set once).
          styles: [...document.querySelectorAll<HTMLElement>('[data-pool], [data-run31] > span')].flatMap(
            (el) =>
              [...el.style].filter(
                (p) => !['transform', 'opacity', 'left', 'top', 'width', 'height'].includes(p),
              ),
          ),
        };
      });
      expect(got.read, `${mode}: controls and headings were asked`).toBeGreaterThan(20);
      expect(got.over, `${mode}: nothing under a light`).toEqual([]);
      expect(got.facts, mode).toEqual(
        Array.from({ length: 3 }, () => ({ hidden: 'true', inert: true, press: 'none' })),
      );
      expect(got.styles, mode).toEqual([]);
      for (const [what, on, off] of [
        ['more contrast', { contrast: 'more' }, { contrast: 'no-preference' }],
        ['forced colours', { forcedColors: 'active' }, { forcedColors: 'none' }],
      ] as const) {
        await win.emulateMedia(on);
        for (const layer of await win.locator('.light31').all())
          await expect(layer, `${mode}, ${what}`).toBeHidden();
        await win.emulateMedia(off);
      }
      await expectMoving(win, PALACE, `${mode}: moves again`);
    }
  } finally {
    await app.close();
  }
});

/** What of the light asks for a layer of its own, or would be given one (a 3D transform). */
const layersAsked = (win: Page) =>
  win
    .locator('.light31 > canvas, .light31[data-run31] > span')
    .evaluateAll((all) =>
      all.map((el) => [
        getComputedStyle(el).willChange,
        /3d|translateZ/iu.test((el as HTMLElement).style.transform),
      ]),
    );

test('without a graphics chip no light moves, and none of it is a layer of its own', async () => {
  const { app } = await launchApp({
    DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software',
    DRASHTI_TEST_MOTION_AT_START: 'calm',
  });
  try {
    const win = await operatorPage(app);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await operatorReady(win);
    await opened(win);
    await choose(win, MOVER);
    await expect(html(win)).toHaveAttribute('data-chip', 'no');
    await expectHeld(win, PALACE, 'no graphics chip');
    // A layer is put together again at every frame, which such a computer pays for even while the light rests.
    expect(await layersAsked(win)).toEqual(Array(PALACE).fill(['auto', false]));
  } finally {
    await app.close();
  }
});

/*
 * At most 3 swings of light a second, over the window and each quarter, and of saturated red (flash.ts's judge, WCAG
 * 2.3.1): the flash specs hold Moving Off, as each Take there waits for every window to rest, so the light is judged
 * here alone, with nothing live: since the owner's words of 23 Dec 2026 ("such design can cause issues while live sabha,
 * distraction") no light moves while a slide is up (live-calm.spec.ts), and this one has to see them move. Palace
 * Sunrise with five pools, two of Jewels and metals with three, a shiny colour with only the light over its bar, and of
 * Signature's black and white, which have had that light since the evening of 23 Dec, the one where it is strongest
 * (Black Ember, on orange). 14 s each: one whole run along the metal is 13. A test for each: the recording's own reading
 * takes about as long again, and on a busy computer the five together ran out of one test's time.
 */
for (const [id, kinds, count] of [
  [MOVER, 'light blaze sweep', PALACE],
  ['s62', 'light sweep', JEWELS],
  ['s51', 'light sweep', JEWELS],
  ['s11', 'sweep', 0],
  ['s78', 'sweep', 0],
] as const)
  test(`flash safety: a moving colour’s light, the whole window, at most 3 swings a second, red too: ${id}`, async () => {
    test.setTimeout(150_000);
    const { app } = await launchApp({ ...WITH_A_CHIP, DRASHTI_TEST_MOTION_AT_START: 'calm' });
    const results: Results = {};
    try {
      const win = await operatorPage(app);
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      await operatorReady(win);
      await opened(win);
      const moving = async (on: boolean) => {
        expect(
          await win.evaluate((to) => (globalThis as PageGlobals).drashti.appearance.setMoving(to), on),
        ).toEqual({ ok: true });
        await expect(html(win)).toHaveAttribute('data-moving', on ? 'on' : 'off');
      };
      await expect(html(win)).toHaveAttribute('data-chip', 'yes');
      // Turned on just before, so the light over the bar, which passes 3 to 9 s after that and then rests, is in it.
      await moving(false);
      await choose(win, id);
      await moving(true);
      await expect(html(win)).toHaveAttribute('data-look-motion', kinds);
      await expectMoving(win, count, `${id}: moves before the recording`);
      await flashWindow(win, id, 14_000, results);
      await expectMoving(win, count, `${id}: moves after it`);
    } finally {
      await app.close();
    }
    console.log(`LIGHT-FLASH ${JSON.stringify(results)}`);
    expect(Object.keys(results), 'the colour recorded').toHaveLength(1);
    expect(failuresOf(results)).toEqual([]);
  });

/** Recording begun, into a folder of the test's own (stream-pictures.spec.ts's way): never to the internet. */
async function record(app: ElectronApplication, win: Page): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-look-record-'));
  await app.evaluate(({ dialog }, into) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [into] });
  }, dir);
  const began = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const folder = await d.stream.pickFolder();
    if (!folder.ok) return folder.message;
    const r = await d.stream.startRecording();
    return r.ok ? 'ok' : r.message;
  });
  expect(began, 'recording begun').toBe('ok');
}

// The owner, 23 Dec 2026: "such design can cause issues while live sabha, distraction". A recording is a show, on a fast
// computer too, where until then it let every light move on.
test('recording holds the light still on every computer: at once on a slow one (four logical cores or fewer), slowed down to rest on a faster one', async () => {
  // CI fetches FFmpeg first (scripts/fetch-ffmpeg.mjs): there, a missing one is a failure, not a skip.
  test.skip(
    !testFfmpeg() && !process.env['CI'],
    'FFmpeg is not fetched here: run node scripts/fetch-ffmpeg.mjs',
  );
  test.setTimeout(180_000);
  for (const cores of ['4', '8']) {
    const { app } = await launchApp({
      ...WITH_A_CHIP,
      DRASHTI_TEST_MOTION_AT_START: 'calm',
      DRASHTI_TEST_CORES: cores,
      DRASHTI_TEST_FAKE_DEVICES: '1',
    });
    try {
      const win = await operatorPage(app);
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      await operatorReady(win);
      await opened(win);
      await choose(win, MOVER);
      await expect(html(win)).toHaveAttribute('data-slow', cores === '4' ? 'true' : 'false');
      await expectMoving(win, PALACE, `${cores} cores`);
      await record(app, win);
      if (cores === '4') await expectHeld(win, PALACE, 'recording on four cores');
      else await expectResting(win, PALACE, 'recording on eight cores');
      await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.stopRecording());
      // Five minutes more, on either: light-pace.test.ts has the way back.
      await expectResting(win, PALACE, `${cores} cores, the recording ended`);
    } finally {
      await app.close();
    }
  }
});
