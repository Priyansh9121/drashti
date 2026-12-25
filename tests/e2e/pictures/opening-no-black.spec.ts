import { DEFAULT_DARK, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { OPENING_TIMES } from '../../../src/shared/wallpapers/opening';
import { OPENING_LIGHT } from '../../../src/shared/wallpapers/opening-light';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, OWN_APPEARANCE, operatorPage, operatorReady, relaunchApp } from '../helpers/helpers';

/*
 * No black as Drashti starts with its opening (alpha.28, the owner's look at his alpha.28 build, 11 Dec 2026 ~18:27:
 * "the startup, has black, then photo, then starts ... i dont want black at all"; his pick: the lamp-light reveal,
 * shared/wallpapers/opening.ts). The operator window opens on the reveal's warm field, so its very first frame is warm, and every
 * frame it draws from its page's first moments until the opening starts going into the window is warm too: never the
 * black it held on while the window started underneath, nor Black's own near-black window colour. Light and dark
 * appearances alike, and still (Interface motion Off) too. Generated pictures only (the tests' placeholder photo).
 */

const ASK = { DRASHTI_TEST_OPENING: '1' } as const;
/**
 * A frame reads as black when the mean of its pixels' brightest channel (0-255) is below this. Black's window colour
 * (#110a0c) is 17; the reveal's dark field (#4b2e17) is 75 before its glow; its light field 246.
 */
const NEAR_BLACK = 40;

/**
 * A pixel is the placeholder photo's when its blue stands this far over its red: the placeholder's right half is deep
 * blue (40, 60, 110: tests/e2e/pictures/opening-photo.ts), and the reveal's warm field and glow never are (red over green over
 * blue, shared/wallpapers/opening-light.ts).
 */
const PHOTO_BLUE = 30;
/** A frame shows the photo when at least this share of its pixels are the photo's blue (about 0.4 when it is whole). */
const PHOTO_SHARE = 0.1;
/**
 * The longest the operator window may be on screen before its frames show the photo (the owner, 11 Dec ~23:54, his
 * third alpha.28 app: "startup is very slow and coulnt see the photo"). The photo is asked for and decoded as the
 * window opens, and it is up from its first frame; it never waits for the window underneath to be ready, nor for the
 * hall's screens. That wait is the hand-off's alone.
 */
const PHOTO_AFTER_SHOWN_MS = 300;

/**
 * A frame the operator window drew: when Main had it (ms since 1970), how light it is (as NEAR_BLACK reads it), and the
 * shares of its pixels whose first channel stands PHOTO_BLUE over their third (`over0`), and the other way (`over2`).
 * A bitmap's channel order is the platform's: the window's first frame, its warm field, says which is red.
 */
interface FrameRead {
  t: number;
  light: number;
  over0: number;
  over2: number;
}

/** The share of a frame's pixels that are the photo's blue, its channel order read from the window's first frame. */
function photoShare(first: FrameRead, f: FrameRead): number {
  return first.over2 > first.over0 ? f.over0 : f.over2;
}

type FrameGlobals = typeof globalThis & {
  openingFrames?: FrameRead[];
  /** The operator window's colour as its page started (null: it was made before the test could look). */
  openingWindowColour?: string | null;
  openingFramesStop?: () => void;
  /** When the operator window was shown (ms since 1970). */
  openingShownAt?: number;
};

/** How light a colour (#rrggbb, or #aarrggbb as Electron gives one) is, as NEAR_BLACK reads it. */
function lightOfColour(hex: string): number {
  const digits = hex.replace('#', '').slice(-6);
  return Math.max(...[0, 2, 4].map((i) => Number.parseInt(digits.slice(i, i + 2), 16)));
}

/** What the operator window's page noted of the opening as it played (watchSettle), kept after it has gone. */
interface OpeningSeen {
  /** When it started going into the window (ms since 1970): the last start its fade had. */
  openingSettleAt?: number;
  /** Its cover was there and visible (as toBeVisible reads it). */
  openingCover?: boolean;
  /** It was still (`data-opening-motion` "still"). */
  openingStill?: boolean;
}

/** The page noted this (watchSettle), however late the test looks: the opening may have gone by then. */
async function noted(
  win: Page,
  key: 'openingCover' | 'openingStill',
  message: string,
  timeout?: number,
): Promise<void> {
  await expect
    .poll(() => win.evaluate((k) => (globalThis as OpeningSeen)[k] ?? null, key), { message, timeout })
    .not.toBeNull();
}

/**
 * In the operator window's page from its first moments (watchOperatorWindow puts it there): when the opening starts
 * going into the window (ms since 1970), its whole's fade (OPENING_TIMES.fadeOut) from when its two seconds began, on
 * the page's clock. Read again at every look and as the fade ends, the last one kept: a fade held at its hand-off (or
 * with its timing kept there while it holds) starts again from there once let go, and the opening cancels its parts as
 * it goes. Kept on the page after the opening has gone, so a look that comes late still reads it (integ's m68b, 13 Dec:
 * under load the first look came after the opening had gone).
 */
