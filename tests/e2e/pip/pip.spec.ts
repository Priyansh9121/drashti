import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import type { PipPlace } from '../../../src/shared/engine/state';
import {
  type PlaybackClock,
  playbackBounds,
  playbackOffset,
  playbackPosition,
} from '../../../src/shared/video-and-sound/media';
import { pipSwapMs } from '../../../src/shared/pip/pip';
import { pipRect } from '../../../src/renderer/src/render/pip-box/pip';
import { expectNoSeriousA11yIssues, settled } from '../helpers/a11y';
import { type Waits, vmCapTimed, waitsFor } from '../helpers/ci-virtual-mac';
import { device, NETWORK_ENV, networkOn, pairByQr, pairingCode } from '../helpers/shows/devices';
import { expectPhoneRefuses } from '../helpers/shows/phone-refuses';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputPages,
  outputReady,
  type PageGlobals,
  setUpScreen,
  windowShowing,
} from '../helpers/helpers';
import {
  closePipWindow,
  expectWindowPreviewAt,
  openPipWindow,
  practiceDialog,
  practicePlaylist,
  proModeAgain,
  simpleModeWithPip,
  stopPractising,
} from './pip-window';
import {
  drawPicture,
  engineState,
  goLive,
  holdClock,
  makeSlides,
  plain,
} from '../helpers/shows/placeholder-slides';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * Picture in picture (Session 50): something small in a corner of the hall's screens while the main picture
 * carries on. The slides in the box (the main picture shows the background without the slide), a video from
 * Media and a video input (Chromium's fake camera: DRASHTI_TEST_FAKE_DEVICES, never a real one), each as an output
 * draws it (another app's window, Session 48's, went with Show a Window… after alpha.25); Swap, Take off, Clear
 * all and Put it back; black-out and the Wallpaper over it (the logo until Session 55); dragging it in LIVE; the
 * stream's Slides layout; and the phone remote, which names it and since alpha.23 (QA23-PHONE-1) is refused taking
 * it off, swapping it or setting one up. Session 51: Swap
 * changes the main picture in the box's time at held moments (a dissolve since Session 52, nothing on the main
 * picture growing or shrinking as the box does); the stream's Camera layout shows the box with the hall's picture
 * at full frame; a key and fill group leaves the box out (a Look could turn it on until Session 55). Session 53: a
 * video from Media in it loops between its file's start and end points, as a slide's does. Generated media and
 * placeholder words only. Quiet: outputs as windows, nothing wider than 1024 assumed.
 */

const WINDOWED = { DRASHTI_WINDOWED_OUTPUTS: '1' };

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** The box as the engine has it now. */
const pipNow = async (win: Page) => (await engineState(win)).layers.pip;

const PLACE: PipPlace = {
  corner: 'bottom-right',
  x: 0,
  y: 0,
  size: 'medium',
  border: true,
  rounded: true,
  motion: 'fade',
};

/**
 * What a screen draws of the box: whether it is up (and swapped) on the scene, the box's own marks and how it
 * is drawn now, the pictures drawn on the main picture and in the box (not those ready unseen for a swap), and
 * in a swap the main picture's two pictures as they dissolve (Session 52), the one coming in and the one going
 * out, with how many of the main picture's pictures are moved or scaled (none, whatever the box's motion).
 */
function drawn(page: Page) {
  return page.evaluate(() => {
    const scene = document.querySelector<HTMLElement>('[data-testid="scene"]');
    const box = document.querySelector<HTMLElement>('[data-testid="pip-box"]');
    const main = [...document.querySelectorAll<HTMLElement>('[data-pip-main]')];
    const shown = (els: Iterable<HTMLElement>, key: string) =>
      [...els].filter((e) => e.dataset['pipReady'] === undefined).map((e) => e.dataset[key] ?? '');
    const dissolving = (way: 'in' | 'out') => {
      const el = main.find((e) => e.dataset['pipDissolve'] === way);
      return el
        ? {
            picture: el.dataset['pipMain'] ?? '',
            shown: el.dataset['pipReady'] === undefined,
            at: el.dataset['pipAt'] ?? '',
            opacity: el.style.opacity,
            // The upper of the two added light for light over the other ('plus-lighter'), the other as usual.
            blend: el.style.mixBlendMode,
          }
        : null;
    };
    return {
      canvas: scene?.dataset['canvas'] ?? '',
      pip: scene?.dataset['pip'] ?? '',
      main: shown(main, 'pipMain'),
      coming: dissolving('in'),
      going: dissolving('out'),
      moved: main.filter((e) => getComputedStyle(e).transform !== 'none').length,
      inBox: box ? shown(box.querySelectorAll<HTMLElement>('[data-pip-slot]'), 'pipSlot') : [],
      box: box
        ? {
            source: box.dataset['pipSource'] ?? '',
            swapped: box.dataset['pipSwapped'] ?? '',
            phase: box.dataset['pipPhase'] ?? '',
            at: box.dataset['pipAt'] ?? '',
            corner: box.dataset['pipCorner'] ?? '',
            size: box.dataset['pipSize'] ?? '',
            rect: box.dataset['pipRect'] ?? '',
            opacity: box.style.opacity,
            transform: box.style.transform,
            border: box.querySelector('[data-pip-border]') !== null,
          }
        : null,
    };
  });
}

/** How long a hall screen has to draw a Swap's end, where strict (ms). */
const SWAP_DRAWN_MS = 5000;

/** A wait timed: said in a PIP-VM-CAP line past its strict bound on CI's virtual Mac (O63). */
const timed = vmCapTimed('PIP-VM-CAP');

/** A read of the hall for the PIP-SWAP-DETAIL line: what it gave, or 'unread' (failed, or no answer in 3 s). */
const unlessSlow = <T>(read: Promise<T>): Promise<T | 'unread'> =>
  Promise.race([
    read.catch((): 'unread' => 'unread'),
    new Promise<'unread'>((done) => {
      setTimeout(() => {
        done('unread');
      }, 3000);
    }),
  ]);

/**
 * What the hall was drawing as a Swap's end did not come in time (O63, on any computer): the box's run, the scene's
 * box, its warm-up, each picture it has ready unseen for the swap (render/pip-box/PipLayerView.tsx newPicturesDrawn), the main
 * picture drawn, and the frames it draws in a second, so a hall that draws no frames (a starved VM) is told apart from
 * a swap that does not go on while frames come (a fault).
 */
