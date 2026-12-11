import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { selectLiveTool } from './live-tools';
import { editorClosed, openEditor } from './tool-window';
import { sizeOperatorWindow } from './window-size';

/*
 * The tools under LIVE are labelled (alpha.28 UI, Direction A; ui29 R2): each shows its name, not an icon alone, in two
 * columns below 1360 px wide and one from 1360 up, and an open tool's panel lies under them at the column's width (no
 * 40 px icon rail beside it).
 */

for (const size of [
  { width: 1280, height: 720, columns: 2 },
  { width: 1512, height: 982, columns: 1 },
]) {
  test(`the tools show their names, ${String(size.columns)} a row, at ${String(size.width)} × ${String(size.height)}`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      const tools = win.getByRole('toolbar', { name: 'Tools' });
      const audio = tools.getByRole('button', { name: 'Audio', exact: true });
      await expect(audio).toBeVisible();
      await expect(audio).toContainText('Audio');
      const layout = () =>
        tools.evaluate((bar) => {
          const buttons = [...bar.querySelectorAll('button')].map((b) => b.getBoundingClientRect());
          const firstRow = buttons.filter((b) => Math.abs(b.top - (buttons[0]?.top ?? 0)) < 1).length;
          return { firstRow, labelled: buttons.every((b) => b.width >= 100) };
        });
      await expect.poll(layout).toEqual({ firstRow: size.columns, labelled: true });
      await audio.click();
      const drawer = win.getByTestId('tool-drawer');
      const [bar, body] = await Promise.all([tools.boundingBox(), drawer.boundingBox()]);
      if (!bar || !body) throw new Error('No tools or drawer');
      expect(body.y, 'the open tool lies under the tools').toBeGreaterThanOrEqual(bar.y + bar.height - 1);
      expect(Math.abs(body.x - bar.x), 'at the same left edge').toBeLessThanOrEqual(1);
    } finally {
      await app.close();
    }
  });
}

/*
 * P4b (alpha.28 UI): the open tool tied to its panel. The panel stays under the grid and outside the toolbar (ARIA
 * allows only the toolbar's items inside it), so the open button draws the tie: a bar along its own bottom edge, inside
 * its border, in the brand's gold since Signature 3 (alpha.28 P12, brand.ts: the look's accent where no gold holds;
 * Highlight in forced colours), and no closed button has one. Its aria-controls names
 * the panel, and the drawer keeps its named stop while LIVE stands.
 */

/** The bars drawn along a tool button's bottom edge: each one's box against the button's, and its colour. */
const bars = (win: Page, id: string) =>
  win.getByTestId(`tool-rail-${id}`).evaluate((button) => {
    const box = button.getBoundingClientRect();
    const border = parseFloat(getComputedStyle(button).borderBottomWidth);
    return [...button.querySelectorAll<HTMLElement>('[data-tool-open-bar]')].map((bar) => {
      const r = bar.getBoundingClientRect();
      const drawn = getComputedStyle(bar);
      return {
        hidden: bar.getAttribute('aria-hidden') === 'true',
        // Inside the border, on the bottom edge, at least 2 px tall, across most of the button.
        onEdge: r.bottom <= box.bottom - border + 0.01 && r.bottom >= box.bottom - border - 2.01,
        tall: r.height >= 2,
        across: r.width >= box.width * 0.75 && r.left >= box.left && r.right <= box.right,
        colour: drawn.backgroundColor,
        // Seen against the button it sits in (forced colours may repaint both).
        differs: drawn.backgroundColor !== getComputedStyle(button).backgroundColor,
        seen: drawn.display !== 'none' && drawn.visibility === 'visible' && drawn.opacity === '1',
      };
    });
  });

