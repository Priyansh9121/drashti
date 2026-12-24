import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { NEW_LOWER_THIRD } from '../../src/shared/lower-thirds';
import { DEFAULT_MESSAGE_LOOK, type MessageLook } from '../../src/shared/message-look';
import { nodeScreenReady, waitsFor } from './ci-virtual-mac';
import { device, NETWORK_ENV, networkOn, pairByQr, pairingCode } from './devices';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from './helpers';
import { launchMain, launchNode, pairNode } from './nodes';
import { engineState, goLive, holdClock, makeSlides } from './placeholder-slides';
import { makeTestVideo } from './test-media';

/*
 * What a screen's page loads only once it has drawn (alpha.31, render/later-piece.ts): a hall message's movement
 * (message-motion.ts) and what draws the Big moments (big-moment-backends.ts). Pressed before they have come, on a hall
 * six times slower with a film playing, or where they never come (a node's or a phone's page): the message stands at
 * once, whole, and the Whirlwind's slide fades in on its clock, never back and never empty; once they are there, the
 * next message moves and the next Whirlwind flies. A phone or a tablet whose Wi-Fi is gone as they are asked for opens
 * its page once more by itself (web/recover-once.ts), and then asks for them again while the page stands: a lower
 * third, drawn by nothing else, is seen on a speaker's tablet as soon as its drawing has come. Placeholder words and a
 * generated film only.
 */

/** Either piece, under its own address and under those it is asked for again by. */
const PIECE = /\/(message-motion|big-moment-backends)-[^/]+\.js(?:\?again=\d+)?$/u;
type How = 'hold' | 'refuse' | 'let';
type Pieces = typeof globalThis & {
  pieces?: { how: How; asked: string[]; held: (() => void)[] };
};

/** Every page of this Drashti opened from now on: its later pieces held back, or refused. */
const holdPieces = (app: ElectronApplication, how: How) =>
  app.evaluate(
    ({ session }, { how, piece }) => {
      const pieces: NonNullable<Pieces['pieces']> = { how, asked: [], held: [] };
      (globalThis as Pieces).pieces = pieces;
      const ours = new RegExp(piece, 'u');
      session.defaultSession.webRequest.onBeforeRequest((details, answer) => {
        const name = ours.exec(details.url)?.[1];
        if (name === undefined) {
          answer({});
          return;
        }
        pieces.asked.push(name);
        if (pieces.how === 'refuse') answer({ cancel: true });
        else if (pieces.how === 'let') answer({});
        else
          pieces.held.push(() => {
            answer({});
          });
      });
    },
    { how, piece: PIECE.source },
  );
const askedFor = (app: ElectronApplication) => app.evaluate(() => (globalThis as Pieces).pieces?.asked ?? []);
/** They come: those held back, and every one asked for from now on. */
const letPieces = (app: ElectronApplication) =>
  app.evaluate(() => {
    const { pieces } = globalThis as Pieces;
    if (!pieces) return;
    pieces.how = 'let';
    for (const go of pieces.held.splice(0)) go();
  });

const look = (row: 'top' | 'middle'): MessageLook => ({
  ...DEFAULT_MESSAGE_LOOK,
  place: { row, column: 'centre' },
  animation: 'across-left-steady',
  behind: 'box',
});
const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);
const show = (win: Page, id: string, row: 'top' | 'middle' = 'top') =>
  dispatch(win, { type: 'showMessage', message: { id, text: `Placeholder ${id} words`, look: look(row) } });
const takeOff = (win: Page, id: string) => dispatch(win, { type: 'hideMessage', messageId: id });

