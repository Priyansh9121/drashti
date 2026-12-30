import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { neverMoves } from '../helpers/seeing/every-frame';
import {
  holdStill,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The Sound desk's two levels (alpha.31, the owner: "needs to be easier to voice up and down"): each a row of its own,
 * its rail the length of the column, with − and + at its ends (sound/LevelHands.tsx). Quiet: no sound is played.
 */

const levels = async (win: Page) =>
  win.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.sound?.levels ?? null,
  );
const audio = async (win: Page) => Math.round(((await levels(win))?.audio.level ?? 0) * 100);

/** Audio's row: its rail's box, and where a level stands along it (the thumb's middle goes 11 px in at either end). */
async function audioRow(win: Page) {
  const row = win.getByTestId('sound-level-audio');
  const slider = row.getByTestId('sound-level-audio-slider');
  const box = await slider.boundingBox();
  if (!box) throw new Error('no rail');
  const y = box.y + box.height / 2;
  return { row, slider, box, y, at: (level: number) => box.x + 11 + ((box.width - 22) * level) / 100 };
}

/** What nobody may see move as a level is moved. */
const STILL = ['live-preview', 'show-back', 'show-next', 'show-oops', 'layer-bar', 'sound-levels'].map(
  (id) => `[data-testid="${id}"]`,
);

/** How far every list and column of the window is scrolled, in all. */
const scrolled = (win: Page) =>
  win.evaluate(() =>
    [...document.querySelectorAll('*')].reduce((sum, el) => sum + el.scrollTop + el.scrollLeft, 0),
  );

for (const [width, height] of [
  [1440, 830],
  [1280, 720],
  [1024, 645],
] as const)
  test(`a volunteer turns Audio down in one pull, up with +, by the wheel, off and on again at ${String(width)} × ${String(height)}`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await sizeOperatorWindow(app, win, { width, height });
      await operatorReady(win);
      const { row, slider, box, y, at } = await audioRow(win);
      const said = row.locator('output');
      const [less, more, mute] = ['sound-less-audio', 'sound-more-audio', 'sound-mute-audio'].map((id) =>
        row.getByTestId(id),
      ) as [typeof row, typeof row, typeof row];
      expect(box.width, 'the rail').toBeGreaterThanOrEqual(96);
      // Its whole height takes the hand, and so do 32 px of every key beside it.
      expect(box.height).toBeGreaterThanOrEqual(32);
      for (const [name, key] of [
        ['−', less],
        ['+', more],
        ['Mute', mute],
      ] as const) {
        const reach = await key.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
          // In the last pixel of the 32, which is a whole px on a plain screen: half a px in is what is beside it there.
          const last = 16 - 1 / devicePixelRatio;
          return [
            [x - 15.5, y],
            [x + last, y],
            [x, y - 15.5],
            [x, y + last],
          ].map(([x = 0, y = 0]) => document.elementFromPoint(x, y)?.closest('button') === el);
        });
        expect(reach, `${name}: 32 px to the hand`).toEqual([true, true, true, true]);
      }
      await expect(said).toHaveText('100%');

      await neverMoves(win, STILL, 'Audio is turned down in one pull', async () => {
        await win.mouse.move(at(100), y);
        await win.mouse.down();
        await win.mouse.move(at(50), y, { steps: 8 });
        await expect(slider).toHaveValue('50');
        await win.mouse.up();
      });
      await expect(said).toHaveText('50%');
      await expect.poll(() => audio(win)).toBe(50);

      for (const now of [55, 60, 65]) {
        await more.click();
        await expect(said).toHaveText(`${String(now)}%`);
      }
      await expect.poll(() => audio(win)).toBe(65);
      await less.click();
      await expect.poll(() => audio(win)).toBe(60);

      // The wheel, once the pointer rests on the row: two in a hundred a step, and nothing else scrolls.
      const before = await scrolled(win);
      await win.mouse.move(at(20), y);
      await letTimePass(win, 300, 'the pointer rests on the row');
      for (const [turn, now] of [
        [-100, 62],
        [-100, 64],
        [100, 62],
      ] as const) {
        await win.mouse.wheel(0, turn);
        await expect.poll(() => audio(win)).toBe(now);
      }
      expect(await scrolled(win), 'the wheel over a level scrolls nothing').toBe(before);

      await mute.click();
      await expect(said).toHaveText('Muted');
      expect((await levels(win))?.audio).toEqual({ level: 0.62, muted: true });
      await expect(slider).toHaveValue('62');
      await mute.click();
      await expect(said).toHaveText('62%');
      expect((await levels(win))?.audio).toEqual({ level: 0.62, muted: false });
      expect((await levels(win))?.video).toEqual({ level: 1, muted: false });
      await expectNoSeriousA11yIssues(win, 'the sound’s levels', '[data-testid="sound-levels"]');
    } finally {
      await app.close();
    }
  });

