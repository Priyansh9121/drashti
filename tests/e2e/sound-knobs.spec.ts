import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yIssues } from './a11y';
import { holdStill, launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';

/*
 * The Sound desk's two levels are round knobs (alpha.31, sound/LevelKnob.tsx): turned by a drag up and down or round, by
 * the wheel, by the keys and by a typed number; a double-click changes nothing. The Mute keys and all else in the desk stand where
 * they stood. Quiet: no sound is played.
 */

const levels = async (win: Page) =>
  win.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.sound?.levels ?? null,
  );
const audio = async (win: Page) => Math.round(((await levels(win))?.audio.level ?? 0) * 100);

test('a level is turned by the hand, the wheel, a key and a number, and its lamps say how loud it is', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1024, height: 645 });
  await operatorReady(win);
  const desk = win.getByTestId('sound-desk');
  const slider = desk.getByTestId('sound-level-audio-slider');
  const lit = desk.getByTestId('sound-level-audio').locator('circle[data-lit]');
  const mark = desk.getByTestId('sound-level-audio').locator('.level-knob b');
  await expect(slider).toHaveValue('100');
  await expect(lit).toHaveCount(21);
  const box = await slider.boundingBox();
  if (!box) throw new Error('no knob');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];

  // At rest on it, the window's own words say how it is turned; pressed, they go, and are not under the hand's way.
  const how = win.getByRole('tooltip').filter({ hasText: 'Drag up for louder' });
  await win.mouse.move(x, y);
  await expect(how).toBeVisible();

  // Pressed, it stays; dragged down 60 px, it is half as loud, at once under the hand and then in the show.
  await win.mouse.move(x, y);
  await win.mouse.down();
  await expect(slider).toHaveValue('100');
  for (let by = 6; by <= 60; by += 6) await win.mouse.move(x, y + by);
  await expect(slider).toHaveValue('50');
  await expect(how).toHaveCount(0);
  await win.mouse.up();
  await expect.poll(() => audio(win)).toBe(50);
  await expect(lit).toHaveCount(11);
  await expect(mark).toHaveCSS('rotate', '0deg');

  // Round, from its top to its right side: a third of the way more.
  await win.mouse.move(x, y - 15);
  await win.mouse.down();
  for (let turn = 10; turn <= 90; turn += 10) {
    const at = (turn * Math.PI) / 180;
    await win.mouse.move(x + 15 * Math.sin(at), y - 15 * Math.cos(at));
  }
  await win.mouse.up();
  await expect.poll(async () => Math.abs((await audio(win)) - 83)).toBeLessThanOrEqual(1);

  // After a turn by the mouse a slide's number and Enter are never the hall's sound.
  const said = desk.getByTestId('sound-level-audio').locator('output');
  const turned = await audio(win);
  await win.keyboard.type('12');
  await win.keyboard.press('Enter');
  await holdStill(async () => (await audio(win)) === turned, 500, 'a slide’s number is not a level');
  await expect(said).not.toHaveAttribute('data-typed');

  // Clicked and not turned, it waits for a number: nothing changes until Enter, and Esc leaves it as it was.
  await win.mouse.click(x, y);
  await expect(said).toHaveAttribute('data-typed', '');
  await expect(said).toHaveText(`${String(turned)}%`);
  await win.keyboard.press('Enter');
  await expect(said).not.toHaveAttribute('data-typed');
  expect(await audio(win)).toBe(turned);
  await win.mouse.click(x, y);
  await win.keyboard.type('30');
  await expect(said).toHaveText('30%');
  expect(await audio(win)).not.toBe(30);
  await win.keyboard.press('Escape');
  await expect(said).not.toHaveText('30%');
  // Come to with Tab, it takes one at once.
  await win.keyboard.press('Shift+Tab');
  await win.keyboard.press('Tab');
  await expect(slider).toBeFocused();
  await win.keyboard.type('30');
  await win.keyboard.press('Enter');
  await expect.poll(() => audio(win)).toBe(30);
  await win.keyboard.press('ArrowUp');
  await expect.poll(() => audio(win)).toBe(31);

  // Muted, the lamps go dark and the mark stays where it was.
  const at = await mark.evaluate((el) => getComputedStyle(el).rotate);
  await desk.getByTestId('sound-mute-audio').click();
  await expect(lit).toHaveCount(0);
  expect(await mark.evaluate((el) => getComputedStyle(el).rotate)).toBe(at);
  await desk.getByTestId('sound-mute-audio').click();
  await expect(lit).toHaveCount(7);

  // The wheel, once the pointer rests there; the other level never moved.
  await win.mouse.move(x, y);
  await expect
    .poll(async () => {
      await win.mouse.wheel(0, -100);
      return audio(win);
    })
    .toBeGreaterThan(35);

  // Turned down from louder, then double-clicked by accident, in its middle and on its loud side, the hand not quite
  // still: it is never louder than before the first press, for that cannot be taken back in a hall.
  await win.keyboard.press('End');
  await expect.poll(() => audio(win)).toBe(100);
  await win.mouse.down();
  for (let by = 6; by <= 72; by += 6) await win.mouse.move(x, y + by);
  await win.mouse.up();
  await expect.poll(() => audio(win)).toBe(40);
  for (const aside of [0, 14]) {
    await win.mouse.move(x + aside, y);
    for (const clickCount of [1, 2]) {
      await win.mouse.down({ clickCount });
      await win.mouse.move(x + aside + clickCount - 1, y - 1);
      await win.mouse.up({ clickCount });
    }
    await holdStill(async () => (await audio(win)) === 40, 500, 'a double-click never makes the hall louder');
    await expect(slider).toHaveValue('40');
  }
  expect((await levels(win))?.video).toEqual({ level: 1, muted: false });
  await expectNoSeriousA11yIssues(win, 'the sound’s knobs', '[data-testid="sound-levels"]');
  await app.close();
});

test('the Mute keys stand where they stood beside the lines, and a contrast theme has the lines', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1024, height: 645 });
  await operatorReady(win);
  const places = () =>
    win.evaluate(() =>
      ['sound-status', 'sound-mute-audio', 'sound-mute-video', 'sound-levels', 'sound-desk'].map((id) => {
        const r = document
          .querySelector(`[data-testid="sound-desk"] [data-testid="${id}"], [data-testid="${id}"]`)
          ?.getBoundingClientRect();
        return r ? [id, r.x, r.y, r.width, r.height].join(' ') : id;
      }),
    );
  const knob = win.getByTestId('sound-level-audio').locator('.level-knob');
  await expect(knob).toBeVisible();
  const round = await places();
  await win.emulateMedia({ forcedColors: 'active' });
  await expect(knob).toBeHidden();
  const slider = win.getByTestId('sound-level-audio-slider');
  const line = await slider.boundingBox();
  if (!line) throw new Error('no line');
  expect(line.width, 'the line has the room it had').toBeGreaterThanOrEqual(24);
  // There a press on the line is the line's own.
  await win.mouse.click(line.x + line.width / 2, line.y + line.height / 2);
  await expect.poll(() => audio(win)).toBeLessThan(70);
  await expect(win.getByRole('tooltip'), 'the knob’s words are not the line’s').toHaveCount(0);
  await win.emulateMedia({ forcedColors: 'none' });
  await expect(knob).toBeVisible();
  expect(await places()).toEqual(round);
  await app.close();
});