/** From the next message on: what each frame shows of it, first to last (its opacity, moved or not, its phase). */
async function watchMessage(page: Page, id: string): Promise<() => Promise<Seen[]>> {
  await page.evaluate((id) => {
    const seen: Seen[] = [];
    (globalThis as typeof globalThis & { seenMessage?: Seen[] }).seenMessage = seen;
    const step = () => {
      if ((globalThis as typeof globalThis & { seenMessage?: Seen[] }).seenMessage !== seen) return;
      const box = document.querySelector<HTMLElement>(`[data-message="${id}"]`);
      const band = box?.querySelector<HTMLElement>('[data-message-band]');
      if (box && band) {
        const s = getComputedStyle(band);
        seen.push({
          phase: box.dataset['phase'] ?? '',
          whole: s.opacity === '1' && s.transform === 'none' && s.clipPath === 'none',
          words: band.textContent,
        });
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, id);
  return () =>
    page.evaluate(() => {
      const all = globalThis as typeof globalThis & { seenMessage?: Seen[] };
      const seen = all.seenMessage ?? [];
      delete all.seenMessage;
      return seen;
    });
}
interface Seen {
  phase: string;
  whole: boolean;
  words: string;
}

/** It stood whole, its words in it, from its first frame here to the last. */
async function stoodAtOnce(page: Page, id: string, seen: () => Promise<Seen[]>): Promise<void> {
  await expect(page.locator(`[data-message="${id}"]`)).toHaveAttribute('data-phase', 'still');
  const frames = await seen();
  expect(frames.length, 'frames with the message').toBeGreaterThan(0);
  expect(
    frames.filter((f) => f.phase !== 'still' || !f.whole || f.words !== `Placeholder ${id} words`),
  ).toEqual([]);
}

/** What moves a message has come: the next one on this page comes in with its movement. */
const nextMoves = (page: Page, win: Page) =>
  expect
    .poll(async () => {
      await takeOff(win, 'probe');
      await show(win, 'probe', 'middle');
      return page.locator('[data-message="probe"]').last().getAttribute('data-phase');
    })
    .toBe('in');

test('A message and a Whirlwind pressed before what moves them has come go up at once, on a slow hall with a film playing', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_CLOCK_HOLD: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const film = await makeTestVideo(
      win,
      join(mkdtempSync(join(tmpdir(), 'drashti-late-pieces-')), 'Placeholder film.mp4'),
      { seconds: 8, width: 1280, height: 720, fps: 30, h264: true },
    );
    const [filmId = ''] = await importAndGetIds(win, [film]);
    const slides = await makeSlides(
      win,
      'Placeholder late slides',
      ['first', 'second', 'third'].map((w) => ({ words: `Placeholder ${w} slide`, background: '#1d3557' })),
      { kind: 'whirlwind', durationMs: 2000 },
    );
    await holdPieces(app, 'hold');
    await setUpScreen(win, 'Main Hall', 0);
    const hall = await outputPage(app);
    await hall.emulateMedia({ reducedMotion: 'no-preference' });
    await outputReady(hall);
    await dispatch(win, {
      type: 'setBackground',
      background: { kind: 'media', mediaId: filmId, media: 'video', fit: 'fill', loop: true },
    });
    await hall.waitForFunction(() => {
      const v = document.querySelector<HTMLVideoElement>('[data-layer="background"] video');
      return v && !v.paused && v.currentTime > 0;
    });
    const cdp = await hall.context().newCDPSession(hall);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });

    // A film leaves no idle moment: asked for all the same, by its limit, and on its way.
    await expect.poll(() => askedFor(app)).toContain('message-motion');
    const seen = await watchMessage(hall, 'early');
    const pressed = Date.now();
    await show(win, 'early');
    await expect(hall.locator('[data-message="early"]')).toBeVisible();
    test
      .info()
      .annotations.push({ type: 'message up after', description: `${String(Date.now() - pressed)} ms` });
    await stoodAtOnce(hall, 'early', seen);

    // The Whirlwind's slide: a fade by its clock, each frame no less there than the last, and there at its end.
    await goLive(win, slides, 0);
    await expect(hall.locator('[data-layer="slide"]').first()).toContainText('Placeholder first slide');
    await expect(hall.locator('[data-fading="true"]')).toHaveCount(0);
    await hall.evaluate(() => {
      const there: number[] = [];
      (globalThis as typeof globalThis & { thereNow?: number[] }).thereNow = there;
      const step = () => {
        const coming = document.querySelector<HTMLElement>(
          '[data-layer="slide"][data-transition="whirlwind"] [data-slide-in]',
        );
        if (coming) there.push(Number(getComputedStyle(coming).opacity));
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    await goLive(win, slides, 1);
    await expect(hall.locator('[data-layer="slide"][data-transition="whirlwind"]')).toHaveCount(1);
    await expect(hall.locator('[data-fading="true"]')).toHaveCount(0, { timeout: 10_000 });
    await expect(hall.locator('[data-layer="slide"]').first()).toContainText('Placeholder second slide');
    const there = await hall.evaluate(
      () => (globalThis as typeof globalThis & { thereNow?: number[] }).thereNow ?? [],
    );
    expect(there.length, 'frames of the fade').toBeGreaterThan(5);
    expect(there.filter((is, i) => is < (there[i - 1] ?? 0) - 0.01)).toEqual([]);
    expect(await askedFor(app)).toContain('big-moment-backends');

    // They come: the message that stands stays as it stands and goes out moving; the next ones move.
    await letPieces(app);
    await nextMoves(hall, win);
    await expect(hall.locator('[data-message="early"]')).toHaveAttribute('data-phase', 'still');
    await takeOff(win, 'early');
    await expect(hall.locator('[data-message="early"]')).toHaveAttribute('data-phase', 'out');
    await expect(hall.locator('[data-message="early"]')).toHaveCount(0);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await holdClock(app, 0);
    await goLive(win, slides, 2);
    const at = (await engineState(win)).layers.slide?.shownAt ?? 0;
    await expect(hall.locator('[data-layer="slide"]').first()).toHaveAttribute('data-fade-start', String(at));
    await holdClock(app, at + 1000);
    await expect
      .poll(
        () =>
          hall
            .locator('canvas[data-transition-shader="whirlwind"]')
            .evaluateAll((all) => all.map((c) => getComputedStyle(c).display)),
        { timeout: 30_000 },
      )
      .toEqual([expect.not.stringMatching('none')]);
    await holdClock(app, null);
  } finally {
    await app.close();
  }
});

/**
 * The Wi-Fi of a phone or a tablet gone in each opening of its page from the first later piece on that `lost` names,
 * until it is let back. How often the page was opened, and how often something was refused in this opening.
 */
async function losesWifi(page: Page, path: string, lost: RegExp) {
  const wifi = { opened: 0, refused: 0, back: false };
  let gone = false;
  page.on('response', (r) => {
    if (r.request().resourceType() !== 'document' || new URL(r.url()).pathname !== path) return;
    wifi.opened++;
    wifi.refused = 0;
    gone = false;
  });
  await page.route('**/assets/**', (route) => {
    gone ||= lost.test(route.request().url());
    if (!gone || wifi.back) return route.continue();
    wifi.refused++;
    return route.abort('internetdisconnected');
  });
  return wifi;
}

/** Both openings lost it: the page's own, and the one it made by itself. */
const lostTwice = (wifi: { opened: number; refused: number }) =>
  expect.poll(() => ({ opened: wifi.opened, lost: wifi.refused > 0 })).toEqual({ opened: 2, lost: true });

test('A phone whose Wi-Fi is gone as what moves a message is asked for shows it whole, and moves the next once it is back', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp(NETWORK_ENV);
  const phone = await device('chromium');
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const { base } = await networkOn(win);
    const wifi = await losesWifi(phone.page, '/remote', PIECE);
    await pairByQr(phone.page, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    await lostTwice(wifi);
    await expect(phone.page.getByTestId('remote-live')).toBeVisible();
    const seen = await watchMessage(phone.page, 'early');
    await show(win, 'early');
    await expect(phone.page.locator('[data-message="early"]')).toHaveCount(1);
    await stoodAtOnce(phone.page, 'early', seen);
    wifi.back = true;
    await nextMoves(phone.page, win);
    expect(wifi.opened, 'the page stood').toBe(2);
  } finally {
    await phone.close();
    await app.close();
  }
});

for (const engine of ['chromium', 'webkit'] as const)
  test(`A speaker’s tablet whose Wi-Fi is gone as the lower thirds’ drawing is asked for shows the one that is up soon after it is back, with no word over it (${engine})`, async () => {
    test.setTimeout(180_000);
    const { app } = await launchApp(NETWORK_ENV);
    const tablet = await device(engine);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await setUpScreen(win);
      const { base } = await networkOn(win);
      const third = (id: string) =>
        dispatch(win, {
          type: 'showLowerThird',
          lowerThird: { ...NEW_LOWER_THIRD, id, lines: [`Placeholder ${id}`, '', ''] },
        });
      // With Stage off a tablet shows the audience picture.
      await win.evaluate(() => (globalThis as PageGlobals).drashti.screenSwitches.turn('stage', false));
      await third('early');
      const wifi = await losesWifi(tablet.page, '/stage', /\/LowerThirdDrawing-[^/]+$/u);
      await pairByQr(tablet.page, base, await pairingCode(win, 'stage', 'Placeholder tablet'), '/stage');
      await lostTwice(wifi);
      await expect(tablet.page.getByTestId('stage-audience-picture')).toBeVisible();
      await expect(tablet.page.getByTestId('page-not-loaded')).toHaveCount(0);
      await expect(tablet.page.getByTestId('lower-third-layer')).toHaveCount(0);
      wifi.back = true;
      // By itself, 2 or 10 s after the last time.
      const layer = tablet.page.getByTestId('lower-third-layer').last();
      await expect(layer).toContainText('Placeholder early', { timeout: 15_000 });
      await third('next');
      await expect(layer).toContainText('Placeholder next');
      expect(wifi.opened, 'the page stood').toBe(2);
    } finally {
      await tablet.close();
      await app.close();
    }
  });

