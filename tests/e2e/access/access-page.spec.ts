import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { approvedToken, PLACEHOLDER_PERSON, pressLink } from '../helpers/access';
import { launchApp, lockPage, operatorPage } from '../helpers/helpers';
import { CI_WINDOW } from '../helpers/seeing/window-size';

/*
 * The access page's one card (alpha.31, access/LockCard.tsx): it holds one thing at a time, whole, at the lock window's
 * own size and at CI's; for the mouse its frame glides to the new height and the new part rises in, once, paint alone;
 * for the keys and with reduced motion it is there at once. What it asks and who is let in is access-lock.spec.ts's.
 */
const OWN_SIZE = { width: 960, height: 640 };

/** Every part of the card that is moved from now on, by name, with how long it takes. */
type Watched = typeof globalThis & { lockMoves?: { part: string; ms: number }[] };
const watchMoves = (lock: Page) =>
  lock.evaluate(() => {
    const moves: { part: string; ms: number }[] = [];
    (globalThis as Watched).lockMoves = moves;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called on the part it was asked of, with call()
    const play = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const part = [...this.attributes].find((a) => a.name.startsWith('data-lock-'))?.name;
      if (part)
        moves.push({ part, ms: typeof options === 'object' ? Number(options.duration) : Number(options) });
      return play.call(this, frames, options);
    };
  });
const movesNow = (lock: Page) =>
  lock.evaluate(() =>
    (globalThis as Watched).lockMoves?.splice(0).sort((a, b) => a.part.localeCompare(b.part)),
  );
const step = (lock: Page) => lock.getByTestId('access-lock');

/** The whole card is in the window, with room round it, and nothing scrolls. */
async function standsWhole(lock: Page, what: string): Promise<void> {
  const own = lock.viewportSize();
  for (const size of [OWN_SIZE, CI_WINDOW]) {
    await lock.setViewportSize(size);
    const stands = await lock.locator('[data-lock-card]').evaluate((card) => {
      const at = card.getBoundingClientRect();
      const room = card.parentElement;
      return {
        scrolls: (room?.scrollHeight ?? 0) - (room?.clientHeight ?? 0),
        least: Math.min(at.top, at.left, innerHeight - at.bottom, innerWidth - at.right),
      };
    });
    expect(stands.scrolls, `${what} at ${String(size.width)}: nothing scrolls`).toBe(0);
    expect(stands.least, `${what} at ${String(size.width)}: room round it`).toBeGreaterThanOrEqual(16);
  }
  if (own) await lock.setViewportSize(own);
}

test('the access page is in Pearl Night whatever is chosen; Drashti opens in the colour chosen', async () => {
  const { app, access: list } = await launchApp({ DRASHTI_TEST_APPEARANCE: 's82' }, undefined, {
    as: 'locked',
  });
  try {
    const lock = await lockPage(app);
    await expect(lock.locator('html')).toHaveAttribute('data-appearance', 's83');
    await expect(lock.locator('html')).toHaveAttribute('data-base', 'dark');
    await lock.getByTestId('access-have-token').click();
    await lock.getByTestId('access-gmail').fill(PLACEHOLDER_PERSON);
    await lock.getByTestId('access-token').fill(approvedToken(list, PLACEHOLDER_PERSON));
    await lock.getByTestId('access-redeem').click();
    await expect((await operatorPage(app)).locator('html')).toHaveAttribute('data-appearance', 's82');
  } finally {
    await app.close();
  }
});

test('the graphics chip’s word reaches the access page though it comes after the page: only then does its card move', async () => {
  const { app } = await launchApp(
    {
      DRASHTI_TEST_MOTION_AT_START: 'lively',
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
      DRASHTI_TEST_GPU_SAID: 'late',
    },
    undefined,
    { as: 'locked' },
  );
  try {
    const lock = await lockPage(app);
    const page = lock.locator('html');
    await expect(page).toHaveAttribute('data-opened', '');
    await expect(page).toHaveAttribute('data-chip', 'unknown');
    await expect(page).toHaveAttribute('data-console-motion30', 'off');
    await app.evaluate(() => {
      (globalThis as { drashtiTestGpuSaid?: () => void }).drashtiTestGpuSaid?.();
    });
    await expect(page).toHaveAttribute('data-chip', 'yes');
    await expect(page).toHaveAttribute('data-console-motion30', 'on');
    await expect(page).toHaveAttribute('data-appearance', 's83');
    // Loaded anew, it knows at once, and is in its own colour still.
    await lock.reload();
    await expect(page).toHaveAttribute('data-chip', 'yes');
    await expect(page).toHaveAttribute('data-appearance', 's83');
  } finally {
    await app.close();
  }
});