async function swapDetail(hall: Page, what: string, asked: number, vm: Waits['vm']) {
  const ms = Date.now() - asked;
  const page = await unlessSlow(
    hall.evaluate(() => {
      const mark = (selector: string, key: string) =>
        document.querySelector<HTMLElement>(selector)?.dataset[key] ?? '';
      return {
        phase: mark('[data-pip-phase]', 'pipPhase'),
        scenePip: mark('[data-testid="scene"]', 'pip'),
        warmUp: mark('[data-testid="output-root"]', 'warmUp'),
        unseen: [...document.querySelectorAll<HTMLVideoElement>('[data-pip-ready] video')].map((v) => ({
          readyState: v.readyState,
          seeking: v.seeking,
          error: v.error?.code ?? null,
        })),
      };
    }),
  );
  const main = await unlessSlow(drawn(hall).then((d) => d.main));
  const framesIn1s = await unlessSlow(
    hall.evaluate(
      () =>
        new Promise<number>((done) => {
          let frames = 0;
          let on = true;
          const tick = () => {
            if (!on) return;
            frames++;
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
          setTimeout(() => {
            on = false;
            done(frames);
          }, 1000);
        }),
    ),
  );
  return { what, ms, main, page, framesIn1s, ...(vm ?? {}) };
}

/**
 * The hall's main picture drawn as a Swap leaves it: within SWAP_DRAWN_MS everywhere, as before; on CI's virtual Mac
 * alone (O63, the lead's ruling of 17 Dec 2026, class 2, O55/O56's shape: ci-virtual-mac.ts), within its allowance
 * (waits.drawMs), said in a PIP-VM-CAP line past SWAP_DRAWN_MS. Not drawn in time, on any computer: one PIP-SWAP-DETAIL
 * line says what the hall was drawing then, its frames in a second among it, and the test fails as before.
 */
async function swapDrawn(waits: Waits, hall: Page, what: string, main: string[]): Promise<void> {
  const asked = Date.now();
  try {
    await timed(waits, `the hall's main picture ${what}`, SWAP_DRAWN_MS, () =>
      expect
        .poll(async () => (await drawn(hall)).main, { timeout: waits.vm ? waits.drawMs : SWAP_DRAWN_MS })
        .toEqual(main),
    );
  } catch (error) {
    console.info(`PIP-SWAP-DETAIL ${JSON.stringify(await swapDetail(hall, what, asked, waits.vm))}`);
    throw error;
  }
}

/** A picture's opacity as drawn: '' is whole. */
const opacityOf = (style: string): number => (style === '' ? 1 : Number(style));

/** The main picture's two pictures' opacities while they dissolve, added up: 1 where nothing dips. */
const together = (d: Awaited<ReturnType<typeof drawn>>): number =>
  opacityOf(d.coming?.opacity ?? '') + opacityOf(d.going?.opacity ?? '');

/** Where the box should be on a screen of this canvas ("1920x1080"), as its marks write it. */
function rectOn(canvas: string, place: PipPlace): string {
  const [width = 1920, height = 1080] = canvas.split('x').map(Number);
  const r = pipRect(place, { width, height });
  return `${String(r.x)},${String(r.y)},${String(r.width)},${String(r.height)}`;
}

/** Held before a change, so every screen waits at its start; then the change. */
async function heldChange(app: ElectronApplication, change: () => Promise<unknown>): Promise<void> {
  await holdClock(app, Date.now() - 60_000);
  await change();
}

/*
 * Where each job of Simple Mode's old section and dialog is checked now (alpha.31: Picture in Picture lives at the top
 * alone, in both modes): choosing, placing and putting a box up in its own window, opened from the button at the top in
 * Simple Mode; and the preview over the pictures the screens show now, in the dialog, which the practice show opens in
 * Pro Mode, to choose and preview only (its own window's page may show no picture of the library's).
 */

/** A placeholder picture and words, the picture up as the background and the first slide up. */
async function backdropAndWords(win: Page): Promise<{ backdrop: string; slides: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pip-'));
  const file = await drawPicture(win, join(dir, 'Placeholder backdrop.png'), plain('29,78,216'));
  const [backdrop = ''] = await importAndGetIds(win, [file]);
  const slides = await makeSlides(
    win,
    'Placeholder box words',
    [{ words: 'Placeholder words one' }, { words: 'Placeholder words two' }],
    { kind: 'cut', durationMs: 0 },
  );
  return { backdrop, slides };
}

async function upWithBackdrop(win: Page, backdrop: string, slides: string): Promise<void> {
  await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId: backdrop, media: 'image', fit: 'fill', loop: false },
  });
  await goLive(win, slides, 0);
}

