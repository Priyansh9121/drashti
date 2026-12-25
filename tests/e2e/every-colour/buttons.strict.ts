import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  setUpScreen,
  slidesOf,
} from '../helpers/helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * alpha.31's buttons as a finger feels them (styles/buttons.css): each is a key in a tray. Its face and its words go
 * down 3 px under a press and come back; its own box never moves, so what changes the screens stays where it is and a
 * press on the very edge is never lost; the keyboard moves nothing.
 */
const look = (b: Locator) =>
  b.evaluate((n) => {
    // One that leans to the pointer is painted by a face of its own.
    const c = getComputedStyle(n.querySelector(':scope > [data-console-magnetic-face30]') ?? n);
    return `${c.backgroundColor} ${c.boxShadow} ${c.filter} ${c.backgroundImage}`;
  });
/** How far the words (or the icon) on the button have gone down, and how large they are. */
const words = (b: Locator) =>
  b.evaluate((n) => {
    const on = n.querySelector(
      ':scope > :is([data-console-label30], [data-console-icon30], [data-console-work-label30])',
    );
    const m = new DOMMatrixReadOnly(getComputedStyle(on ?? n.children[0] ?? n).transform);
    return { down: Math.round(m.f * 10) / 10, size: Math.round(m.a * 1000) / 1000 };
  });
const still = { down: 0, size: 1 };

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
    await letTimePass(
      win,
      900,
      'for 0.8 s after the show changes nothing starts to move (engine/show-quiet.ts)',
    );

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
      await letTimePass(win, 140, 'it is held, longer than its 80 ms press');
      const held = await look(b);
      const on = await words(b);
      said.push(
        `${name}: words ${on.down} px down at ${on.size}, ${held === before ? 'NOTHING drawn' : 'pressed in'}`,
      );
      expect.soft(held, `${name} shows its press`).not.toBe(before);
      expect.soft(on.down, `${name}: its words go down with it`).toBeGreaterThanOrEqual(2);
      expect.soft(on.size, `${name}: its words' size`).toBeCloseTo(name in ordinary ? 0.97 : 1, 2);
      expect.soft(await b.boundingBox(), `${name}'s own box never moves`).toEqual(rest);
      // Let go away from it: this press is only looked at.
      await win.mouse.move(700, 880);
      await win.mouse.up();
      await expect.poll(() => words(b), { message: `${name} comes back up` }).toEqual(still);
    }

    // The four corners and the two ends of ordinary buttons: a click pressed there lands, though the face is down.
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
        await letTimePass(win, 110, 'it is held, longer than its 80 ms press');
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
    const typed = await words(add);
    said.push(`Add files by the keyboard: words ${typed.down} px down at ${typed.size}`);
    expect.soft(typed, 'the keyboard moves nothing').toEqual(still);
    await win.keyboard.up('Space');
    console.log(said.join('\n'));
  } finally {
    await app.close();
  }
});
