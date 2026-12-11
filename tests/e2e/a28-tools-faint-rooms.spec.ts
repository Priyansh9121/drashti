import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { selectLiveTool } from './live-tools';
import { editorClosed, openEditor } from './tool-window';

/*
 * A running tool's mark is no control (alpha.28). Until ui29 P4c the running tools had a line of rooms above the tools,
 * each empty one with its tool's icon, faint (the owner on 10 Dec: the lit pills had floated alone at 1280 and 1920
 * px). Since P4c (Direction A) each status is in its own tool's button, so every tool has its place by its button, and
 * what the faint icons held holds of the mark: only the running tool's button has one; it is unseen by screen readers
 * and adds no button and no Tab stop; its tone's icon is drawn in its token's colour in the middle of the button's line,
 * its words (one a row) in the quiet words' colour. tool-dock-status.test.ts measures those colours in every appearance.
 */

const WIDTHS = [1280, 1920] as const;

const colour = (win: Page, token: string) =>
  win.evaluate((name) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${name})`;
    document.body.append(probe);
    const drawn = getComputedStyle(probe).color;
    probe.remove();
    return drawn;
  }, token);

/** Each tool button: whether it holds a mark, and the mark's icon and words as drawn. */
const marks = (win: Page) =>
  win.evaluate(() => {
    const bar = document.querySelector('[role="toolbar"][aria-label="Tools"]');
    if (!bar) throw new Error('No Tools grid');
    return [...bar.querySelectorAll<HTMLButtonElement>('button')].map((button) => {
      const box = button.getBoundingClientRect();
      const mark = button.querySelector<HTMLElement>('[data-tool-status]');
      const icon = mark?.querySelector('svg');
      const iconBox = icon?.getBoundingClientRect();
      const words = mark?.querySelector<HTMLElement>('[data-tool-status-words]');
      const shown = (el: Element | null | undefined) =>
        el !== null &&
        el !== undefined &&
        getComputedStyle(el).display !== 'none' &&
        el.getBoundingClientRect().width > 0;
      return {
        id: (button.dataset['testid'] ?? '').replace('tool-rail-', ''),
        mark: mark
          ? {
              hidden: mark.getAttribute('aria-hidden') === 'true',
              focusable: [mark, ...mark.querySelectorAll<HTMLElement>('*')].some((el) => el.tabIndex >= 0),
              icon: icon ? getComputedStyle(icon).color : null,
              middle:
                iconBox !== undefined &&
                Math.abs(iconBox.y + iconBox.height / 2 - (box.y + box.height / 2)) <= 0.5,
              words: shown(words) && words ? getComputedStyle(words).color : null,
            }
          : null,
      };
    });
  });

test('a tool running: only its own button holds its mark, unseen, no control, drawn in its colours (1280 and 1920 px)', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    const tools = win.getByRole('toolbar', { name: 'Tools' });
    const count = await tools.getByRole('button').count();
    expect(count).toBeGreaterThan(4);

    const toolPage = await selectLiveTool(win, 'timers');
    const timers = toolPage.getByTestId('timers');
    // New timer opens a small window for the form, which closes as it saves (alpha.28 UI P11, the owner's "Messages and
    // Timers on the side").
    const editor = await openEditor(
      app,
      timers.getByRole('button', { name: 'New timer', exact: true }),
      'timers',
    );
    const form = editor.getByTestId('timer-form');
    await form.getByRole('textbox', { name: 'Timer name' }).fill('Placeholder timer');
    await form.getByRole('textbox', { name: 'Length' }).fill('5:00');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await editorClosed(app, 'timers');
    const row = timers.getByTestId('timer-row').filter({ hasText: 'Placeholder timer' });
    await row.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(win.getByTestId('tool-status-timers')).toHaveAttribute('data-tool-status', 'running');
    const lit = await colour(win, '--color-live-edge');
    const quiet = await colour(win, '--color-muted');

    for (const width of WIDTHS) {
      const at = `${String(width)} px`;
      await win.setViewportSize({ width, height: 800 });
      await expect.poll(() => win.evaluate(() => window.innerWidth)).toBe(width);
      const now = await marks(win);
      expect(
        now.filter((b) => b.mark !== null).map((b) => b.id),
        `${at}: the one mark`,
      ).toEqual(['timers']);
      expect(now.find((b) => b.id === 'timers')?.mark, `${at}: the timer's mark`).toEqual({
        hidden: true,
        focusable: false,
        icon: lit,
        middle: true,
        // Its words one a row (from 1360 px) only.
        words: width >= 1360 ? quiet : null,
      });
      // To a screen reader and the keyboard the grid is as before: its buttons, one Tab stop, nothing more.
      await expect(tools.getByRole('button')).toHaveCount(count);
      await expect(tools.getByRole('img')).toHaveCount(0);
      expect(
        await tools.evaluate(
          (bar) => [...bar.querySelectorAll<HTMLElement>('*')].filter((n) => n.tabIndex >= 0).length,
        ),
        `${at}: one Tab stop in the grid`,
      ).toBe(1);
    }
  } finally {
    await app.close();
  }
});