test('the slides in the box from Picture in Picture’s window in Simple Mode: the background alone on the main picture, the slide small in its corner; Swap, the main picture dissolving in the box’s time as the box scales; Take off, Clear all and Put it back', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ ...WINDOWED, DRASHTI_TEST_CLOCK_HOLD: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const { backdrop, slides } = await backdropAndWords(win);
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  await upWithBackdrop(win, backdrop, slides);
  await expect.poll(async () => (await drawn(hall)).main).toEqual(['background', 'slide']);
  expect((await drawn(hall)).pip).toBe('none');

  // The dialog's preview (QA24-PIPPREVIEW-1, the owner: "in picture in picture, add a preview to see how it looks"):
  // the box over what the screens show now (the backdrop and the slide, as stills), before it goes up.
  const canvas = (await drawn(hall)).canvas;
  const dialog = await practiceDialog(win, await practicePlaylist(win));
  await settled(win);
  await expectNoSeriousA11yIssues(win, 'Picture in Picture');
  const preview = dialog.getByTestId('pip-preview');
  const previewBox = preview.getByTestId('pip-preview-box');
  await expect(preview).toBeVisible();
  await expect(previewBox).toHaveAttribute('data-pip-rect', rectOn(canvas, PLACE));
  await expect(previewBox).toHaveAttribute('data-pip-corner', 'bottom-right');
  await expect(previewBox.locator('[data-pip-border]')).toHaveCount(1);
  await expect(preview.locator('[data-preview-behind="media"]')).toHaveCount(1);
  await dialog.getByTestId('pip-kind-slides').click();
  await expect(dialog.getByTestId('pip-kind-slides')).toHaveAttribute('aria-checked', 'true');
  // The slides in the box: the slide made small in it, the main picture the backdrop alone, as the screens will draw.
  await expect(previewBox).toHaveAttribute('data-pip-source', 'slides');
  await expect(previewBox).toContainText('Placeholder words one');
  await expect(preview.locator('[data-preview-behind="slide"]')).toHaveCount(0);
  await expect(preview.getByTestId('pip-preview-words')).toContainText(
    'Preview: in the bottom right, Medium, with a thin border and rounded corners, holding the slides',
  );
  // Session 55: Movement went with Looks, so the box swaps and moves alike on every screen, as the dialog says.
  await expect(dialog).toContainText('Swap and moving it move the same way on every screen.');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await stopPractising(win);

  // Picture in Picture's own window, from the button at the top, in Simple Mode (its section under LIVE until alpha.31,
  // More tools' from Session 60, x36): nothing goes up until Go live. Its preview first shows where the next box goes.
  await simpleModeWithPip(win);
  const pip = await openPipWindow(app, win);
  const look = pip.getByTestId('pip-window-look');
  await expect(pip.getByTestId('pip-window-corner-bottom-right')).toHaveAttribute('aria-checked', 'true');
  await expect(pip.getByTestId('pip-window-size-medium')).toHaveAttribute('aria-checked', 'true');
  await expectWindowPreviewAt(pip, PLACE);
  await settled(pip);
  await expectNoSeriousA11yIssues(pip, 'Picture in Picture’s window in Simple Mode');
  await pip.getByTestId('pip-window-kind-slides').click();
  await expect(pip.getByTestId('pip-window-kind-slides')).toHaveAttribute('aria-checked', 'true');
  await pip.getByTestId('pip-window-corner-top-left').click();
  await pip.getByTestId('pip-window-size-small').click();
  await pip.getByTestId('pip-window-more').click();
  await pip.getByTestId('pip-window-motion-scale').click();
  // It follows each choice at once: the corner, the size and the border.
  const small = { ...PLACE, corner: 'top-left', size: 'small' } as const;
  await expectWindowPreviewAt(pip, small);
  const edge = () =>
    pip.getByTestId('pip-window-preview-box').evaluate((el) => getComputedStyle(el).outlineStyle);
  const border = look.getByRole('checkbox', { name: 'Border', exact: true });
  await border.click();
  await expect.poll(edge).toBe('none');
  await border.click();
  await expect.poll(edge).toBe('solid');
  await expect(pip.getByTestId('pip-window-preview')).toContainText(
    ': The slides small, over the background.',
  );
  // Choosing sent nothing to the screens: no box on them, the main picture as it was.
  expect(await pipNow(win)).toBeNull();
  expect(await drawn(hall)).toMatchObject({ pip: 'none', main: ['background', 'slide'], box: null });

  // In: from when it went up, growing as it fades in, the same on every screen (held at a moment part-way).
  await heldChange(app, () => pip.getByTestId('pip-window-go-live').click());
  await expect.poll(() => pipNow(win)).not.toBeNull();
  // The library remembers where the box went, for next time.
  await expect
    .poll(() => win.evaluate(() => (globalThis as PageGlobals).drashti.pip.place()))
    .toMatchObject({ corner: 'top-left', size: 'small', motion: 'scale', border: true });
  const box = await pipNow(win);
  expect(box).toMatchObject({
    source: { kind: 'slides' },
    swapped: false,
    place: { corner: 'top-left', size: 'small' },
  });
  const shownAt = box?.shownAt ?? 0;
  await holdClock(app, shownAt + 120);
  await expect.poll(async () => (await drawn(hall)).box?.at).toBe('120');
  const coming = await drawn(hall);
  expect(coming.box?.phase).toBe('in');
  expect(Number(coming.box?.opacity)).toBeGreaterThan(0);
  expect(Number(coming.box?.opacity)).toBeLessThan(1);
  await holdClock(app, shownAt + 2000);
  await expect.poll(async () => (await drawn(hall)).box?.phase).toBe('still');
  // The hall: the background alone on the main picture, the slide as designed in the box, small, top left.
  const up = await drawn(hall);
  expect(up).toMatchObject({
    pip: 'up',
    main: ['background'],
    inBox: ['slide'],
    box: { source: 'slides', corner: 'top-left', size: 'small', opacity: '', border: true },
  });
  expect(up.box?.rect).toBe(rectOn(up.canvas, { ...PLACE, corner: 'top-left', size: 'small' }));
  // The window says it is up and where, its preview where the screens have it.
  await expect(pip.getByTestId('pip-window-state')).toHaveAttribute('data-live', 'true');
  await expect(pip.getByTestId('pip-window-state')).toContainText('The slides · top left, Small');
  await expectWindowPreviewAt(pip, small);
  await closePipWindow(app);
  await proModeAgain(win);
  await expect(hall.locator('[data-testid="pip-box"] [data-layer="slide"]')).toContainText(
    'Placeholder words one',
  );
  await expect(hall.locator('[data-pip-main="background"] [data-layer="background"]')).toHaveCount(1);
  // LIVE draws it too, and says what is in it under the picture.
  await expect(win.getByTestId('live-preview').getByTestId('pip-box')).toHaveCount(1);
  await expect(win.getByTestId('live-pip')).toContainText('Picture in picture · the slides');
  // The next slide goes into the box.
  await goLive(win, slides, 1);
  await expect(hall.locator('[data-testid="pip-box"] [data-layer="slide"]')).toContainText(
    'Placeholder words two',
  );
  // With no slide up, a box of the slides draws nothing (it stays up); the slide again brings it back.
  await dispatch(win, { type: 'clearLayer', layer: 'slide' });
  await expect(hall.getByTestId('pip-box')).toHaveCount(0);
  expect((await pipNow(win))?.source.kind).toBe('slides');
  expect((await drawn(hall)).pip).toBe('none');
  await goLive(win, slides, 1);
  await expect(hall.getByTestId('pip-box')).toHaveCount(1);

  // Swap, under LIVE: the box goes out and comes in again (a Scale, Calm: 250 ms shrinking out, then 250 ms
  // growing in), its pictures changing places at its middle, out of sight, those for after it ready unseen. The
  // main picture dissolves in the box's time (Session 52), never a cut and never black: here the background goes
  // as the slide comes in over it while the box comes in again, the slide added light for light, the two adding
  // up at every moment; nothing on the main picture grows or shrinks as the box does.
  const moment = async (at: number, t: number) => {
    await holdClock(app, at + t);
    // Drawn at the moment held: the box, and the main picture's two pictures while they dissolve.
    await expect
      .poll(async () => {
        const d = await drawn(hall);
        return d.box?.at === String(t) && [d.coming, d.going].every((p) => p === null || p.at === String(t));
      })
      .toBe(true);
    return drawn(hall);
  };
  await heldChange(app, () => win.getByTestId('live-pip-swap').click());
  await expect.poll(async () => (await pipNow(win))?.swapped).toBe(true);
  const changedAt = (await pipNow(win))?.changed?.at ?? 0;
  // The box going out, shrinking: the main picture as it was, the slide ready unseen, nothing on it scaled.
  const out = await moment(changedAt, 100);
  expect(out).toMatchObject({
    main: ['background'],
    inBox: ['slide'],
    box: { phase: 'swap', swapped: 'false' },
    coming: null,
    going: null,
    moved: 0,
  });
  expect(out.box?.transform).toContain('scale(');
  await expect(hall.locator('[data-pip-main="slide"][data-pip-ready]')).toHaveCount(1);
  await expect(
    hall.locator('[data-testid="pip-box"] [data-pip-slot="background"][data-pip-ready]'),
  ).toHaveCount(1);
  // Just past the middle: the box's pictures have changed places unseen; the slide is only starting to come in
  // over the background, which is all but whole, the two adding up.
  const middle = await moment(changedAt, 251);
  expect(middle).toMatchObject({
    main: ['background', 'slide'],
    inBox: ['background'],
    box: { phase: 'swap', swapped: 'true' },
    coming: { picture: 'slide', shown: true, blend: 'plus-lighter' },
    going: { picture: 'background', shown: true, blend: '' },
    moved: 0,
  });
  expect(opacityOf(middle.coming?.opacity ?? '')).toBeLessThan(0.01);
  expect(together(middle)).toBeCloseTo(1, 4);
  // Half way through the in: the slide half in as the background half goes, as the box is half in (Calm moves
  // both on smoothstep), the box growing while nothing on the main picture does.
  const halfIn = await moment(changedAt, 375);
  expect(halfIn).toMatchObject({
    main: ['background', 'slide'],
    coming: { picture: 'slide' },
    going: { picture: 'background' },
    moved: 0,
  });
  expect(opacityOf(halfIn.coming?.opacity ?? '')).toBeCloseTo(0.5, 2);
  expect(together(halfIn)).toBeCloseTo(1, 4);
  expect(halfIn.coming?.opacity).toBe(halfIn.box?.opacity);
  expect(halfIn.box?.transform).toContain('scale(');
  await holdClock(app, changedAt + 3000);
  await expect.poll(async () => (await drawn(hall)).box?.phase).toBe('still');
  expect(await drawn(hall)).toMatchObject({
    pip: 'swapped',
    main: ['slide'],
    inBox: ['background'],
    coming: null,
    going: null,
    moved: 0,
  });
  await expect(win.getByTestId('live-pip')).toContainText('swapped');
  // Swapped back: the slide goes from over the background as the background comes, while the box goes out, then
  // comes in again in the box. A Swap pressed while one still runs changes nothing (Session 51): the first one is
  // over by the engine's own clock first, which ran on while the screens were held.
  await expect.poll(() => Date.now() - changedAt).toBeGreaterThanOrEqual(pipSwapMs([]));
  await heldChange(app, () => win.getByTestId('live-pip-swap').click());
  await expect.poll(async () => (await pipNow(win))?.swapped).toBe(false);
  const backAt = (await pipNow(win))?.changed?.at ?? 0;
  const back = await moment(backAt, 125);
  expect(back).toMatchObject({
    main: ['background', 'slide'],
    inBox: ['background'],
    box: { phase: 'swap', swapped: 'true' },
    coming: { picture: 'background', shown: true, blend: '' },
    going: { picture: 'slide', shown: true, blend: 'plus-lighter' },
    moved: 0,
  });
  expect(opacityOf(back.going?.opacity ?? '')).toBeCloseTo(0.5, 2);
  expect(together(back)).toBeCloseTo(1, 4);
  expect(back.going?.opacity).toBe(back.box?.opacity);
  expect(await moment(backAt, 300)).toMatchObject({
    main: ['background'],
    inBox: ['slide'],
    coming: null,
    going: null,
    moved: 0,
  });
  await holdClock(app, backAt + 3000);
  await expect.poll(async () => (await drawn(hall)).box?.phase).toBe('still');
  expect(await drawn(hall)).toMatchObject({
    pip: 'up',
    main: ['background'],
    inBox: ['slide'],
    coming: null,
    going: null,
  });
  await holdClock(app, null);

  // Take off: the main picture is whole again at once, and the box goes out.
  await win.getByTestId('live-pip-take-off').click();
  await expect.poll(() => pipNow(win)).toBeNull();
  await expect(hall.getByTestId('pip-box')).toHaveCount(0);
  expect(await drawn(hall)).toMatchObject({ pip: 'none', main: ['background', 'slide'] });
  await expect(win.getByTestId('live-pip')).toHaveCount(0);

  // Up again where the library keeps it; Clear all takes it off with the rest, and Put it back brings it back.
  await dispatch(win, { type: 'showPip', source: { kind: 'slides' } });
  await expect(hall.getByTestId('pip-box')).toHaveAttribute('data-pip-corner', 'top-left');
  await win.getByRole('button', { name: 'Clear all' }).click();
  await expect.poll(() => pipNow(win)).toBeNull();
  await expect(hall.getByTestId('pip-box')).toHaveCount(0);
  await win.getByTestId('put-back').click();
  await expect.poll(async () => (await pipNow(win))?.source.kind).toBe('slides');
  await expect(hall.getByTestId('pip-box')).toHaveCount(1);
  await app.close();
});