for (const size of [
  { width: 1280, height: 720 },
  { width: 1512, height: 982 },
]) {
  test(`the open tool's button is tied to its panel by a bar at its bottom, at ${String(size.width)} × ${String(size.height)}`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      const tools = win.getByRole('toolbar', { name: 'Tools' });
      const accent = await win.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.backgroundColor = 'var(--brand-gold)';
        document.body.append(probe);
        const colour = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return colour;
      });
      const ids = await tools
        .getByRole('button')
        .evaluateAll((buttons) => buttons.map((b) => (b.dataset['testid'] ?? '').replace('tool-rail-', '')));
      expect(ids.length).toBeGreaterThan(4);
      for (const id of ids) expect(await bars(win, id), `${id}: no tool open, no bar`).toEqual([]);

      const audio = win.getByTestId('tool-rail-audio');
      await audio.click();
      await expect(audio).toHaveAttribute('aria-expanded', 'true');
      expect(await bars(win, 'audio')).toEqual([
        { hidden: true, onEdge: true, tall: true, across: true, colour: accent, differs: true, seen: true },
      ]);
      for (const id of ids.filter((i) => i !== 'audio'))
        expect(await bars(win, id), `${id}: closed, no bar`).toEqual([]);

      // The panel its aria-controls names: there, shown, under the grid and outside the toolbar.
      const panelId = await audio.getAttribute('aria-controls');
      expect(panelId).toBeTruthy();
      const where = await win.evaluate((id) => {
        const panel = document.getElementById(id);
        const bar = document.querySelector('[role="toolbar"][aria-label="Tools"]');
        if (!panel || !bar) return null;
        return {
          outside: !bar.contains(panel),
          shown: !panel.hidden && panel.getBoundingClientRect().height > 0,
          under: panel.getBoundingClientRect().top >= bar.getBoundingClientRect().bottom - 1,
        };
      }, panelId ?? '');
      expect(where).toEqual({ outside: true, shown: true, under: true });
      // While LIVE stands the drawer is a named stop of its own: the open tool's name.
      const drawer = win.getByTestId('tool-drawer-scroll');
      if ((await drawer.getAttribute('tabindex')) === '0')
        await expect(drawer).toHaveAttribute('aria-label', 'Audio');

      // In forced colours the bar is still drawn, in the system's colour for what is chosen.
      await win.emulateMedia({ forcedColors: 'active' });
      const forced = await bars(win, 'audio');
      expect(forced.map((b) => ({ ...b, colour: b.colour !== 'rgba(0, 0, 0, 0)' }))).toEqual([
        { hidden: true, onEdge: true, tall: true, across: true, colour: true, differs: true, seen: true },
      ]);
      await win.emulateMedia({ forcedColors: 'none' });

      // Pressed again it closes: no bar anywhere, no panel named.
      await audio.click();
      await expect(audio).toHaveAttribute('aria-expanded', 'false');
      expect(await audio.getAttribute('aria-controls')).toBeNull();
      for (const id of ids) expect(await bars(win, id), `${id}: closed again, no bar`).toEqual([]);
    } finally {
      await app.close();
    }
  });
}

/*
 * P4c (alpha.28 UI): each tool shows its own status in its button, in place of alpha.27's separate line of rooms above
 * the tools. A running timer's mark lies in the Timers button's own line, inside its padding: its tone's icon at every
 * width, its words one a row (from 1360 px) only, the whole words in the button's description and tip. Nothing moves as
 * it starts (no button, the grid or the panel under it), and the change is said once, outside the toolbar.
 */

/**
 * A placeholder timer, made and started in the Timers tool. Its panel is on the side and New timer opens a small window
 * for the form, which closes as it saves (alpha.28 UI P11, the owner's "Messages and Timers on the side").
 */
async function startTimer(app: ElectronApplication, win: Page) {
  const toolPage = await selectLiveTool(win, 'timers');
  const timers = toolPage.getByTestId('timers');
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
  // Its Start in sight before anything is measured: Timers' panel is under the tools (P11), its row below the window's
  // foot at 1512 × 982 with the tools one a row, and a click first scrolls to what it presses. So what is measured
  // moving is the timer's start, not the click's reach.
  const start = row.getByRole('button', { name: 'Start', exact: true });
  await start.evaluate((button) => {
    button.scrollIntoView({ block: 'center' });
  });
  return () => start.click();
}