test('a press on the rail goes there and is pulled on, a held key stops as it is let go, and no slip makes it louder', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await operatorReady(win);
    const { row, slider, box, y, at } = await audioRow(win);
    const more = row.getByTestId('sound-more-audio');
    const less = row.getByTestId('sound-less-audio');

    // The computer's own pointer, wherever it lies, is told to a window just opened, once, with no button held: come
    // within the press below, it let go of the rail (30 Dec 2026). The hand from here on is this test's alone.
    await letTimePass(win, 1500, 'the computer’s own pointer has been told to the new window');
    // At the very top and foot of the row too, and on from there in the same press.
    await win.mouse.move(at(40), box.y + 1);
    await win.mouse.down();
    await expect(slider).toHaveValue('40');
    await win.mouse.move(at(60), y + 60, { steps: 4 });
    await expect(slider).toHaveValue('60');
    await win.mouse.move(box.x - 300, y, { steps: 4 });
    await expect(slider).toHaveValue('0');
    await win.mouse.move(at(30), box.y + box.height - 1, { steps: 4 });
    await win.mouse.up();
    await expect.poll(() => audio(win)).toBe(30);
    // Let go, the hand no longer moves it.
    await win.mouse.move(at(90), y, { steps: 4 });
    await holdStill(async () => (await audio(win)) === 30, 500, 'it was let go');

    // Its thumb taken at either side, not in its middle, twice as a double-click by accident: it stays.
    for (const aside of [-8, 0, 8]) {
      await win.mouse.move(at(30) + aside, y);
      for (const clickCount of [1, 2]) {
        await win.mouse.down({ clickCount });
        await win.mouse.up({ clickCount });
      }
      await holdStill(
        async () => (await audio(win)) === 30,
        500,
        'a double-click never makes the hall louder',
      );
      await expect(slider).toHaveValue('30');
    }

    // After the mouse a slide's number and Enter are never the hall's sound, and Page Down is Next's, not the level's.
    await win.keyboard.type('12');
    await win.keyboard.press('Enter');
    await win.keyboard.press('PageDown');
    await holdStill(async () => (await audio(win)) === 30, 500, 'the show’s keys are not the level’s');

    // Come to with Tab, every key is its own.
    await less.focus();
    await win.keyboard.press('Tab');
    await expect(slider).toBeFocused();
    for (const [key, then] of [
      ['ArrowRight', 32],
      ['ArrowUp', 34],
      ['ArrowDown', 32],
      ['PageUp', 42],
      ['PageDown', 32],
      ['Home', 0],
      ['ArrowLeft', 0],
      ['End', 100],
      ['PageDown', 90],
    ] as const) {
      await win.keyboard.press(key);
      await expect(slider, key).toHaveValue(String(then));
    }
    await expect.poll(() => audio(win)).toBe(90);
    await win.keyboard.press('Tab');
    await expect(more).toBeFocused();
    await win.keyboard.press('Enter');
    await expect.poll(() => audio(win)).toBe(95);

    // Held, − goes steadily on, past its one step; let go, it stops at once.
    await less.hover();
    await win.mouse.down();
    await expect(slider).toHaveValue('90');
    await expect.poll(() => audio(win), { intervals: [50] }).toBeLessThan(80);
    await win.mouse.up();
    const stopped = Number(await slider.inputValue());
    expect(stopped).toBeGreaterThan(20);
    await holdStill(async () => Number(await slider.inputValue()) === stopped, 500, 'let go, it stands');
    await expect.poll(() => audio(win)).toBe(stopped);

    // Muted, its rail is empty and its number gives way; moved, it says where it will come back to, and stays muted.
    await row.getByTestId('sound-mute-audio').click();
    const said = row.locator('output');
    await expect(said).toHaveText('Muted');
    await more.click();
    await expect(said).toHaveText(`${String(stopped + 5)}%`);
    await expect(said).toHaveText('Muted');
    expect((await levels(win))?.audio).toEqual({ level: (stopped + 5) / 100, muted: true });
  } finally {
    await app.close();
  }
});

test('a contrast theme has the system’s own rails, in the same places, each still turned by the hand', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await operatorReady(win);
    const places = () =>
      win.evaluate(() =>
        ['sound-levels', 'sound-desk', 'sound-status', 'live-preview', 'show-next']
          .concat(['less', 'more', 'mute'].flatMap((key) => [`sound-${key}-audio`, `sound-${key}-video`]))
          .map((id) => {
            const r = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
            return r ? [id, r.x, r.y, r.width, r.height].join(' ') : id;
          }),
      );
    const drawn = await places();
    await win.emulateMedia({ forcedColors: 'active' });
    const { slider, box, y } = await audioRow(win);
    await expect(slider).toHaveCSS('appearance', 'auto');
    expect(await places()).toEqual(drawn);
    await win.mouse.click(box.x + box.width / 2, y);
    await expect.poll(() => audio(win)).toBeLessThan(70);
    await win.emulateMedia({ forcedColors: 'none' });
    await expect(slider).toHaveCSS('appearance', 'none');
    expect(await places()).toEqual(drawn);
  } finally {
    await app.close();
  }
});