/** Chromium's fake camera's name, as the operator window's page sees it (it is the only camera there is). */
async function fakeCamera(win: Page): Promise<string> {
  const label = await win.evaluate(async () => {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.find((d) => d.kind === 'videoinput' && d.label !== '')?.label ?? '';
  });
  return label || 'fake_device_0';
}

test('a video from Media and a video input in the box, live and silent, full once swapped; LIVE and the stream’s Slides layout show it', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({
    ...WINDOWED,
    DRASHTI_TEST_FAKE_DEVICES: '1',
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pip-'));
  const [clip = ''] = await importAndGetIds(win, [
    await makeTestVideo(win, join(dir, 'Placeholder box clip.webm'), { seconds: 3, hue: 140 }),
  ]);
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);

  // A video from Media: it plays from when the box went up, round and round, muted, fitted inside the box.
  await dispatch(win, { type: 'showPip', source: { kind: 'media', mediaId: clip }, place: PLACE });
  const video = hall.locator('[data-testid="pip-box"] [data-pip-picture="media"] video');
  await expect(video).toHaveCount(1);
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 15_000 })
    .toBeGreaterThan(0.3);
  expect(await video.evaluate((v: HTMLVideoElement) => ({ muted: v.muted, loop: v.loop }))).toEqual({
    muted: true,
    loop: true,
  });
  expect((await drawn(hall)).box).toMatchObject({ source: 'media', corner: 'bottom-right', size: 'medium' });
  // Swapped: the video fills the background's place, under the slide, and the background goes in the box. On CI's
  // virtual Mac alone (O63), its hall drew neither Swap's end within 5 s on both tries of GA29i's Mac 3/5, every test
  // there about twice as long as on alpha.28's: its allowance, said (swapDrawn). Strict everywhere else, as before; a
  // Swap not drawn in time says what the hall drew then (PIP-SWAP-DETAIL), wherever it fails.
  const waits = await waitsFor(win);
  await dispatch(win, { type: 'swapPip' });
  await swapDrawn(waits, hall, 'swapped', ['source', 'slide']);
  await expect(hall.locator('[data-pip-main="source"] [data-pip-picture="media"] video')).toHaveCount(1);
  expect((await drawn(hall)).inBox).toEqual(['background']);
  await dispatch(win, { type: 'swapPip' });
  await swapDrawn(waits, hall, 'swapped back', ['background', 'slide']);

  // A video input (the fake camera), named as Media's Video inputs name one: live, video only.
  const camera = await fakeCamera(win);
  const inputId = await win.evaluate(async (device) => {
    const made = await (globalThis as PageGlobals).drashti.videoInputs.add({
      name: 'Placeholder input',
      device,
      fit: 'fit',
    });
    if (!made.ok) throw new Error(made.message);
    return made.view.inputs.find((i) => i.name === 'Placeholder input')?.id ?? '';
  }, camera);
  // Picture in Picture…'s preview of a video input (QA24-PIPPREVIEW-1): named in the box, never opened (no camera
  // and no video in the preview); the screens keep the video in the box. The dialog's, while practising; then the
  // window's, from the button at the top in Simple Mode.
  const dialog = await practiceDialog(win, await practicePlaylist(win));
  await dialog.getByTestId('pip-kind-input').click();
  const preview = dialog.getByTestId('pip-preview');
  await expect(preview.getByTestId('pip-preview-box')).toHaveAttribute('data-pip-source', 'input');
  await expect(preview.getByTestId('pip-preview-box')).toContainText('Placeholder input');
  await expect(preview.getByTestId('pip-preview-words')).toContainText(
    'The preview opens no camera: a video input shows here by name.',
  );
  await expect(preview.locator('video')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await stopPractising(win);
  await simpleModeWithPip(win);
  const pip = await openPipWindow(app, win);
  await pip.getByTestId('pip-window-kind-input').click();
  await expect(pip.getByTestId('pip-window-preview-box')).toHaveText('Placeholder input');
  await expect(pip.getByTestId('pip-window-go-live')).toHaveText('Put this in instead');
  await expect(pip.locator('video')).toHaveCount(0);
  await closePipWindow(app);
  await proModeAgain(win);
  expect((await drawn(hall)).box).toMatchObject({ source: 'media' });
  await dispatch(win, { type: 'showPip', source: { kind: 'input', inputId } });
  const input = hall.locator('[data-testid="pip-box"] [data-pip-picture="input"]');
  await expect(input).toHaveAttribute('data-input-state', 'live', { timeout: 15_000 });
  await expect
    .poll(() => input.locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 10_000 })
    .toBeGreaterThan(0);
  expect(
    await input.locator('video').evaluate((v: HTMLVideoElement) => ({
      muted: v.muted,
      sound: (v.srcObject as MediaStream | null)?.getAudioTracks().length ?? -1,
    })),
  ).toEqual({ muted: true, sound: 0 });
  await expect(win.getByTestId('live-pip')).toContainText('Placeholder input');
  // LIVE draws it in the box too: it is this computer's own page (a window from Show a Window…'s list was checked here
  // until that went after alpha.25).
  await expect(win.getByTestId('live-preview').locator('[data-pip-picture="input"]')).toHaveCount(1);

  // The stream's Slides layout draws the hall's picture, the box with it.
  await win.getByTestId('open-stream').click();
  const program = await windowShowing(app, (p) => p.url().includes('stream.html'), 'stream');
  await expect(program.getByTestId('program-root')).toHaveAttribute('data-fonts', 'ready', {
    timeout: 60_000,
  });
  await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('slides'));
  await expect(program.getByTestId('program-root')).toHaveAttribute('data-layout', 'slides');
  await expect(program.locator('[data-testid="pip-box"] [data-pip-picture="input"]')).toHaveAttribute(
    'data-input-state',
    'live',
    { timeout: 15_000 },
  );
  await win.getByRole('button', { name: 'Close stream' }).click();

  await dispatch(win, { type: 'hidePip' });
  await expect(hall.getByTestId('pip-box')).toHaveCount(0);
  await app.close();
});

/** A screen's output by its screen's id (each group's one screen). */
async function outputFor(app: ElectronApplication, screenId: string): Promise<Page> {
  let found: Page | undefined;
  await expect
    .poll(async () => {
      for (const p of outputPages(app))
        if ((await p.getByTestId('output-root').getAttribute('data-screen')) === screenId) found = p;
      return found !== undefined;
    })
    .toBe(true);
  if (!found) throw new Error(`no output for ${screenId}`);
  return found;
}

/** Where a page's copy of a video plays, sampled every 50 ms for a while (seconds). */
function positions(page: Page, selector: string, ms: number): Promise<number[]> {
  return page.evaluate(
    ({ selector, ms }) =>
      new Promise<number[]>((resolve) => {
        const seen: number[] = [];
        const t = setInterval(() => {
          const v = document.querySelector<HTMLMediaElement>(selector);
          if (v && Number.isFinite(v.duration)) seen.push(v.currentTime);
        }, 50);
        setTimeout(() => {
          clearInterval(t);
          resolve(seen);
        }, ms);
      }),
    { selector, ms },
  );
}

/**
 * How far a page's copy of a video is from where the engine's clock has it (seconds; shared/video-and-sound/media.ts, as every
 * screen works it out), the median of five looks 60 ms apart; null while it does not play.
 */
