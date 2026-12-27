import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { approvedToken, newStandIn, PLACEHOLDER_PERSON } from '../helpers/access';
import { launchApp, lockPage } from '../helpers/helpers';

/*
 * The Earth behind the access page's card (alpha.31, access/AccessWorld.tsx), in the real lock window: it lives out of
 * the app's own files under the page's own policy, rests while nobody can see it, never takes the keys from a field,
 * stands still with less movement and with Motion off, is not begun while the list is only asked at a start, and at the
 * yes its light fills the window and stays (a slow computer's only stands still).
 * A computer without a graphics chip, or with one too slow, keeps the still: GitHub's may; ours must show it living.
 */
const CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled', DRASHTI_TEST_MOTION_AT_START: 'lively' };
const MUST_LIVE = process.env['GITHUB_ACTIONS'] === undefined;

type Counted = typeof globalThis & {
  earth?: { drawn: number; light: number; full: number; wide: number[]; refused: string[] };
};
/**
 * From the page's next start: how often the graphics chip is asked to draw, how light the sky's upper left is in the last
 * drawing (0 to 1; the light of the yes stands at 0.61 there, any hour is below 0.25) and in how many it stood at that
 * height, each width its canvas has had as it was drawn on, and what the page's policy refuses.
 */
async function countFromStart(lock: Page): Promise<void> {
  await lock.addInitScript(() => {
    const earth = { drawn: 0, light: 0, full: 0, wide: [] as number[], refused: [] as string[] };
    (globalThis as Counted).earth = earth;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called on the context it was asked of, with apply()
    const draw = WebGL2RenderingContext.prototype.drawArrays;
    WebGL2RenderingContext.prototype.drawArrays = function (...args) {
      earth.drawn += 1;
      draw.apply(this, args);
      if (this.getParameter(this.FRAMEBUFFER_BINDING) !== null) return;
      if (earth.wide.at(-1) !== this.canvas.width) earth.wide.push(this.canvas.width);
      const dot = new Uint8Array(4);
      const { drawingBufferWidth: w, drawingBufferHeight: h } = this;
      this.readPixels(Math.round(w * 0.2), Math.round(h * 0.8), 1, 1, this.RGBA, this.UNSIGNED_BYTE, dot);
      earth.light = ((dot[0] ?? 0) + (dot[1] ?? 0) + (dot[2] ?? 0)) / 765;
      if (earth.light > 0.6) earth.full += 1;
    };
    document.addEventListener('securitypolicyviolation', (e) => {
      earth.refused.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  await lock.reload();
}
const light = (lock: Page) => lock.evaluate(() => (globalThis as Counted).earth?.light ?? -1);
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
      // Full size from its first drawing: only smaller later, where a computer cannot keep up. Each change makes it wait.
      const wide = await lock.evaluate(() => (globalThis as Counted).earth?.wide ?? []);
      expect(wide.length).toBeGreaterThan(0);
      expect(wide).toEqual([...wide].sort((a, b) => b - a));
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

test('while a start only waits for its list the still stands, and nothing of the Earth is made ready; it lives once a person is waited for', async () => {
  // A computer let in before, its list's answer held back: the lock window comes after a second.
  const list = await newStandIn();
  let answer: () => void = () => undefined;
  list.wait = new Promise((done) => {
    answer = done;
  });
  const { app } = await launchApp({ ...CHIP, DRASHTI_TEST_ACCESS_TIMEOUT_MS: '60000' }, undefined, {
    standIn: list,
  });
  try {
    const lock = await lockPage(app);
    let asked = 0;
    lock.on('request', (r) => {
      if (/world-play[^/]*\.js/u.test(r.url())) asked += 1;
    });
    await countFromStart(lock);
    await stillStands(lock);
    expect(await drawnInTwenty(lock)).toBe(0);
    expect(await drawn(lock)).toBe(0);
    expect(asked).toBe(0);
    await expect(world(lock).locator('canvas')).toHaveCount(0);
    await expect(lock.getByRole('heading', { level: 1 })).toHaveText('One moment');
    // No answer after all: Try Again waits for a person.
    list.mode = 'error';
    answer();
    await expect(lock.getByTestId('access-retry')).toBeVisible();
    await expect.poll(() => asked).toBeGreaterThan(0);
    const lives = await livesHere(lock);
    await expect(world(lock).locator('canvas')).toHaveCount(lives ? 1 : 0);
  } finally {
    answer();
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

test('at the yes its light fills the window, and stays, alive, until the window goes', async () => {
  const { app, access: list } = await launchApp({ ...CHIP, ...HELD }, undefined, { as: 'locked' });
  try {
    const lock = await lockPage(app);
    await countFromStart(lock);
    const lives = await livesHere(lock);
    if (lives) await expect.poll(() => light(lock)).toBeLessThan(0.25);
    await letIn(lock, approvedToken(list, PLACEHOLDER_PERSON));
    await expect(world(lock)).toHaveAttribute('data-mood', 'right');
    if (!lives) return;
    // More pictures at its height than its last steps there make: it does not stop dead. The window goes 4 s after the yes.
    await expect
      .poll(() => lock.evaluate(() => (globalThis as Counted).earth?.full ?? 0), { timeout: 2_800 })
      .toBeGreaterThan(12);
    expect(await light(lock)).toBeGreaterThan(0.6);
    await expect(lock.locator('[data-lock-card]')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('on a slow computer the Earth only stands still at the yes: no light, and the chip is left to Drashti’s window', async () => {
  const { app, access: list } = await launchApp(
    { ...CHIP, ...HELD, DRASHTI_TEST_PERFORMANCE: 'light' },
    undefined,
    { as: 'locked' },
  );
  try {
    const lock = await lockPage(app);
    await countFromStart(lock);
    if (!(await livesHere(lock))) return;
    await expect.poll(() => drawnInTwenty(lock)).toBeGreaterThan(0);
    await letIn(lock, approvedToken(list, PLACEHOLDER_PERSON));
    await expect(world(lock)).toHaveAttribute('data-mood', 'right');
    expect(await drawnInTwenty(lock)).toBe(0);
    expect(await light(lock)).toBeLessThan(0.25);
    await expect(world(lock).locator('canvas')).toHaveCount(1);
    await expect(lock.locator('[data-lock-card]')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('with Motion off the still stands to the end, under the card', async () => {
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
    await expect(lock.locator('[data-lock-card]')).toBeVisible();
    await expect(world(lock).locator('canvas')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('the mandir’s doors stand there where they are chosen: ajar as the list is asked, open with light at the yes', async () => {
  const chosen = () => {
    const userData = mkdtempSync(join(tmpdir(), 'drashti-e2e-'));
    writeFileSync(join(userData, 'drashti-sign-in.json'), JSON.stringify({ ground: 'doors' }));
    return userData;
  };
  const doors = (lock: Page) =>
    lock.evaluate(() => {
      const leaf = document.querySelector('[data-doors="left"] img');
      const shines = document.querySelector('[data-doors="light"]');
      if (!leaf || !shines) return null;
      const turned = getComputedStyle(leaf).rotate;
      return {
        turned: turned === 'none' ? 0 : parseFloat(turned.slice(2)),
        light: getComputedStyle(shines).opacity,
      };
    });
  const stand = (lock: Page) =>
    expect
      .poll(() =>
        world(lock)
          .locator('img')
          .evaluateAll((all) =>
            all.map((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth),
          ),
      )
      .toEqual([2592, 338, 338, 454, 48]);
  const { app, access: list } = await launchApp({ ...CHIP, ...HELD }, chosen(), { as: 'locked' });
  try {
    const lock = await lockPage(app);
    await countFromStart(lock);
    await expect(world(lock)).toHaveAttribute('data-ground', 'doors');
    await stand(lock);
    expect(await doors(lock)).toEqual({ turned: 0, light: '0' });
    // The doors have the middle of the room beside the card, and never lie under it.
    const [gate, card] = [lock.locator('[data-doors="within"]'), lock.locator('[data-lock-card]')];
    for (const [width, height] of [
      [960, 640],
      [1280, 800],
      [1920, 1080],
    ] as const) {
      await lock.setViewportSize({ width, height });
      const [at, from] = [await gate.boundingBox(), await card.boundingBox()];
      expect(at && from && at.x >= 0 && at.x + at.width <= from.x, `${String(width)} wide`).toBe(true);
    }
    const mood = (to: string) => world(lock).evaluate((at, is) => at.setAttribute('data-mood', is), to);
    await mood('asking');
    await expect.poll(() => doors(lock)).toEqual({ turned: 9, light: '0' });
    await mood('waiting');
    await expect.poll(() => doors(lock)).toEqual({ turned: 0, light: '0' });
    await letIn(lock, approvedToken(list, PLACEHOLDER_PERSON));
    await expect(world(lock)).toHaveAttribute('data-mood', 'right');
    await expect.poll(() => doors(lock), { timeout: 2_800 }).toEqual({ turned: 84, light: '1' });
    await expect(card).toBeVisible();
    expect(await lock.evaluate(() => (globalThis as Counted).earth)).toMatchObject({ drawn: 0, refused: [] });
  } finally {
    await app.close();
  }

  // With less movement they stay closed to the end.
  const still = await launchApp({ ...CHIP, ...HELD }, chosen(), { as: 'locked' });
  try {
    const lock = await lockPage(still.app);
    await lock.emulateMedia({ reducedMotion: 'reduce' });
    await stand(lock);
    await letIn(lock, approvedToken(still.access, PLACEHOLDER_PERSON));
    await expect(world(lock)).toHaveAttribute('data-mood', 'right');
    expect(await doors(lock)).toEqual({ turned: 0, light: '0' });
    expect(
      await lock.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length),
    ).toBe(0);
  } finally {
    await still.app.close();
  }
});