for (const size of [
  { width: 1280, height: 720, oneARow: false },
  { width: 1512, height: 982, oneARow: true },
]) {
  test(`a running tool's status shows in its own button, nothing moving, at ${String(size.width)} × ${String(size.height)}`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      await win.evaluate(() => document.fonts.ready.then(() => undefined));
      const tools = win.getByRole('toolbar', { name: 'Tools' });
      // No separate line of running tools: the buttons hold what runs.
      await expect(win.getByTestId('tool-dock-status')).toHaveCount(0);
      await expect(win.getByRole('group', { name: 'Running tools' })).toHaveCount(0);
      await expect(tools.locator('[data-tool-status]')).toHaveCount(0);

      const start = await startTimer(app, win);
      const boxes = () =>
        tools.evaluate((bar) =>
          [bar, ...bar.querySelectorAll('button'), document.querySelector('[data-testid="tool-drawer"]')].map(
            (el) => {
              const r = (el as Element).getBoundingClientRect();
              return [r.x, r.y, r.width, r.height];
            },
          ),
        );
      const before = await boxes();
      await start();
      const button = win.getByTestId('tool-rail-timers');
      const mark = win.getByTestId('tool-status-timers');
      await expect(mark).toHaveAttribute('data-tool-status', 'running');
      expect(await mark.evaluate((m) => m.closest('button')?.dataset['testid'])).toBe('tool-rail-timers');
      await expect(tools.locator('[data-tool-status]')).toHaveCount(1);
      await expect(button).toHaveAccessibleName('Timers');
      await expect(button).toHaveAccessibleDescription('Timers: 1 running');
      await expect(mark).toHaveAttribute('aria-hidden', 'true');
      expect(await boxes(), 'no button, nor the grid, nor the panel under it, moved').toEqual(before);

      const drawn = await button.evaluate((b) => {
        const box = b.getBoundingClientRect();
        const s = getComputedStyle(b);
        const inner = {
          left: box.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft),
          right: box.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight),
          top: box.top + parseFloat(s.borderTopWidth),
          bottom: box.bottom - parseFloat(s.borderBottomWidth),
        };
        const markEl = b.querySelector<HTMLElement>('[data-tool-status]');
        const icon = markEl?.querySelector('svg')?.getBoundingClientRect();
        const name = b.querySelector<HTMLElement>('span');
        const words = markEl?.querySelector<HTMLElement>('[data-tool-status-words]');
        const m = markEl?.getBoundingClientRect();
        return {
          inside:
            m !== undefined &&
            m.left >= inner.left - 0.5 &&
            m.right <= inner.right + 0.5 &&
            m.top >= inner.top - 0.5 &&
            m.bottom <= inner.bottom + 0.5,
          afterName: m !== undefined && name !== null && m.left >= name.getBoundingClientRect().right,
          icon: icon !== undefined && icon.width >= 12 && icon.height >= 12,
          nameWhole: name !== null && name.scrollWidth <= name.clientWidth,
          words:
            words && getComputedStyle(words).display !== 'none' && words.getBoundingClientRect().width > 0
              ? { text: words.textContent, whole: words.scrollWidth <= words.clientWidth }
              : null,
        };
      });
      expect(drawn).toEqual({
        inside: true,
        afterName: true,
        icon: true,
        nameWhole: true,
        words: size.oneARow ? { text: '1 running', whole: true } : null,
      });

      // The tip holds the whole status, then what pressing does: Timers is open on the side, where its timer was started
      // (P11; alpha.27 opened it in its own window and the button said Open), so pressing closes it. The pointer is still
      // where it pressed Start, so it leaves for LIVE's heading and comes back to the button, as a hand would.
      await win.bringToFront();
      await win.getByRole('heading', { name: 'LIVE', exact: true }).hover();
      await expect(win.getByRole('tooltip', { includeHidden: true })).toHaveCount(0);
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      await button.hover();
      await expect(win.getByRole('tooltip', { includeHidden: true })).toHaveText(
        'Timers: 1 running. Close Timers tool',
      );
      // Said once, politely, by the status region outside the toolbar.
      const region = win.getByTestId('tool-status-said');
      await expect(region).toHaveText('Timers: 1 running');
      await expect(region).toHaveAttribute('role', 'status');
      expect(await region.evaluate((r) => r.closest('[role="toolbar"]') === null)).toBe(true);
    } finally {
      await app.close();
    }
  });
}