async function offsetFrom(page: Page, selector: string, clock: PlaybackClock): Promise<number | null> {
  const looks = await page.evaluate(async (s) => {
    const out: { at: number; now: number; duration: number }[] = [];
    for (let i = 0; i < 5; i++) {
      const v = document.querySelector<HTMLMediaElement>(s);
      if (!v || !Number.isFinite(v.duration) || v.paused) return null;
      out.push({ at: v.currentTime, now: Date.now(), duration: v.duration });
      // eslint-disable-next-line no-restricted-syntax -- in the page: looks 60 ms apart while it plays
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    return out;
  }, selector);
  if (!looks) return null;
  const offsets = looks.map((l) => {
    const { start, end } = playbackBounds(clock.clip, l.duration);
    return playbackOffset(l.at, playbackPosition(clock, l.duration, l.now), end - start, clock.loop);
  });
  return offsets.sort((x, y) => x - y)[2] ?? null;
}

/** Wait until each screen plays it within a quarter of a second of the engine's clock, and of the other. */
async function inStep(pages: readonly Page[], selector: string, clock: PlaybackClock, what: string) {
  const until = Date.now() + 15_000;
  const looks: string[] = [];
  for (;;) {
    const offsets = await Promise.all(pages.map((p) => offsetFrom(p, selector, clock)));
    looks.push(offsets.map((o) => (o === null ? 'none' : o.toFixed(3))).join(' '));
    const got = offsets.filter((o) => o !== null);
    if (
      got.length === pages.length &&
      got.every((o) => Math.abs(o) < 0.25) &&
      Math.max(...got) - Math.min(...got) < 0.15
    )
      return;
    if (Date.now() > until)
      throw new Error(
        `${what}: not in step after 15 s. Offsets (each screen), each look: ${looks.join(' | ')}`,
      );
  }
}

test('a video from Media in the box loops between its file’s start and end points, in step on two screens, swapped too; new points saved while it plays move it (Session 53)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ ...WINDOWED, DRASHTI_EXTRA_DISPLAYS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pip-points-'));
  const [clip = ''] = await importAndGetIds(win, [
    await makeTestVideo(win, join(dir, 'Placeholder box points clip.webm'), { seconds: 8, hue: 160 }),
  ]);
  // Its start and end points, as Media's Markers keeps them: it plays between 0:02 and 0:06.
  const points = { startMs: 2000, endMs: 6000 };
  const set = await win.evaluate(
    ({ id, points }) => (globalThis as PageGlobals).drashti.media.setMarkers(id, { ...points, markers: [] }),
    { id: clip, points },
  );
  expect(set.ok).toBe(true);
  const first = await outputFor(app, await setUpScreen(win, 'Main Hall', 0));
  const second = await outputFor(app, await setUpScreen(win, 'Side Hall', 1));
  const screens = [first, second];
  for (const o of screens) await outputReady(o);
  await dispatch(win, { type: 'showPip', source: { kind: 'media', mediaId: clip }, place: PLACE });
  const playing = (page: Page, selector: string) =>
    page.evaluate((s) => !(document.querySelector<HTMLMediaElement>(s)?.paused ?? true), selector);
  /** Between those points only, going round: never before the start point or (much) after the end point. */
  const between = async (page: Page, selector: string, from: number, to: number) => {
    const seen = await positions(page, selector, 6000);
    expect(seen.length).toBeGreaterThan(20);
    expect(Math.min(...seen)).toBeGreaterThan(from - 0.2);
    expect(Math.max(...seen)).toBeLessThan(to + 0.35);
    expect(seen.some((p, i) => i > 0 && p < (seen[i - 1] ?? 0) - 2)).toBe(true);
  };
  const inTheBox = `[data-testid="pip-box"] [data-pip-picture="media"] video[data-media-id="${clip}"]`;
  for (const o of screens) await expect.poll(() => playing(o, inTheBox), { timeout: 20_000 }).toBe(true);
  // Before, it played the whole file.
  await between(first, inTheBox, 2, 6);
  // The points come from the engine (the box's clips), from when it went up: each screen where its clock has it.
  const box = await pipNow(win);
  expect(box?.clips).toEqual({ [clip]: points });
  const clock: PlaybackClock = { startedAt: box?.shownAt ?? 0, loop: true, clip: points };
  await inStep(screens, inTheBox, clock, 'in the box, between 0:02 and 0:06');

  // Swapped: it fills the background's place, between the same points, from the box's time, in step.
  await dispatch(win, { type: 'swapPip' });
  for (const o of screens)
    await expect.poll(async () => (await drawn(o)).main, { timeout: 5000 }).toEqual(['source', 'slide']);
  const full = `[data-pip-main="source"] [data-pip-picture="media"] video[data-media-id="${clip}"]`;
  for (const o of screens) await expect.poll(() => playing(o, full), { timeout: 20_000 }).toBe(true);
  await inStep(screens, full, clock, 'swapped, between 0:02 and 0:06');
  await between(first, full, 2, 6);

  // New points saved while it plays (Media's Markers): both screens move between them at once, from the box's time
  // as before, in step (SlideView.tsx's resync); the box stays as it was, swapped.
  const moved = { startMs: 3000, endMs: 7000 };
  const saved = await win.evaluate(
    ({ id, moved }) => (globalThis as PageGlobals).drashti.media.setMarkers(id, { ...moved, markers: [] }),
    { id: clip, moved },
  );
  expect(saved.ok).toBe(true);
  await expect.poll(async () => (await pipNow(win))?.clips?.[clip]).toEqual(moved);
  expect(await pipNow(win)).toMatchObject({ shownAt: box?.shownAt, swapped: true });
  await inStep(screens, full, { ...clock, clip: moved }, 'swapped, between 0:03 and 0:07');
  await between(first, full, 3, 7);
  await app.close();
});

test('black-out and the Wallpaper cover the box and take nothing off; LIVE drags it into a corner', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp(WINDOWED);
  const win = await operatorPage(app);
  await operatorReady(win);
  const { backdrop, slides } = await backdropAndWords(win);
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  await upWithBackdrop(win, backdrop, slides);
  await dispatch(win, { type: 'showPip', source: { kind: 'slides' }, place: PLACE });
  await expect.poll(async () => (await drawn(hall)).inBox).toEqual(['slide']);

  // (A Look could leave the box out of a hall's group until Session 55 took Looks out: an audience group shows it.)
  // The slide has gone from the main picture once it has faded out there, as the box came in (alpha.31).
  await expect.poll(async () => (await drawn(hall)).main, { timeout: 2_000 }).toEqual(['background']);

  // Black-out and the Wallpaper (Session 55, in the logo's place) cover it, and take nothing off.
  await dispatch(win, { type: 'setBlackout', on: true });
  await expect(hall.getByTestId('blackout')).toBeVisible();
  await expect(hall.getByTestId('pip-box')).toHaveCount(1);
  await dispatch(win, { type: 'setBlackout', on: false });
  await dispatch(win, { type: 'setWallpaper', on: true });
  await expect(hall.getByTestId('wallpaper')).toBeVisible();
  await expect(hall.getByTestId('pip-box')).toHaveCount(1);
  await dispatch(win, { type: 'setWallpaper', on: false });
  await expect(hall.getByTestId('wallpaper')).toHaveCount(0);
  expect((await pipNow(win))?.source.kind).toBe('slides');

  // LIVE: dragged near the top left corner, it goes into it, and the hall's box moves there.
  const handle = win.getByTestId('live-pip-handle');
  const from = await handle.boundingBox();
  if (!from) throw new Error('the box is not in LIVE');
  const canvas = { width: 1920, height: 1080 };
  const was = pipRect(PLACE, canvas);
  const corner = pipRect({ ...PLACE, corner: 'top-left' }, canvas);
  const scale = from.width / was.width;
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const end = { x: start.x + (corner.x - was.x) * scale + 2, y: start.y + (corner.y - was.y) * scale + 2 };
  await win.mouse.move(start.x, start.y);
  await win.mouse.down();
  await win.mouse.move(start.x - 10, start.y - 10, { steps: 3 });
  await win.mouse.move(end.x, end.y, { steps: 10 });
  await expect(win.getByTestId('live-pip-landing')).toHaveCount(1);
  await win.mouse.up();
  await expect.poll(async () => (await pipNow(win))?.place.corner).toBe('top-left');
  await expect(hall.getByTestId('pip-box')).toHaveAttribute('data-pip-corner', 'top-left');
  await expect
    .poll(() => win.evaluate(() => (globalThis as PageGlobals).drashti.pip.place()))
    .toMatchObject({ corner: 'top-left' });
  // A click is not a drag: it stays where it is.
  const again = await handle.boundingBox();
  if (again) await win.mouse.click(again.x + again.width / 2, again.y + again.height / 2);
  expect((await pipNow(win))?.place.corner).toBe('top-left');
  await app.close();
});

