import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { approvedToken, newStandIn, PLACEHOLDER_PERSON } from '../helpers/access';
import { chooseMenuItem, launchApp, lockPage, operatorPage, operatorReady } from '../helpers/helpers';

/*
 * The Earth behind the access page's card (access/AccessWorld.tsx), in the real lock window: a film of one day over India,
 * out of the app's own files under the page's own policy. It rests while nobody can see it, never takes the keys from a
 * field, is not begun while the list is only asked at a start, goes quicker while a person's own try is asked, and rests at
 * the yes, whose light fills the window and stays. With less movement, with Motion off and on the slowest computers the
 * still picture stands there alone.
 */
const CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled', DRASHTI_TEST_MOTION_AT_START: 'lively' };

type Counted = typeof globalThis & { earth?: { drawn: number; refused: string[] } };
/** From the page's next start: how often a script draws with the graphics chip, and what the page's policy refuses. */
async function countFromStart(lock: Page): Promise<void> {
  await lock.addInitScript(() => {
    const earth = { drawn: 0, refused: [] as string[] };
    (globalThis as Counted).earth = earth;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called on the context it was asked of, with apply()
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
const world = (lock: Page) => lock.getByTestId('access-world');
const film = (lock: Page) => world(lock).locator('video');
const stillStands = (lock: Page) =>
  expect
    .poll(() =>
      world(lock)
        .locator('img')
        .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth),
    )
    .toBe(1200);
const filmNow = (lock: Page) =>
  film(lock).evaluate((at: HTMLVideoElement) => ({
    s: at.currentTime,
    rests: at.paused,
    pace: at.playbackRate,
  }));
const light = (lock: Page) =>
  world(lock)
    .locator('[data-world="light"]')
    .evaluate((at) => getComputedStyle(at).opacity);

/** The still first, then the film over it, from the dawn on, and it goes on. */
async function filmPlays(lock: Page): Promise<void> {
  await stillStands(lock);
  await expect(world(lock)).toHaveAttribute('data-lives', '', { timeout: 15_000 });
  const { s } = await filmNow(lock);
  expect(s).toBeGreaterThanOrEqual(8);
  await expect.poll(async () => (await filmNow(lock)).s).toBeGreaterThan(s + 0.3);
}

test('the film of the Earth plays behind the card out of the app’s own files, rests while hidden, and leaves the keys alone', async () => {
  const { app } = await launchApp(CHIP, undefined, { as: 'locked' });
  try {
    const lock = await lockPage(app);
    await countFromStart(lock);
    // Typed from the first moment on: the film's coming takes no letter.
    await lock.getByTestId('access-gmail').click();
    await lock.keyboard.type(PLACEHOLDER_PERSON);
    await filmPlays(lock);
    await expect(lock.getByTestId('access-gmail')).toBeFocused();
    await expect(lock.getByTestId('access-gmail')).toHaveValue(PLACEHOLDER_PERSON);
    expect(await lock.evaluate(() => (globalThis as Counted).earth)).toEqual({ drawn: 0, refused: [] });
    const hide = (hidden: boolean) =>
      lock.evaluate((is) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => is });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
    await hide(true);
    expect((await filmNow(lock)).rests).toBe(true);
    await hide(false);
    await expect.poll(async () => (await filmNow(lock)).rests).toBe(false);
    // Less movement asked for: the still, and no film is even asked for.
    await lock.emulateMedia({ reducedMotion: 'reduce' });
    await lock.reload();
    await stillStands(lock);
    await expect(film(lock)).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('while a start only waits for its list the still stands alone; the film comes once a person is waited for, quicker while their try is asked', async () => {
  // A computer let in before, its list's answer held back: the lock window comes after a second.
  const list = await newStandIn();
  let answer: () => void = () => undefined;
  const hold = () => {
    list.wait = new Promise((done) => {
      answer = done;
    });
  };
  hold();
  const { app } = await launchApp({ ...CHIP, DRASHTI_TEST_ACCESS_TIMEOUT_MS: '60000' }, undefined, {
    standIn: list,
  });
  try {
    const lock = await lockPage(app);
    await stillStands(lock);
    await expect(lock.getByRole('heading', { level: 1 })).toHaveText('One moment');
    await expect(film(lock)).toHaveCount(0);
    // No answer after all: Try Again waits for a person.
    list.mode = 'error';
    answer();
    await expect(lock.getByTestId('access-retry')).toBeVisible();
    await filmPlays(lock);
    expect((await filmNow(lock)).pace).toBe(1);
    // It takes its time over the next one, and that has no signature: still not let in.
    list.mode = 'unsigned';
    hold();
    await lock.getByTestId('access-retry').click();
    await expect(world(lock)).toHaveAttribute('data-mood', 'asking');
    await expect.poll(async () => filmNow(lock)).toMatchObject({ rests: false, pace: 1.8 });
    answer();
    await expect.poll(async () => (await filmNow(lock)).pace).toBe(1);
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

for (const [name, slowest] of [
  ['the film rests at the yes', false],
  ['on the slowest computers there is no film, only the still', true],
] as const)
  test(`${name}; the light fills the window, and stays until it goes`, async () => {
    const { app, access: list } = await launchApp(
      { ...CHIP, ...HELD, ...(slowest ? { DRASHTI_TEST_PERFORMANCE: 'minimal' } : {}) },
      undefined,
      { as: 'locked' },
    );
    try {
      const lock = await lockPage(app);
      if (slowest) await stillStands(lock);
      else await filmPlays(lock);
      await expect(film(lock)).toHaveCount(slowest ? 0 : 1);
      expect(await light(lock)).toBe('0');
      await letIn(lock, approvedToken(list, PLACEHOLDER_PERSON));
      await expect(world(lock)).toHaveAttribute('data-mood', 'right');
      // The window goes 4 s after the yes.
      await expect.poll(() => light(lock), { timeout: 2_800 }).toBe('1');
      if (!slowest) expect((await filmNow(lock)).rests).toBe(true);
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
    await expect(film(lock)).toHaveCount(0);
    expect(await light(lock)).toBe('0');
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
    expect(await lock.evaluate(() => (globalThis as Counted).earth)).toEqual({ drawn: 0, refused: [] });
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

test('File › Sign-In Page chooses between the two, on every computer, and the sign-in page has it at the next start', async () => {
  const { app, userData } = await launchApp();
  const chosen = () =>
    app.evaluate(({ Menu }) =>
      ['earth', 'doors'].filter(
        (ground) => Menu.getApplicationMenu()?.getMenuItemById(`sign-in-page-${ground}`)?.checked,
      ),
    );
  try {
    await operatorReady(await operatorPage(app));
    expect(await chosen()).toEqual(['earth']);
    // The one ticked, pressed again, stays ticked.
    for (const ground of ['doors', 'doors', 'earth', 'doors']) {
      await chooseMenuItem(app, `sign-in-page-${ground}`);
      await expect.poll(chosen).toEqual([ground]);
    }
  } finally {
    await app.close();
  }
  // That computer again, not let in any more.
  const out = mkdtempSync(join(tmpdir(), 'drashti-e2e-'));
  copyFileSync(join(userData, 'drashti-sign-in.json'), join(out, 'drashti-sign-in.json'));
  const { app: again } = await launchApp({ ...CHIP, ...HELD }, out, { as: 'locked' });
  try {
    await expect(world(await lockPage(again))).toHaveAttribute('data-ground', 'doors');
  } finally {
    await again.close();
  }
});
