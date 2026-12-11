import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { selectLiveTool } from './live-tools';
import { sizeOperatorWindow } from './window-size';

/*
 * The running tools' empty rooms (alpha.28, the owner on 10 Dec): the rooms stay fixed, so nothing moves under the
 * pointer, and while a tool runs each empty one shows its tool's icon, faint, so the lit pills read as one row at
 * 1280 and 1920 px rather than floating alone. The faint icon is no control: hidden from screen readers, inert, never
 * a Tab stop, below a control's 3:1 (tool-dock-status.test.ts measures every appearance). While nothing runs the line
 * says "Nothing running" over empty rooms, as in alpha.27.
 */

const WIDTHS = [1280, 1920] as const;

/** Each room's box, and what is in it: the running pill, a faint icon, or nothing. */
const rooms = (win: Page) =>
  win.evaluate(() => {
    const line = document.querySelector('[data-testid="live-column"] [data-testid="tool-dock-status"]');
    if (!line) throw new Error('No running tools line in the live column');
    const faint = getComputedStyle(document.documentElement).getPropertyValue('--color-faint').trim();
    const rgb = (hex: string) =>
      `rgb(${[1, 3, 5].map((at) => String(parseInt(hex.slice(at, at + 2), 16))).join(', ')})`;
    return [...line.querySelectorAll<HTMLElement>('[data-tool-status-room]')].map((room) => {
      const box = room.getBoundingClientRect();
      const place = room.querySelector<HTMLElement>('[data-tool-status-faint]');
      const icon = place?.querySelector('svg') ?? null;
      const drawn = icon ? getComputedStyle(icon) : null;
      const iconBox = icon?.getBoundingClientRect();
      return {
        id: room.dataset['toolStatusRoom'] ?? '',
        box: { x: box.x, y: box.y, width: box.width, height: box.height },
        pill: room.querySelector('button') !== null,
        faint: icon
          ? {
              hidden: place?.getAttribute('aria-hidden') === 'true' && place.hasAttribute('inert'),
              opacity: drawn?.opacity ?? '',
              colour: drawn?.color === rgb(faint),
              shown: drawn?.display !== 'none' && drawn?.visibility === 'visible',
              // In the middle of its room, inside it.
              middle:
                iconBox !== undefined &&
                Math.abs(iconBox.x + iconBox.width / 2 - (box.x + box.width / 2)) <= 0.5 &&
                iconBox.left >= box.left &&
                iconBox.right <= box.right,
            }
          : null,
      };
    });
  });

/**
 * The rooms once the column has its width for this window: the columns laid out for it (sizeOperatorWindow; CI's Mac
 * brought the resize event late, and run 270 read 1280's rooms in 1024's live column), then two reads alike.
 */
async function settledRooms(app: ElectronApplication, win: Page, width: number) {
  await sizeOperatorWindow(app, win, { width, height: 800 });
  let last = '';
  await expect
    .poll(async () => {
      const now = JSON.stringify(await rooms(win));
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
  return rooms(win);
}

test('a tool running: every empty room shows its icon, faint, inert and unread; no room moves (1280 and 1920 px)', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    const group = win.getByTestId('live-column').getByRole('group', { name: 'Running tools' });

    // Nothing running: "Nothing running" over empty rooms, no faint icon behind it.
    const before = new Map<number, Awaited<ReturnType<typeof rooms>>>();
    for (const width of WIDTHS) {
      const now = await settledRooms(app, win, width);
      expect(now.length, `${String(width)}: the rooms`).toBe(10);
      expect(
        now.filter((r) => r.pill || r.faint !== null),
        `${String(width)}: all empty`,
      ).toEqual([]);
      await expect(win.getByTestId('tool-dock-idle')).toBeVisible();
      before.set(width, now);
    }

    const toolPage = await selectLiveTool(win, 'timers');
    const timers = toolPage.getByTestId('timers');
    await timers.getByRole('button', { name: 'New timer', exact: true }).click();
    const form = timers.getByTestId('timer-form');
    await form.getByRole('textbox', { name: 'Timer name' }).fill('Placeholder timer');
    await form.getByRole('textbox', { name: 'Length' }).fill('5:00');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    const row = timers.getByTestId('timer-row').filter({ hasText: 'Placeholder timer' });
    await row.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(win.getByTestId('tool-status-timers')).toHaveAttribute('data-tool-status', 'running');
    await expect(win.getByTestId('tool-dock-idle')).toHaveCount(0);

    for (const width of WIDTHS) {
      const at = `${String(width)} px`;
      const now = await settledRooms(app, win, width);
      // No room moved or changed its size as the timer started.
      expect(
        now.map((r) => ({ id: r.id, box: r.box })),
        `${at}: every room where it was`,
      ).toEqual(before.get(width)?.map((r) => ({ id: r.id, box: r.box })));
      expect(
        now.filter((r) => r.pill).map((r) => r.id),
        `${at}: the one pill`,
      ).toEqual(['timers']);
      for (const room of now.filter((r) => !r.pill)) {
        expect(room.faint, `${at}: ${room.id}'s faint icon`).toEqual({
          hidden: true,
          opacity: '0.5',
          colour: true,
          shown: true,
          middle: true,
        });
      }
      // To a screen reader and the keyboard the line is as before: the one running tool's button, nothing more.
      await expect(group.getByRole('button')).toHaveCount(1);
      await expect(group.getByRole('img')).toHaveCount(0);
      expect(
        await group.evaluate(
          (el) =>
            [
              ...el.querySelectorAll<HTMLElement>('[data-tool-status-faint], [data-tool-status-faint] *'),
            ].filter((node) => node.tabIndex >= 0).length,
        ),
        `${at}: no Tab stop in an empty room`,
      ).toBe(0);
    }
  } finally {
    await app.close();
  }
});