/** The wallpaper picture a screen shows now, marked in the page, to tell later whether it was drawn again. */
const WALLPAPER_NOW = '[data-testid="wallpaper-picture"][data-wallpaper-role="current"]';
const markWallpaper = (page: Page) =>
  page.evaluate((sel) => {
    const el = document.querySelector<Element & { kept?: boolean }>(sel);
    if (el) el.kept = true;
  }, WALLPAPER_NOW);
const wallpaperKept = (page: Page) =>
  page.evaluate(
    (sel) => document.querySelector<Element & { kept?: boolean }>(sel)?.kept ?? false,
    WALLPAPER_NOW,
  );

test('with nothing else up, the chosen wallpaper stays behind the box on the hall and in LIVE, as the preview shows; swapped, the box’s own picture; taking it off changes nothing behind it (QA24-WALLBLACK-2 A)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp(WINDOWED);
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pip-wallpaper-'));
  const [paper = '', boxed = ''] = await importAndGetIds(win, [
    await drawPicture(win, join(dir, 'Placeholder wallpaper.png'), plain('180,83,9')),
    await drawPicture(win, join(dir, 'Placeholder box picture.png'), plain('21,128,61')),
  ]);
  await win.evaluate(async (id) => {
    const d = (globalThis as PageGlobals).drashti;
    const added = await d.wallpapers.add([id], null);
    if (!added.ok) throw new Error(added.message);
    const chosen = await d.wallpapers.choose(added.ids[0] ?? null);
    if (!chosen.ok) throw new Error(chosen.message);
  }, paper);
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  const hallScene = hall.getByTestId('scene').first();
  const liveScene = win.getByTestId('live-preview').getByTestId('scene').first();
  const hallPaper = hall.locator('[data-testid="wallpaper-picture"][data-wallpaper-role="current"]').first();
  await expect(hallScene).toHaveAttribute('data-nothing-up', 'wallpaper');
  await expect(hallPaper).toHaveAttribute('data-media-id', paper);

  // The preview showed it so before the box went up: the wallpaper behind the box (the dialog's, while practising).
  const dialog = await practiceDialog(win, await practicePlaylist(win));
  await dialog.getByTestId('pip-kind-media').click();
  await dialog.getByTestId('pip-media').selectOption(boxed);
  await expect(dialog.getByTestId('pip-preview').locator('[data-preview-behind="wallpaper"]')).toHaveCount(1);
  await expect(dialog.getByTestId('pip-preview-words')).toContainText('(the wallpaper)');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await stopPractising(win);

  // Up over nothing else, from Simple Mode's button at the top: the wallpaper stays behind it, the same picture, on the
  // hall and in LIVE; never black.
  await simpleModeWithPip(win);
  const pip = await openPipWindow(app, win);
  await pip.getByTestId('pip-window-kind-media').click();
  await pip.getByTestId('pip-window-media').selectOption(boxed);
  await markWallpaper(hall);
  await pip.getByTestId('pip-window-go-live').click();
  await expect
    .poll(async () => (await pipNow(win))?.source ?? null)
    .toMatchObject({ kind: 'media', mediaId: boxed });
  await closePipWindow(app);
  await proModeAgain(win);
  await expect(hallScene).toHaveAttribute('data-pip', 'up');
  await expect(hallScene).toHaveAttribute('data-nothing-up', 'wallpaper');
  await expect(hallPaper).toHaveAttribute('data-media-id', paper);
  await expect(liveScene).toHaveAttribute('data-pip', 'up');
  await expect(liveScene).toHaveAttribute('data-nothing-up', 'wallpaper');
  expect(await wallpaperKept(hall), 'the same wallpaper picture as the box came, never drawn again').toBe(
    true,
  );
  // Swapped: the box's own picture fills the screen, with nothing-up not drawn over it, as before.
  await dispatch(win, { type: 'swapPip' });
  await expect.poll(async () => (await pipNow(win))?.swapped).toBe(true);
  await expect(hallScene).toHaveAttribute('data-pip', 'swapped');
  await expect(hallScene).not.toHaveAttribute('data-nothing-up', /./u);
  // Back: a Swap pressed while one still runs changes nothing (Session 51), so once it is over by the engine's clock.
  const changedAt = (await pipNow(win))?.changed?.at ?? 0;
  await expect.poll(() => Date.now() - changedAt).toBeGreaterThanOrEqual(pipSwapMs([]));
  await dispatch(win, { type: 'swapPip' });
  await expect.poll(async () => (await pipNow(win))?.swapped).toBe(false);
  await expect(hallScene).toHaveAttribute('data-pip', 'up');
  await expect(hallScene).toHaveAttribute('data-nothing-up', 'wallpaper');

  // Taken off: nothing changes behind it, the wallpaper's picture drawn on, not drawn again.
  await markWallpaper(hall);
  await win.getByTestId('live-pip-take-off').click();
  await expect(hall.getByTestId('pip-box')).toHaveCount(0);
  expect(await pipNow(win)).toBeNull();
  await expect(hallScene).toHaveAttribute('data-pip', 'none');
  await expect(hallScene).toHaveAttribute('data-nothing-up', 'wallpaper');
  await expect(liveScene).toHaveAttribute('data-nothing-up', 'wallpaper');
  expect(await wallpaperKept(hall), 'the same wallpaper picture, never drawn again').toBe(true);
  await app.close();
});

/**
 * How much of a screen's main picture is lit now, by its own markup: the chosen wallpaper's picture and the box's own
 * picture in the background's place, each by how much of it is seen (its opacities through the scene; 0 while unseen,
 * or before its picture has come). The box itself is apart. Both 0 is a black main picture.
 */
function mainLit(page: Page) {
  return page.evaluate(() => {
    const scene = document.querySelector<HTMLElement>('[data-testid="scene"]');
    const seen = (img: Element | null | undefined): number => {
      if (!scene || !(img instanceof HTMLImageElement) || !img.complete || img.naturalWidth === 0) return 0;
      if (getComputedStyle(img).visibility === 'hidden') return 0;
      let lit = 1;
      for (let e: Element | null = img; e && e !== scene; e = e.parentElement)
        lit *= Number(getComputedStyle(e).opacity);
      return lit;
    };
    return {
      wallpaper: seen(
        scene?.querySelector('[data-testid="wallpaper-picture"][data-wallpaper-role="current"] img'),
      ),
      boxed: seen(scene?.querySelector('[data-pip-main="source"] [data-pip-picture="media"] img')),
    };
  });
}

