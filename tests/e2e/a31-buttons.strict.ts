import { expect, test, type Locator, type Page } from '@playwright/test';
import { launchApp, letTimePass, operatorPage, operatorReady, setUpScreen, slidesOf } from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { sizeOperatorWindow } from './window-size';

/*
 * alpha.31's buttons as a finger feels them (styles/buttons31.css): each answers a press in the next picture, an
 * ordinary one gives and comes back, what changes the screens never moves (Next only gives), a press on the very edge is
 * never lost, and the keyboard moves nothing.
 */
const look = (b: Locator) =>
  b.evaluate((n) => {
    // One that leans to the pointer is painted by a face of its own.
    const c = getComputedStyle(n.querySelector(':scope > [data-console-magnetic-face30]') ?? n);
    return `${c.backgroundColor} ${c.boxShadow} ${c.filter} ${c.backgroundImage}`;
  });
const scaleOf = (b: Locator) =>
  b.evaluate((n) => {
    const s = getComputedStyle(n).scale;
    return s === 'none' ? 1 : parseFloat(s);
  });

async function middle(win: Page, b: Locator): Promise<{ x: number; y: number }> {
  const box = await b.boundingBox();
  if (!box) throw new Error('The button is not there.');
  await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('every button answers a press, and none is lost', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_NO_TEST_SLIDES: '1',
    DRASHTI_TEST_MOTION_AT_START: 'on',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    await setUpScreen(win, 'Main Hall', 0);
    await setUpPlaceholderShow(win, { video: true });
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
    await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'on');

    const ordinary = {
      'Add files': win.getByTestId('playlist-add-files'),
      'New playlist': win.getByRole('button', { name: 'New playlist or folder' }),
      Audio: win.locator('.placed-tool-trigger').filter({ hasText: 'Audio' }).first(),
    };
    const show = {
      Back: win.getByTestId('show-back'),
      Next: win.getByTestId('show-next'),
      Oops: win.getByTestId('show-oops'),
      'Clear all': win.locator('[data-bar-room="clear-all"] button').first(),
      'Black-out': win.getByTestId('blackout-button'),
      'Clear slide': win.locator('[data-clear-room="slide"] > button'),
    };
    const said: string[] = [];
    for (const [name, b] of Object.entries({ ...ordinary, ...show })) {
      await win.mouse.move(700, 880);
      const rest = await b.boundingBox();
      await middle(win, b);
      await letTimePass(win, 260, 'the light and the shadow of pointing at it have settled');
      const before = await look(b);
      await win.mouse.down();
      await letTimePass(win, 140, 'it is held, longer than its 90 ms press');
      const held = await look(b);
      const scale = await scaleOf(b);
      said.push(`${name}: gives ${scale}, ${held === before ? 'NOTHING drawn' : 'pressed in'}`);
      expect.soft(held, `${name} shows its press`).not.toBe(before);
      if (name in ordinary) expect.soft(scale, `${name} gives`).toBeLessThan(0.98);
      else if (name === 'Next') expect.soft(scale, 'Next only gives').toBeCloseTo(0.985, 3);
      else {
        expect.soft(scale, `${name} never moves`).toBe(1);
        expect.soft(await b.boundingBox(), `${name} never moves`).toEqual(rest);
      }
      // Let go away from it: this press is only looked at.
      await win.mouse.move(700, 880);
      await win.mouse.up();
      await expect.poll(() => scaleOf(b), { message: `${name} comes back whole` }).toBe(1);
    }

    // The four corners and the two ends of ordinary buttons: a click pressed there lands, though the face has shrunk.
    for (const [name, b] of Object.entries(ordinary)) {
      const box = await b.boundingBox();
      if (!box) throw new Error(`${name} is not there.`);
      await b.evaluate((n) => {
        n.setAttribute('data-a31-clicks', '0');
        n.addEventListener(
          'click',
          (e) => {
            e.stopImmediatePropagation();
            e.preventDefault();
            n.setAttribute('data-a31-clicks', String(Number(n.getAttribute('data-a31-clicks')) + 1));
          },
          true,
        );
      });
      const spots = [
        [0.6, box.height / 2],
        [box.width - 0.6, box.height / 2],
        [box.width / 2, 0.6],
        [box.width / 2, box.height - 0.6],
        [4, 3],
        [box.width - 4, box.height - 3],
      ] as const;
      for (const [x, y] of spots) {
        await win.mouse.move(box.x + x, box.y + y);
        await win.mouse.down();
        await letTimePass(win, 110, 'it is held, longer than its 90 ms press');
        await win.mouse.up();
        await letTimePass(win, 40, 'a finger between two presses');
      }
      const clicks = await b.getAttribute('data-a31-clicks');
      said.push(`${name}: ${clicks} of ${spots.length} edge presses landed`);
      expect.soft(clicks, `${name}: no press is lost at its edge`).toBe(String(spots.length));
    }

    // The keyboard: the same button, and nothing moves.
    const add = ordinary['Add files'];
    await add.focus();
    await win.keyboard.down('Space');
    await letTimePass(win, 60, 'the key is held');
    said.push(`Add files by the keyboard: gives ${await scaleOf(add)}`);
    expect.soft(await scaleOf(add), 'the keyboard moves nothing').toBe(1);
    await win.keyboard.up('Space');
    console.log(said.join('\n'));
  } finally {
    await app.close();
  }
});