test('A node’s screen that cannot load what moves a message shows it whole', async () => {
  test.setTimeout(240_000);
  const main = await launchMain();
  const node = await launchNode();
  try {
    const nodeId = await pairNode(main, node);
    await setUpScreen(main.win, 'Placeholder Hall', 1);
    await holdPieces(node.app, 'refuse');
    const displays = () =>
      main.win.evaluate(
        async (id) =>
          (
            (await (globalThis as PageGlobals).drashti.screens.get()).nodes.find((n) => n.id === id)
              ?.displays ?? []
          ).map((d) => d.id),
        nodeId,
      );
    await expect.poll(async () => (await displays()).length).toBeGreaterThanOrEqual(2);
    const assigned = await main.win.evaluate(
      async ({ nodeId, displayId }) => {
        const { screens } = (globalThis as PageGlobals).drashti;
        const group = (await screens.get()).groups.find((g) => g.name === 'Placeholder Hall');
        return screens.assignNodeDisplay(group?.id ?? '', nodeId, displayId);
      },
      { nodeId, displayId: (await displays())[1] ?? -1 },
    );
    expect(assigned.ok).toBe(true);
    const out = await outputPage(node.app);
    await nodeScreenReady(await waitsFor(main.win), out);
    await expect.poll(() => askedFor(node.app)).toContain('message-motion');
    const seen = await watchMessage(out, 'early');
    await show(main.win, 'early');
    await expect(out.locator('[data-message="early"]')).toBeVisible();
    await stoodAtOnce(out, 'early', seen);
    await takeOff(main.win, 'early');
    await expect(out.locator('[data-message="early"]')).toHaveCount(0);
  } finally {
    await node.app.close();
    await main.app.close();
  }
});