test('with nothing else up, Swap and Swap back dissolve the chosen wallpaper as a background, held at moments through them: never a cut, never black (QA24-WALLBLACK-2)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ ...WINDOWED, DRASHTI_TEST_CLOCK_HOLD: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pip-wallpaper-swap-'));
  const [paper = '', boxed = ''] = await importAndGetIds(win, [
    await drawPicture(win, join(dir, 'Placeholder wallpaper.png'), plain('180,83,9')),
    await drawPicture(win, join(dir, 'Placeholder box picture.png'), plain('21,128,61')),
  ]);
  await win.evaluate(async (id) => {
    const d = (globalThis as PageGlobals).drashti;
    const added = await d.wallpapers.add([id], null);
    if (!added.ok) throw new Error(added.message);
    const chosen = await d.wallpapers.choose(added.ids[0] ?? null);
    if (!chosen.ok) throw new Error(chosen.message);
  }, paper);
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  const hallScene = hall.getByTestId('scene').first();
  await expect(hallScene).toHaveAttribute('data-nothing-up', 'wallpaper');

  // Up over nothing else (Fade, Calm: a swap 250 ms out, then 250 ms in), the wallpaper whole behind it.
  await heldChange(app, () =>
    dispatch(win, { type: 'showPip', source: { kind: 'media', mediaId: boxed }, place: PLACE }),
  );
  const shownAt = (await pipNow(win))?.shownAt ?? 0;
  await holdClock(app, shownAt + 2000);
  await expect.poll(async () => (await drawn(hall)).box?.phase).toBe('still');
  await expect.poll(() => mainLit(hall)).toEqual({ wallpaper: 1, boxed: 0 });

  // Drawn at the moment held: the box, and the main picture's two pictures while they dissolve.
  const moment = async (at: number, t: number) => {
    await holdClock(app, at + t);
    await expect
      .poll(async () => {
        const d = await drawn(hall);
        return d.box?.at === String(t) && [d.coming, d.going].every((p) => p === null || p.at === String(t));
      })
      .toBe(true);
    return { d: await drawn(hall), lit: await mainLit(hall) };
  };
  const lit = (m: Awaited<ReturnType<typeof moment>>) => m.lit.wallpaper + m.lit.boxed;

  // Swap: as the box goes out, the wallpaper stays whole in the background's place (the box's own picture ready
  // unseen there); then it dissolves out as the box's picture comes in over it, the two adding up: never a cut to
  // black, never a dip.
  await heldChange(app, () => dispatch(win, { type: 'swapPip' }));
  await expect.poll(async () => (await pipNow(win))?.swapped).toBe(true);
  const changedAt = (await pipNow(win))?.changed?.at ?? 0;
  // Its picture ready unseen before the middle, as in a show (the box goes out over 250 ms meanwhile).
  await expect(
    hall.locator('[data-pip-main="source"][data-pip-ready] [data-pip-picture="media"] img'),
  ).toHaveCount(1);
  await expect
    .poll(() =>
      hall.evaluate(() => {
        const img = document.querySelector('[data-pip-main="source"] [data-pip-picture="media"] img');
        return img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0;
      }),
    )
    .toBe(true);
  for (const t of [50, 150, 245]) {
    const m = await moment(changedAt, t);
    expect(m.lit.wallpaper, `Swap at ${String(t)} ms: the wallpaper whole as the box goes out`).toBeCloseTo(
      1,
      2,
    );
    expect(m.lit.boxed, `Swap at ${String(t)} ms`).toBe(0);
  }
  for (const t of [255, 300, 375, 450, 495]) {
    const m = await moment(changedAt, t);
    expect(m.d).toMatchObject({ coming: { picture: 'source' }, going: { picture: 'background' }, moved: 0 });
    expect(lit(m), `Swap at ${String(t)} ms: never black, never a dip`).toBeCloseTo(1, 2);
  }
  const swapMiddle = await moment(changedAt, 375);
  expect(swapMiddle.lit.wallpaper, 'half way: the wallpaper half seen').toBeGreaterThan(0.2);
  expect(swapMiddle.lit.wallpaper).toBeLessThan(0.8);
  await holdClock(app, changedAt + 3000);
  await expect.poll(async () => (await drawn(hall)).box?.phase).toBe('still');
  expect(await mainLit(hall), 'swapped: the box’s own picture fills the main picture').toEqual({
    wallpaper: 0,
    boxed: 1,
  });
  await expect(hallScene).not.toHaveAttribute('data-nothing-up', /./u);

  // Swap back, once the first is over by the engine's clock: the box's picture goes as the wallpaper, kept unseen in
  // its place meanwhile, comes back under it; then the wallpaper whole. Never a cut in, never black.
  await expect.poll(() => Date.now() - changedAt).toBeGreaterThanOrEqual(pipSwapMs([]));
  await heldChange(app, () => dispatch(win, { type: 'swapPip' }));
  await expect.poll(async () => (await pipNow(win))?.swapped).toBe(false);
  const backAt = (await pipNow(win))?.changed?.at ?? 0;
  for (const t of [5, 50, 125, 200, 245]) {
    const m = await moment(backAt, t);
    expect(m.d).toMatchObject({ coming: { picture: 'background' }, going: { picture: 'source' }, moved: 0 });
    expect(lit(m), `Swap back at ${String(t)} ms: never black, never a dip`).toBeCloseTo(1, 2);
  }
  const backMiddle = await moment(backAt, 125);
  expect(backMiddle.lit.wallpaper, 'half way: the wallpaper half seen, not cut in').toBeGreaterThan(0.2);
  expect(backMiddle.lit.wallpaper).toBeLessThan(0.8);
  for (const t of [255, 400]) {
    const m = await moment(backAt, t);
    expect(m.lit, `Swap back at ${String(t)} ms: the wallpaper whole`).toEqual({ wallpaper: 1, boxed: 0 });
  }
  await holdClock(app, backAt + 3000);
  await expect.poll(async () => (await drawn(hall)).box?.phase).toBe('still');
  expect(await mainLit(hall)).toEqual({ wallpaper: 1, boxed: 0 });
  await expect(hallScene).toHaveAttribute('data-nothing-up', 'wallpaper');
  await holdClock(app, null);
  await app.close();
});

test('the slide up goes into the box with nothing behind it: it fades out as the box comes in, held at moments through it: never cut to black; one the Wallpaper hid is not seen going (alpha.31)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ ...WINDOWED, DRASHTI_TEST_CLOCK_HOLD: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const { slides } = await backdropAndWords(win);
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  await goLive(win, slides, 0);
  await expect(hall.locator('[data-pip-main="slide"]')).toContainText('Placeholder words one');
  const intoTheBox = () => dispatch(win, { type: 'showPip', source: { kind: 'slides' }, place: PLACE });
  // Fade, Calm: the box is in after 300 ms.
  const moment = async (t: number) => {
    await holdClock(app, ((await pipNow(win))?.shownAt ?? 0) + t);
    await expect.poll(async () => (await drawn(hall)).box?.at).toBe(t < 300 ? String(t) : '');
    return drawn(hall);
  };

  await heldChange(app, intoTheBox);
  for (const t of [0, 60, 150, 240, 290]) {
    const now = await moment(t);
    expect(now.going, `at ${String(t)} ms`).toMatchObject({ picture: 'slide', shown: true, at: String(t) });
    const seen = opacityOf(now.going?.opacity ?? '') + opacityOf(now.box?.opacity ?? '');
    expect(seen, `at ${String(t)} ms: the slide and the box together, never less than one whole`).toBeCloseTo(
      1,
      2,
    );
  }
  expect(await moment(400)).toMatchObject({ main: ['background'], going: null, inBox: ['slide'] });

  // Hidden by the Wallpaper as the box goes up: the hall never sees the slide it did not see.
  await holdClock(app, null);
  await dispatch(win, { type: 'hidePip' });
  await expect.poll(async () => (await drawn(hall)).pip).toBe('none');
  await dispatch(win, { type: 'setWallpaper', on: true });
  await expect(hall.getByTestId('wallpaper')).toBeVisible();
  await heldChange(app, intoTheBox);
  for (const t of [0, 150]) expect(await moment(t)).toMatchObject({ main: ['background'], going: null });
  await holdClock(app, null);
  await app.close();
});

