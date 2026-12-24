import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { approvedToken, PLACEHOLDER_PERSON } from './access';
import { launchApp, lockPage } from './helpers';

/*
 * The Earth behind the access page's card (alpha.31, access/AccessWorld.tsx), in the real lock window: it lives out of
 * the app's own files under the page's own policy, rests while nobody can see it, never takes the keys from a field,
 * stands still with less movement and with Motion off, and at the yes its light falls to the colour Drashti opens in.
 * A computer without a graphics chip, or with one too slow, keeps the still: GitHub's may; ours must show it living.
 */
const CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled', DRASHTI_TEST_MOTION_AT_START: 'lively' };
const MUST_LIVE = process.env['GITHUB_ACTIONS'] === undefined;

type Counted = typeof globalThis & { earth?: { drawn: number; refused: string[] } };
/** From the page's next start: how often the graphics chip is asked to draw, and what the page's policy refuses. */
async function countFromStart(lock: Page): Promise<void> {
  await lock.addInitScript(() => {
    const earth = { drawn: 0, refused: [] as string[] };
    (globalThis as Counted).earth = earth;
    const draw = WebGL2RenderingContext.prototype.drawArrays;
    WebGL2RenderingContext.prototype.drawArrays = function (...args) {
      earth.drawn += 1;
      draw.apply(this, args);
    };
    document.addEventListener('securitypolicyviolation', (e) => {
      earth.refused.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  await lock.reload();
}
const drawn = (lock: Page) => lock.evaluate(() => (globalThis as Counted).earth?.drawn ?? -1);
/** How often it draws while the window draws itself twenty times. */
const drawnInTwenty = (lock: Page) =>
  lock.evaluate(async () => {
    const before = (globalThis as Counted).earth?.drawn ?? 0;
    for (let i = 0; i < 20; i++)
      await new Promise((next) => {
        requestAnimationFrame(next);
      });
    return ((globalThis as Counted).earth?.drawn ?? 0) - before;
  });
const world = (lock: Page) => lock.getByTestId('access-world');
const stillStands = (lock: Page) =>
  expect
    .poll(() =>
      world(lock)
        .locator('img')
        .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth),
    )
    .toBe(1200);

/** Whether it lives here; where it must, a computer on which it does not fails the test. */
async function livesHere(lock: Page): Promise<boolean> {
  await stillStands(lock);
  const living = expect(world(lock)).toHaveAttribute('data-lives', '', { timeout: 15_000 });
  const lives = MUST_LIVE ? await living.then(() => true) : await living.then(() => true).catch(() => false);
  test.info().annotations.push({ type: 'earth', description: lives ? 'lives' : 'the still' });
  return lives;
}

test('the Earth lives behind the card out of the app’s own files, rests while hidden, and leaves the keys alone', async () => {
  const { app } = await launchApp(CHIP, undefined, { as: 'locked' });
  try {
    const lock = await lockPage(app);
    await countFromStart(lock);
    // Typed from the first moment on: neither the pictures' coming nor the drawing's making takes a letter.
    await lock.getByTestId('access-gmail').click();
    await lock.keyboard.type(PLACEHOLDER_PERSON);
    const lives = await livesHere(lock);
    await expect(lock.getByTestId('access-gmail')).toBeFocused();
    await expect(lock.getByTestId('access-gmail')).toHaveValue(PLACEHOLDER_PERSON);
    expect(await lock.evaluate(() => (globalThis as Counted).earth?.refused)).toEqual([]);
    await expect(world(lock).locator('canvas')).toHaveCount(lives ? 1 : 0);
    if (lives) {
      await expect.poll(() => drawnInTwenty(lock)).toBeGreaterThan(0);
      const hide = (hidden: boolean) =>
        lock.evaluate((is) => {
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => is });
          document.dispatchEvent(new Event('visibilitychange'));
        }, hidden);
      await hide(true);
      expect(await drawnInTwenty(lock)).toBe(0);
      await hide(false);
      await expect.poll(() => drawnInTwenty(lock)).toBeGreaterThan(0);
    }
    // Less movement asked for: the still, and nothing is even made ready.
    await lock.emulateMedia({ reducedMotion: 'reduce' });
    await lock.reload();
    await stillStands(lock);
    expect(await drawnInTwenty(lock)).toBe(0);
    expect(await drawn(lock)).toBe(0);
    await expect(world(lock).locator('canvas')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

/** Drashti lets this computer in, its own window held back: the lock window stands on for some seconds. */
async function letIn(lock: Page, token: string): Promise<void> {
  await lock.getByTestId('access-have-token').click();
  await lock.getByTestId('access-gmail').fill(PLACEHOLDER_PERSON);
  await lock.getByTestId('access-token').fill(token);
  await lock.getByTestId('access-redeem').click();
}
const HELD = { DRASHTI_TEST_SHOW_OPERATOR: 'test' };

test('at the yes its light rises, then falls to the very colour Drashti opens in, and stays there', async () => {
  // A light look: the page itself is dark, so its own ground could not pass for it.
  const { app, access: list } = await launchApp(
    { ...CHIP, ...HELD, DRASHTI_TEST_APPEARANCE: 's82' },
    undefined,
    { as: 'locked' },
  );
  try {
    const lock = await lockPage(app);
    const lives = await livesHere(lock);
    await letIn(lock, approvedToken(list, PLACEHOLDER_PERSON));
    await expect(world(lock)).toHaveAttribute('data-mood', 'right');
    if (!lives) return;
    await expect(world(lock)).toHaveAttribute('data-arrived', '');
    const sky = () =>
      world(lock).evaluate((node) => {
        const probe = document.createElement('i');
        probe.style.color = getComputedStyle(document.documentElement).getPropertyValue('--world-opens-in');
        document.body.append(probe);
        const opensIn = getComputedStyle(probe).color;
        probe.remove();
        const { backgroundColor, opacity } = getComputedStyle(node, '::after');
        return { opacity, itsOwn: backgroundColor === opensIn, dark: backgroundColor === 'rgb(5, 7, 13)' };
      });
    // Within 2 s: the lock window goes 4 s after the yes, and a wrong colour must be named before that.
    await expect.poll(sky, { timeout: 2_000 }).toEqual({ opacity: '1', itsOwn: true, dark: false });
  } finally {
    await app.close();
  }
});

test('with Motion off the still stands to the end, under the card’s words', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'drashti-e2e-'));
  writeFileSync(
    join(userData, 'drashti-appearance.json'),
    JSON.stringify({ version: 1, choice: 'follow', motion: 'off' }),
  );
  const { app, access: list } = await launchApp(
    { ...CHIP, ...HELD, DRASHTI_TEST_MOTION_AT_START: 'calm' },
    userData,
    { as: 'locked' },
  );
  try {
    const lock = await lockPage(app);
    await expect(lock.locator('html')).toHaveAttribute('data-interface-motion', 'off');
    await stillStands(lock);
    await letIn(lock, approvedToken(list, PLACEHOLDER_PERSON));
    await expect(world(lock)).toHaveAttribute('data-mood', 'right');
    await expect(lock.getByRole('heading', { level: 1 })).toHaveText('This computer is let in');
    await expect(world(lock)).not.toHaveAttribute('data-arrived', '');
    await expect(world(lock).locator('canvas')).toHaveCount(0);
  } finally {
    await app.close();
  }
});
