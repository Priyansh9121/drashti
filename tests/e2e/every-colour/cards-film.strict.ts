import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answersLate, cardsShow, catchAt, holdAt, letGo, NAMES, openToday, RECENT } from './cards';
import { chooseMenuItem, letTimePass, openSection, type PageGlobals } from '../helpers/helpers';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The cards' and the arrivals' movements, moment by moment, to judge by eye (it judges nothing). Each picture is of the
 * movement begun anew and held at its moment.
 *   A31_ONLY=tilt,fan   those alone       A31_COLOUR=s11   the colour       A31_OUT=film   the folder
 */
const only = process.env['A31_ONLY']?.split(',');
const out = join('test-results', 'a31-cards-film', process.env['A31_OUT'] ?? 'film');

test('pictures through each movement of the cards and the arrivals', async () => {
  test.setTimeout(600_000);
  mkdirSync(out, { recursive: true });
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  const cdp = await win.context().newCDPSession(win);
  const errors: string[] = [];
  win.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name: string, of: Locator, room = 26) => {
    const box = await of.boundingBox();
    if (!box) throw new Error(`${name}: nothing to picture`);
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'png',
      clip: {
        x: Math.max(0, box.x - room),
        y: Math.max(0, box.y - room),
        width: box.width + room * 2,
        height: box.height + room * 2,
        scale: 1,
      },
    });
    writeFileSync(join(out, `${name}.png`), Buffer.from(data, 'base64'));
  };
  const away = async (page: Page) => {
    await page.mouse.move(700, 6);
    await letTimePass(page, 500, 'the pointer is away and all is still');
  };
  /** `act` anew for each moment, held there and pictured. */
  const film = async (
    name: string,
    of: () => Locator,
    moments: readonly number[],
    act: () => Promise<void>,
    before: () => Promise<void> = () => Promise.resolve(),
    room = 26,
    /** Held once something of this moves, where it does not begin at once (the fan waits for a mouse that rests). */
    within?: string,
    /** What is held with it. */
    all = '[data-tilt31]',
  ) => {
    if (only && !only.includes(name.split('-')[0] ?? '')) return;
    for (const [i, at] of moments.entries()) {
      await away(win);
      await before();
      const caught = within === undefined ? null : catchAt(win, at, within, all);
      await act();
      const held = caught === null ? await holdAt(win, at) : await caught;
      console.log(name, at, held);
      await shot(`${name}-${String(i + 1)}`, of(), room);
      await letGo(win);
    }
  };
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    await cardsShow(win);
    const colour = process.env['A31_COLOUR'];
    if (colour) await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), colour);
    await openToday(win);
    await letTimePass(win, 900, 'Today and its pictures stand');
    const card = win.getByTestId('today-continue');
    const over = async (what: Locator, x: number, y: number) => {
      const box = await what.boundingBox();
      if (!box) throw new Error('gone');
      await win.mouse.move(box.x + box.width * x - 2, box.y + box.height * y - 1);
      await win.mouse.move(box.x + box.width * x, box.y + box.height * y);
    };
    const place = win.getByTestId('today');
    if (!only || only.includes('today')) await shot('today-rest', place, 0);
    // 1 and 9: the Continue card leans, and what comes next fans out behind its picture.
    const spots = [
      [0.1, 0.2],
      [0.35, 0.8],
      [0.6, 0.5],
      [0.92, 0.2],
      [0.96, 0.9],
    ] as const;
    if (!only || only.includes('tilt')) {
      const tiles = win.getByTestId('today-recent');
      for (const [i, [x, y]] of spots.entries()) {
        await over(card, x, y);
        await letTimePass(win, 500, 'it leans there');
        await shot(`tilt-card-${String(i + 1)}`, card);
        await over(tiles.first(), x, y);
        await letTimePass(win, 500, 'it leans there');
        await shot(`tilt-tile-${String(i + 1)}`, win.locator('.today-recent'));
      }
    }
    await film(
      'fan-card',
      () => card,
      [0, 60, 120, 200, 320],
      async () => over(card, 0.12, 0.45),
      away.bind(null, win),
      26,
      '.card-fan31 > *',
    );
    await film(
      'fan-tile',
      () => win.locator('.today-recent'),
      [0, 60, 120, 200, 320],
      async () => over(win.getByTestId('today-recent').first(), 0.2, 0.5),
      away.bind(null, win),
      26,
      '.card-fan31 > *',
    );
    // 13: the greeting.
    await film(
      'words',
      () => win.locator('.today-head'),
      [40, 130, 220, 330, 460, 640],
      async () => win.getByTestId('drashti-home').click(),
      async () => {
        await win.getByTestId('playlist-node').filter({ hasText: NAMES.PLAYLIST }).click();
        await letTimePass(win, 400, 'the playlist is open');
      },
    );
    // 8: the hall's chips.
    await film(
      'group',
      () => win.locator('.today-hall'),
      [0, 50, 100, 200],
      async () => over(win.locator('.today-chip').nth(1), 0.5, 0.5),
    );
    // 5: + New.
    const plus = win.getByRole('button', { name: 'New playlist or folder' });
    await film(
      'goo',
      () => win.getByRole('menu'),
      [30, 80, 130, 180, 240, 290],
      async () => {
        await plus.hover();
        await letTimePass(win, 400, 'the button is itself');
        await plus.click();
      },
      async () => {
        await win.keyboard.press('Escape');
        await win.mouse.move(700, 8);
      },
      44,
    );
    await win.keyboard.press('Escape');
    // 2: a playlist's number of rows, as its rows come.
    let rows = 8;
    await film(
      'numbers',
      () => win.getByTestId('playlist-node').filter({ hasText: 'Placeholder mandal' }),
      [0, 50, 100, 160, 230, 300],
      async () => {
        rows += 1;
        await win.evaluate(
          async ({ n }) => {
            const d = (globalThis as PageGlobals).drashti;
            const id = (await d.playlists.tree()).find((p) => p.name === 'Placeholder mandal')?.id ?? '';
            await d.playlists.addItems(
              id,
              null,
              Array.from({ length: n % 2 ? 7 : 3 }, () => ({ kind: 'header' as const, label: 'More' })),
            );
          },
          { n: rows },
        );
      },
      undefined,
      4,
    );
    // 19: what leads on.
    for (const [name, what] of [
      ['arrow-lower', win.getByTestId('bar-lower-thirds')],
      ['arrow-open', win.getByTestId('today-open')],
    ] as const)
      await film(
        name,
        () => what,
        [0, 70, 140, 170, 230, 330],
        async () => what.hover(),
        async () => {
          if (!(await win.getByTestId('today').isVisible())) await openToday(win);
          await away(win);
        },
        6,
        // The page watches for it: a hover that comes back late would find it over.
        name === 'arrow-lower' ? 'svg[data-opens-window]' : undefined,
        '[data-testid="bar-lower-thirds"]',
      );
    // 12 and 15: a playlist slow to open, its waiting light, and its rows wiped in.
    const wants = (name: string) => !only || only.includes(name);
    if (wants('skeleton')) {
      const list = win.getByTestId('playlist-items');
      const rows31 = (name: string) => win.getByTestId('playlist-node').filter({ hasText: name });
      // Its end is told by a clock, which a held movement does not stop: that one clock runs late here.
      await win.evaluate(() => {
        const own = window.setTimeout.bind(window);
        window.setTimeout = ((run: () => void, ms?: number, ...rest: unknown[]) =>
          own(run, ms === 280 ? 1500 : ms, ...rest)) as typeof window.setTimeout;
      });
      await answersLate(app, 'playlists:items', 2600);
      const wipe = async (at: number) => {
        await win.waitForFunction(() => document.querySelector('[data-phase="leaving"]') !== null);
        await holdAt(win, at, '[data-operator-skeleton30]');
      };
      for (const [i, at] of [20, 80, 140, 200, 260].entries()) {
        await rows31(i % 2 ? NAMES.PLAYLIST : RECENT[0]).click();
        if (i === 0)
          for (const n of [1, 2, 3]) {
            await letTimePass(win, 650, 'the light drifts');
            await shot(`skeleton-waits-${String(n)}`, list, 0);
          }
        await wipe(at);
        await shot(`skeleton-wipe-${String(i + 1)}`, list, 0);
        await letTimePass(win, 1700, 'it is over');
      }
      await answersLate(app, 'playlists:items', 0);
    }
    // 1 in the windows: the Appearance window's choices, the studio's templates.
    if (wants('appearance')) {
      await chooseMenuItem(app, 'appearance-window');
      const choice = win.locator('[data-testid="appearance-choice"]:visible');
      await choice.nth(1).evaluate((node) => node.scrollIntoView({ block: 'center' }));
      await letTimePass(win, 700, 'the window stands');
      for (const [i, [x, y]] of spots.entries()) {
        await over(choice.nth(1), x, y);
        await letTimePass(win, 500, 'it leans there');
        await shot(`appearance-tilt-${String(i + 1)}`, choice.nth(1), 60);
      }
      await win.keyboard.press('Escape');
    }
    if (wants('templates')) {
      await openSection(win, 'lower-thirds');
      await win.getByTestId('lower-third-studio').click();
      await expect.poll(() => app.windows().some((p) => p.url().includes('lower-thirds.html'))).toBe(true);
      const studio = app.windows().find((p) => p.url().includes('lower-thirds.html'));
      if (!studio) throw new Error('no studio');
      await studio.getByTestId('studio-templates').click();
      const tile = studio.getByTestId('studio-template').nth(1).locator('..');
      await expect(tile).toBeVisible();
      await letTimePass(studio, 900, 'the gallery stands');
      const other = await studio.context().newCDPSession(studio);
      for (const [i, [x, y]] of spots.entries()) {
        const box = await tile.boundingBox();
        if (!box) throw new Error('no tile');
        await studio.mouse.move(box.x + box.width * x - 2, box.y + box.height * y);
        await studio.mouse.move(box.x + box.width * x, box.y + box.height * y);
        await letTimePass(studio, 600, 'it leans there');
        const { data } = await other.send('Page.captureScreenshot', {
          format: 'png',
          clip: { x: box.x - 40, y: box.y - 40, width: box.width + 80, height: box.height + 80, scale: 1 },
        });
        writeFileSync(join(out, `templates-tilt-${String(i + 1)}.png`), Buffer.from(data, 'base64'));
      }
    }
    // 13: a first-use place's title. (A bare press: openSection waits until all is still.)
    if (wants('empty'))
      for (const [i, at] of [60, 160, 260, 360, 520].entries()) {
        await openSection(win, 'messages');
        const held = catchAt(win, at, '[data-word-reveal31]');
        await win.getByTestId('tool-rail-audio').click();
        await held;
        await letTimePass(win, 700, 'the panel has grown out of its button, its words held');
        await shot(`empty-${String(i + 1)}`, win.locator('[data-empty-title]:visible').first(), 60);
        await letGo(win);
      }
    console.log('PAGE_ERRORS', errors);
  } finally {
    await app.close();
  }
});