test('the phone remote names the box, and is refused taking it off, swapping, moving or setting one up, in words; LIVE takes it off', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ ...NETWORK_ENV, ...WINDOWED });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  const { base } = await networkOn(win);
  const code = await pairingCode(win, 'remote', 'Placeholder phone');
  const phone = await device('chromium');
  try {
    await pairByQr(phone.page, base, code, '/remote');
    await expect(phone.page.getByTestId('connection')).toHaveText('Connected');
    await expect(phone.page.getByTestId('remote-pip')).toHaveCount(0);
    const asks = { win, page: phone.page };
    // Setting one up from a phone: refused (it never had a way; since alpha.23 the request is refused too).
    await expectPhoneRefuses(asks, 'POST', '/api/v1/pip/show', { source: { kind: 'slides' } }, 'computer');
    await dispatch(win, { type: 'showPip', source: { kind: 'slides' }, place: PLACE });
    const named = phone.page.getByTestId('remote-pip');
    await expect(named).toContainText('Picture in picture: the slides');
    await dispatch(win, { type: 'swapPip' });
    await expect(named).toContainText('(swapped)');
    // Its Take off, Swap and place from the phone: refused, the box as it was.
    await expectPhoneRefuses(asks, 'POST', '/api/v1/clear/pip', {}, 'computer');
    await expectPhoneRefuses(asks, 'POST', '/api/v1/pip/swap', {}, 'computer');
    await expectPhoneRefuses(asks, 'POST', '/api/v1/pip/place', { place: PLACE }, 'computer');
    expect(await pipNow(win)).toMatchObject({ source: { kind: 'slides' }, swapped: true });
    await expect(named).toContainText('(swapped)');
    // Taken off in LIVE (moved from the phone).
    await win.getByTestId('live-pip-take-off').click();
    await expect.poll(() => pipNow(win)).toBeNull();
    await expect(named).toHaveCount(0);
    await expect(hall.getByTestId('pip-box')).toHaveCount(0);
  } finally {
    await phone.close();
  }
  await app.close();
});

/** A placeholder picture for the box, made and put in Media. */
async function boxPicture(win: Page): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pip-'));
  const file = await drawPicture(win, join(dir, 'Placeholder box picture.png'), plain('21,128,61'));
  const [id = ''] = await importAndGetIds(win, [file]);
  return id;
}

test('the stream’s Camera layout shows the box with the hall’s picture at full frame, swapped as the hall has it; over its own camera, never', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ ...WINDOWED, DRASHTI_TEST_FAKE_DEVICES: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const { backdrop, slides } = await backdropAndWords(win);
  const boxed = await boxPicture(win);
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  // A picture up behind and no slide: the Camera layout shows the hall's picture instead of its camera.
  await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId: backdrop, media: 'image', fit: 'fill', loop: false },
  });
  await dispatch(win, { type: 'showPip', source: { kind: 'media', mediaId: boxed }, place: PLACE });
  await expect(hall.getByTestId('pip-box')).toHaveCount(1);
  await win.getByTestId('open-stream').click();
  const program = await windowShowing(app, (p) => p.url().includes('stream.html'), 'stream');
  const root = program.getByTestId('program-root');
  await expect(root).toHaveAttribute('data-fonts', 'ready', { timeout: 60_000 });
  await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('camera'));
  await expect(root).toHaveAttribute('data-layout', 'camera');
  const full = program.getByTestId('program-full');
  await expect(full).toHaveCount(1);
  // The box with it, where the hall has it, its own picture in it.
  await expect(full.getByTestId('pip-box')).toHaveCount(1);
  await expect.poll(async () => (await drawn(program)).box?.phase).toBe('still');
  const onStream = await drawn(program);
  expect(onStream).toMatchObject({
    pip: 'up',
    main: ['background', 'slide'],
    inBox: ['source'],
    box: { source: 'media', corner: 'bottom-right', size: 'medium' },
  });
  expect(onStream.box?.rect).toBe(rectOn(onStream.canvas, PLACE));
  await expect(full.locator('[data-pip-main="background"] [data-layer="background"]')).toHaveCount(1);
  // Swapped, as the hall has it: the box's picture full, the background small in the box; and back.
  await dispatch(win, { type: 'swapPip' });
  await expect.poll(async () => (await drawn(program)).main, { timeout: 5000 }).toEqual(['source', 'slide']);
  await expect.poll(async () => (await drawn(program)).inBox, { timeout: 5000 }).toEqual(['background']);
  await dispatch(win, { type: 'swapPip' });
  await expect
    .poll(async () => (await drawn(program)).main, { timeout: 5000 })
    .toEqual(['background', 'slide']);
  // A slide with words: the stream shows its own camera with the words as a lower third, and no box.
  await goLive(win, slides, 0);
  await expect(full).toHaveCount(0);
  await expect(program.getByTestId('lower-third')).toBeVisible();
  await expect(program.getByTestId('pip-box')).toHaveCount(0);
  await expect(hall.getByTestId('pip-box')).toHaveCount(1);
  // A video input behind (Chromium's fake camera), the slides in the box and a picture slide up: at full frame
  // the hall's picture, the input its main picture and the slide small in the box; swapped, the box shows the
  // input. With a box up the input is the hall's picture, never black there.
  const inputId = await win.evaluate(
    async (device) => {
      const made = await (globalThis as PageGlobals).drashti.videoInputs.add({
        name: 'Placeholder input',
        device,
        fit: 'fit',
      });
      if (!made.ok) throw new Error(made.message);
      return made.view.inputs.find((i) => i.name === 'Placeholder input')?.id ?? '';
    },
    await fakeCamera(win),
  );
  await dispatch(win, { type: 'showInput', inputId });
  await dispatch(win, { type: 'showPip', source: { kind: 'slides' }, place: PLACE });
  const pictureSlide = await makeSlides(win, 'Placeholder picture slide', [{ picture: boxed }], {
    kind: 'cut',
    durationMs: 0,
  });
  await goLive(win, pictureSlide, 0);
  await expect(full).toHaveCount(1);
  await expect(
    full.locator('[data-pip-main="background"]:not([data-pip-ready]) [data-kind="input"]'),
  ).toHaveCount(1);
  await expect(full.locator('[data-testid="pip-box"] [data-layer="slide"]')).toHaveCount(1);
  await dispatch(win, { type: 'swapPip' });
  await expect(
    full.locator(
      '[data-testid="pip-box"] [data-pip-slot="background"]:not([data-pip-ready]) [data-kind="input"]',
    ),
  ).toHaveCount(1, { timeout: 5000 });
  await expect(
    full.locator('[data-pip-main="slide"]:not([data-pip-ready]) [data-layer="slide"]'),
  ).toHaveCount(1);
  // The Slides layout: the hall's picture, the box with it.
  await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('slides'));
  await expect(root).toHaveAttribute('data-layout', 'slides');
  await expect(program.getByTestId('pip-box')).toHaveCount(1);
  await win.getByRole('button', { name: 'Close stream' }).click();
  await app.close();
});

test('a key and fill group leaves the box out (Session 55: by its role, Looks having gone)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(WINDOWED);
  const win = await operatorPage(app);
  await operatorReady(win);
  const boxed = await boxPicture(win);
  // A key and fill group on this computer's display: its one screen is the fill.
  const switcher = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.screens.createGroup('Placeholder switcher');
    if (!made.ok) throw new Error(made.message);
    const id = made.snapshot.groups.find((g) => g.name === 'Placeholder switcher')?.id ?? '';
    const role = await d.screens.setGroupRole(id, 'keyfill');
    if (!role.ok) throw new Error(role.message);
    // Keep these screens? (Session 50), wherever it asks: kept, as a test needs the output.
    if ((await d.screens.pending()) !== null) await d.screens.keep();
    const display = made.snapshot.displays[0]?.id ?? -1;
    const used = await d.screens.assignDisplay(id, display, { coverOperator: true });
    if (!used.ok) throw new Error(used.message);
    if ((await d.screens.pending()) !== null) await d.screens.keep();
    return id;
  });
  const fill = await outputPage(app);
  await expect(fill.getByTestId('output-root')).toHaveAttribute('data-feed', 'fill');
  await outputReady(fill);
  const layers = async () => (await engineState(win)).look.groups[switcher]?.layers ?? [];
  // A box up: the key and fill group leaves it out.
  await dispatch(win, { type: 'showPip', source: { kind: 'media', mediaId: boxed }, place: PLACE });
  await expect.poll(async () => (await pipNow(win))?.source.kind).toBe('media');
  expect(await layers()).not.toContain('pip');
  await expect(fill.getByTestId('scene')).toHaveAttribute('data-pip', 'none');
  await expect(fill.getByTestId('pip-box')).toHaveCount(0);
  await app.close();
});