function watchSettle(fadeStart: number): void {
  const g = globalThis as OpeningSeen;
  const followed = new WeakSet<Animation>();
  const read = (fade: Animation) => {
    const start = fade.startTime;
    if (typeof start === 'number') g.openingSettleAt = performance.timeOrigin + start + fadeStart;
  };
  let came = false;
  const until = performance.now() + 120_000;
  const look = () => {
    const root = document.querySelector('[data-testid="opening"]');
    const fade = root?.getAnimations().find((a) => (a.effect?.getTiming().delay ?? 0) === fadeStart);
    if (fade) {
      if (!followed.has(fade)) {
        followed.add(fade);
        fade.addEventListener('finish', () => {
          read(fade);
        });
      }
      read(fade);
    }
    const cover = document.querySelector('[data-testid="opening-start"]');
    if (cover && !g.openingCover) {
      const box = cover.getBoundingClientRect();
      if (box.width > 0 && box.height > 0 && getComputedStyle(cover).visibility !== 'hidden')
        g.openingCover = true;
    }
    if (root) {
      came = true;
      if (root.getAttribute('data-opening-motion') === 'still') g.openingStill = true;
    } else if (came || performance.now() > until) return;
    setTimeout(look, 50);
  };
  look();
}

/**
 * From the operator window's making: its colour then, and each frame it draws from its page's first moments (a frame
 * subscription before dom-ready gets nothing: warm-up.spec.ts), read small. Asked as soon as Drashti has started, long
 * before its first window is made; a window made already is said (null colour) and fails the test.
 */
async function watchOperatorWindow(app: ElectronApplication): Promise<void> {
  const settle = `(${watchSettle.toString()})(${String(OPENING_TIMES.fadeOut.start)})`;
  const watching = [PHOTO_BLUE, settle] as const;
  await app.evaluate(({ app: electronApp, BrowserWindow }, [blueOver, settle]) => {
    const g = globalThis as FrameGlobals;
    const frames: FrameRead[] = [];
    g.openingFrames = frames;
    g.openingWindowColour = BrowserWindow.getAllWindows().length > 0 ? null : undefined;
    electronApp.on('browser-window-created', (_event, w) => {
      // Read once its page has started (read as it is made, Electron can still say #000000), long before the opening
      // ends: the colour it opened on.
      w.webContents.once('dom-ready', () => {
        if (!w.webContents.getURL().includes('/index.html') || g.openingFramesStop) return;
        if (g.openingWindowColour === undefined) g.openingWindowColour = w.getBackgroundColor();
        // When it starts going into the window, followed in its page from here (watchSettle).
        void w.webContents.executeJavaScript(settle).catch(() => undefined);
        if (w.isVisible()) g.openingShownAt = Date.now();
        else
          w.once('show', () => {
            g.openingShownAt = Date.now();
          });
        w.webContents.beginFrameSubscription(false, (image) => {
          // The brightest channel needs no channel order; the photo's blue is read both ways (PHOTO_BLUE).
          const bytes = image.resize({ width: 64 }).toBitmap();
          let sum = 0;
          let over0 = 0;
          let over2 = 0;
          let n = 0;
          for (let i = 0; i + 3 < bytes.length; i += 4) {
            const [c0, c1, c2] = [bytes[i] ?? 0, bytes[i + 1] ?? 0, bytes[i + 2] ?? 0];
            sum += Math.max(c0, c1, c2);
            if (c0 - c2 >= blueOver) over0 += 1;
            if (c2 - c0 >= blueOver) over2 += 1;
            n += 1;
          }
          const share = (k: number) => (n > 0 ? k / n : 0);
          frames.push({
            t: Date.now(),
            light: n > 0 ? sum / n : -1,
            over0: share(over0),
            over2: share(over2),
          });
        });
        g.openingFramesStop = () => {
          if (!w.isDestroyed()) w.webContents.endFrameSubscription();
        };
      });
    });
  }, watching);
}

/**
 * When the opening started going into the window (ms since 1970), as its page followed it from its first moments
 * (watchSettle): read once it has gone, so the last start its fade had.
 */
async function settleAt(win: Page): Promise<number> {
  const at = await win.waitForFunction(() => (globalThis as OpeningSeen).openingSettleAt ?? null, undefined, {
    timeout: 30_000,
    polling: 50,
  });
  return Number(await at.jsonValue());
}

/** A start of the same version after a quit on purpose, in this appearance (and still if asked), the opening asked. */
async function startInLook(look: 'white' | 'black', still = false): Promise<{ app: ElectronApplication }> {
  // In the look it chooses, whatever the run's own switch: CI's Black job starts every other Drashti in Black
  // (DRASHTI_TEST_APPEARANCE), which turned White's start into Black's (rehearsal 2, 12 Dec: #4b2e17).
  const first = await launchApp(OWN_APPEARANCE);
  const win = await operatorPage(first.app);
  await operatorReady(win);
  const chosen = await win.evaluate(
    (id) => (globalThis as PageGlobals).drashti.appearance.choose(id),
    look === 'black' ? DEFAULT_DARK.id : DEFAULT_LIGHT.id,
  );
  expect(chosen.ok).toBe(true);
  if (still) {
    const off = await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off'));
    expect(off.ok).toBe(true);
  }
  await first.app.close();
  const again = await relaunchApp(first.userData, { ...ASK, ...OWN_APPEARANCE });
  await watchOperatorWindow(again.app);
  return again;
}

