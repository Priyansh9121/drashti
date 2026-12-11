import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { OPENING_TIMES } from '../../src/shared/opening';
import { OPENING_LIGHT } from '../../src/shared/opening-light';
import type { PageGlobals } from './helpers';
import { launchApp, operatorPage, operatorReady, relaunchApp } from './helpers';

/*
 * No black as Drashti starts with its opening (alpha.28, the owner's look at his alpha.28 build, 11 Dec 2026 ~18:27:
 * "the startup, has black, then photo, then starts ... i dont want black at all"; his pick: the lamp-light reveal,
 * shared/opening.ts). The operator window opens on the reveal's warm field, so its very first frame is warm, and every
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

/** A frame the operator window drew: when Main had it (ms since 1970), and how light it is (as NEAR_BLACK reads it). */
interface FrameRead {
  t: number;
  light: number;
}

type FrameGlobals = typeof globalThis & {
  openingFrames?: FrameRead[];
  /** The operator window's colour as its page started (null: it was made before the test could look). */
  openingWindowColour?: string | null;
  openingFramesStop?: () => void;
};

/** How light a colour (#rrggbb, or #aarrggbb as Electron gives one) is, as NEAR_BLACK reads it. */
function lightOfColour(hex: string): number {
  const digits = hex.replace('#', '').slice(-6);
  return Math.max(...[0, 2, 4].map((i) => Number.parseInt(digits.slice(i, i + 2), 16)));
}

/**
 * From the operator window's making: its colour then, and each frame it draws from its page's first moments (a frame
 * subscription before dom-ready gets nothing: warm-up.spec.ts), read small. Asked as soon as Drashti has started, long
 * before its first window is made; a window made already is said (null colour) and fails the test.
 */
async function watchOperatorWindow(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ app: electronApp, BrowserWindow }) => {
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
        w.webContents.beginFrameSubscription(false, (image) => {
          const bytes = image.resize({ width: 64 }).toBitmap();
          let sum = 0;
          let n = 0;
          for (let i = 0; i + 2 < bytes.length; i += 4) {
            sum += Math.max(bytes[i] ?? 0, bytes[i + 1] ?? 0, bytes[i + 2] ?? 0);
            n += 1;
          }
          frames.push({ t: Date.now(), light: n > 0 ? sum / n : -1 });
        });
        g.openingFramesStop = () => {
          if (!w.isDestroyed()) w.webContents.endFrameSubscription();
        };
      });
    });
  });
}

/**
 * When the opening starts going into the window (ms since 1970): its whole's fade (OPENING_TIMES.fadeOut), from when
 * its two seconds began, on the page's clock.
 */
async function settleAt(win: Page): Promise<number> {
  const at = await win.waitForFunction(
    (fadeStart) => {
      const root = document.querySelector('[data-testid="opening"]');
      const fade = root?.getAnimations().find((a) => (a.effect?.getTiming().delay ?? 0) === fadeStart);
      const start = fade?.startTime;
      return typeof start === 'number' ? performance.timeOrigin + start + fadeStart : null;
    },
    OPENING_TIMES.fadeOut.start,
    { timeout: 30_000, polling: 50 },
  );
  return Number(await at.jsonValue());
}

/** A start of the same version after a quit on purpose, in this appearance (and still if asked), the opening asked. */
async function startInLook(look: 'white' | 'black', still = false): Promise<{ app: ElectronApplication }> {
  const first = await launchApp();
  const win = await operatorPage(first.app);
  await operatorReady(win);
  const chosen = await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), look);
  expect(chosen.ok).toBe(true);
  if (still) {
    const off = await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off'));
    expect(off.ok).toBe(true);
  }
  await first.app.close();
  const again = await relaunchApp(first.userData, ASK);
  await watchOperatorWindow(again.app);
  return again;
}

async function expectNoBlack(app: ElectronApplication, base: 'light' | 'dark'): Promise<void> {
  const win = await operatorPage(app);
  await expect(win.getByTestId('opening-start')).toBeVisible({ timeout: 15_000 });
  const settle = await settleAt(win);
  await expect(win.getByTestId('opening-start')).toHaveCount(0, { timeout: 20_000 });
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
    await expect(win.getByTestId('opening')).toHaveAttribute('data-opening-motion', 'still');
    await expectNoBlack(app, 'dark');
  } finally {
    await app.close();
  }
});