test('a sky whose file cannot be read takes nothing with it: the card stands, and is used', async () => {
  const { app } = await launchApp({}, undefined, { as: 'locked' });
  try {
    const lock = await lockPage(app);
    let refused = 0;
    await lock.route(/AccessWorld[^/]*\.js/u, async (route) => {
      refused += 1;
      await route.abort();
    });
    await lock.reload();
    await expect.poll(() => refused).toBeGreaterThan(0);
    await expect(step(lock)).toHaveAttribute('data-step', 'gmail');
    await lock.getByTestId('access-have-token').click();
    await expect(step(lock)).toHaveAttribute('data-step', 'token');
    await expect(lock.getByTestId('access-world')).toHaveCount(0);
    await expect(lock.locator('[data-window-error]')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

/** Every letter of the token stands whole in its box, and the page never runs off sideways. */
const boxesHold = (lock: Page) =>
  lock.locator('[data-code-row]').evaluate((row) => {
    const outside = (a: DOMRect, b: DOMRect) =>
      a.left < b.left - 0.5 || a.right > b.right + 0.5 || a.top < b.top - 0.5 || a.bottom > b.bottom + 0.5;
    const boxes = [...row.querySelectorAll('[data-code-box]')];
    const room = row.closest('[data-lock-room]');
    return {
      filled: boxes.map((box) =>
        [...box.querySelectorAll<HTMLElement>('[data-code-cell]')].map((c) => c.dataset['letter']).join(''),
      ),
      cut: boxes.filter(
        (box) =>
          outside(box.getBoundingClientRect(), row.getBoundingClientRect()) ||
          [...box.querySelectorAll('[data-code-cell]')].some(
            (c) =>
              c.scrollWidth > c.clientWidth + 1 ||
              outside(c.getBoundingClientRect(), box.getBoundingClientRect()),
          ),
      ).length,
      sideways: (room?.scrollWidth ?? 0) - (room?.clientWidth ?? 0),
    };
  });

test('a whole token pasted fills all seven boxes, and none is cut off in the least window with everything twice as large', async () => {
  const { app } = await launchApp({}, undefined, { as: 'locked' });
  try {
    const lock = await lockPage(app);
    await lock.getByTestId('access-have-token').click();
    await lock.getByTestId('access-token').focus();
    // The widest letters there are, as an email gives them: in fours, with a space caught at each end.
    await lock.keyboard.insertText(` ${Array(7).fill('wmwm').join('-')} `);
    const held = { filled: Array(7).fill('WMWM'), cut: 0, sideways: 0 };
    for (const [size, times] of [
      [OWN_SIZE, 1],
      [{ width: 480, height: 420 }, 1],
      [{ width: 480, height: 420 }, 2],
    ] as const) {
      await app.evaluate(
        ({ BrowserWindow }, to) => {
          const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('lock.html'));
          win?.setContentSize(to.width, to.height);
          win?.webContents.setZoomFactor(to.times);
        },
        { ...size, times },
      );
      await expect.poll(() => lock.evaluate(() => innerWidth)).toBe(size.width / times);
      await expect
        .poll(() => boxesHold(lock), `${String(size.width)} wide, × ${String(times)}`)
        .toEqual(held);
    }
  } finally {
    await app.close();
  }
});

for (const [motion, moves] of [
  ['lively', true],
  ['off', false],
] as const)
  test(`one path, motion ${motion}: the Gmail, waiting, the token's boxes, each whole in the window; ${moves ? 'by mouse the card glides once, by keys never' : 'nothing moves'}`, async () => {
    // Moving Off is in this computer's own settings, as a volunteer's is; a new install is in Lively.
    const userData = mkdtempSync(join(tmpdir(), 'drashti-e2e-'));
    if (!moves)
      writeFileSync(
        join(userData, 'drashti-appearance.json'),
        JSON.stringify({ version: 1, choice: 'follow', motion }),
      );
    const { app, access: list } = await launchApp(
      { DRASHTI_TEST_MOTION_AT_START: 'lively', DRASHTI_TEST_GPU_COMPOSITING: 'enabled' },
      userData,
      { as: 'locked' },
    );
    try {
      const lock = await lockPage(app);
      await expect(step(lock)).toHaveAttribute('data-step', 'gmail');
      // A window moves once it has opened and the graphics chip has answered (ui/movement/motion.ts): a test's press can be sooner.
      const page = lock.locator('html');
      await expect(page).toHaveAttribute('data-opened', '');
      await expect(page).toHaveAttribute('data-chip', 'yes');
      await expect(page).toHaveAttribute('data-interface-motion', motion);
      await expect(page).toHaveAttribute('data-console-motion30', moves ? 'on' : 'off');
      await expect(lock.getByTestId('access-gmail')).toBeFocused();
      await standsWhole(lock, 'the Gmail');
      await watchMoves(lock);

      // By mouse to the token's boxes: the frame glides, the new part rises, and its field has the keys at once.
      await lock.getByTestId('access-have-token').click();
      await expect(step(lock)).toHaveAttribute('data-step', 'token');
      await expect(lock.getByTestId('access-gmail')).toBeFocused();
      const parts = ['data-lock-foot', 'data-lock-frame', 'data-lock-inside', 'data-lock-top'];
      expect(await movesNow(lock)).toEqual(moves ? parts.map((part) => ({ part, ms: 320 })) : []);
      await standsWhole(lock, 'the token');

      // By keys back, and on: nothing moves.
      await lock.getByTestId('access-back').focus();
      await lock.keyboard.press('Enter');
      await expect(step(lock)).toHaveAttribute('data-step', 'gmail');
      await lock.getByTestId('access-gmail').fill(PLACEHOLDER_PERSON);
      await lock.keyboard.press('Enter');
      await expect(step(lock)).toHaveAttribute('data-step', 'waiting');
      await expect(lock.getByRole('heading', { level: 1 })).toBeFocused();
      await standsWhole(lock, 'waiting');
      // Its Gmail is kept for the token.
      expect(await pressLink(list.list.linksFor(PLACEHOLDER_PERSON)?.approve ?? '')).toMatchObject({
        kind: 'done',
      });
      await lock.getByTestId('access-check-request').focus();
      await lock.keyboard.press('Enter');
      await expect(step(lock)).toHaveAttribute('data-step', 'token');
      await expect(lock.getByTestId('access-token')).toBeFocused();
      await expect(lock.getByTestId('access-gmail')).toHaveValue(PLACEHOLDER_PERSON);
      expect(await movesNow(lock)).toEqual([]);
      await standsWhole(lock, 'the token, approved');
    } finally {
      await app.close();
    }
  });