async function expectNoBlack(app: ElectronApplication, base: 'light' | 'dark'): Promise<void> {
  const win = await operatorPage(app);
  // Its cover came, and when it started going into the window, each from its page's own note (watchSettle): under load
  // a look can come after the opening has gone (integ's m68b, 13 Dec). Read once it has gone: its fade's last start.
  await noted(win, 'openingCover', 'its cover, visible', 15_000);
  await expect(win.getByTestId('opening-start')).toHaveCount(0, { timeout: 20_000 });
  const settle = await settleAt(win);
  const seen = await app.evaluate(() => {
    const g = globalThis as FrameGlobals;
    g.openingFramesStop?.();
    return { colour: g.openingWindowColour ?? null, frames: g.openingFrames ?? [] };
  });
  // The window's first frame, before its page draws: the reveal's warm field.
  expect(seen.colour, 'the operator window was made before the test could look').not.toBeNull();
  const colour = (seen.colour ?? '').toLowerCase();
  // Said, and the frames read too (a soft check fails the test all the same).
  expect
    .soft(colour.slice(-6), `the window's own colour (${colour})`)
    .toBe(OPENING_LIGHT[base].field.slice(1));
  expect
    .soft(lightOfColour(colour), `how light the window's own colour is`)
    .toBeGreaterThanOrEqual(NEAR_BLACK);
  // Every frame from its page's first moments until it starts going into the window: never black.
  const before = seen.frames.filter((f) => f.t < settle);
  expect(before.length, 'frames drawn before it settled').toBeGreaterThan(5);
  const darkest = before.reduce((d, f) => (f.light < d.light ? f : d), before[0] ?? { t: 0, light: -1 });
  const black = before.filter((f) => f.light < NEAR_BLACK);
  expect(
    black.length,
    `frames that read as black: ${String(black.length)} of ${String(before.length)} (darkest ${darkest.light.toFixed(1)}, ${String(settle - darkest.t)} ms before it settled)`,
  ).toBe(0);
}

test('White: the operator window opens warm and no frame is black until the opening goes into the window', async () => {
  test.setTimeout(120_000);
  const { app } = await startInLook('white');
  try {
    await expectNoBlack(app, 'light');
  } finally {
    await app.close();
  }
});

test('Black: the operator window opens on the reveal’s warm field, never its near-black colour, and no frame is black until the opening goes into the window', async () => {
  test.setTimeout(120_000);
  const { app } = await startInLook('black');
  try {
    await expectNoBlack(app, 'dark');
  } finally {
    await app.close();
  }
});

test('Black with Interface motion Off: still, and still no black frame', async () => {
  test.setTimeout(120_000);
  const { app } = await startInLook('black', true);
  try {
    const win = await operatorPage(app);
    // Still, from its page's note (watchSettle), as its cover is.
    await noted(win, 'openingStill', 'still');
    await expectNoBlack(app, 'dark');
  } finally {
    await app.close();
  }
});

test('the photo is up within 300 ms of the operator window showing, never waiting for the window underneath to be ready', async () => {
  test.setTimeout(120_000);
  const { app } = await startInLook('white');
  try {
    const win = await operatorPage(app);
    await noted(win, 'openingCover', 'its cover, visible', 15_000);
    await expect(win.getByTestId('opening-start')).toHaveCount(0, { timeout: 30_000 });
    const seen = await app.evaluate(() => {
      const g = globalThis as FrameGlobals;
      g.openingFramesStop?.();
      return { shownAt: g.openingShownAt ?? null, frames: g.openingFrames ?? [] };
    });
    expect(seen.shownAt, 'when the operator window was shown').not.toBeNull();
    const shownAt = seen.shownAt ?? 0;
    const [warm] = seen.frames;
    expect(warm, 'the window drew frames').toBeDefined();
    const photoOf = (f: FrameRead) => (warm ? photoShare(warm, f) : 0);
    const first = seen.frames.find((f) => photoOf(f) >= PHOTO_SHARE);
    const most = Math.max(0, ...seen.frames.map(photoOf));
    expect(first, `a frame with the photo (most of its blue in any frame: ${most.toFixed(2)})`).toBeDefined();
    expect(
      (first?.t ?? Number.POSITIVE_INFINITY) - shownAt,
      `ms from the window shown to its first frame with the photo (${String(seen.frames.length)} frames)`,
    ).toBeLessThanOrEqual(PHOTO_AFTER_SHOWN_MS);
  } finally {
    await app.close();
  }
});
