import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { contrastRatio } from '../../src/shared/contrast';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { EXPECTED_LIVE_TOOLS, selectLiveTool } from './live-tools';
import { editorClosed, openEditor } from './tool-window';
import { columnsLaidOutFor } from './window-size';

/*
 * A running tool's mark is no control (alpha.28). Until ui29 P4c the running tools had a line of rooms above the tools,
 * each empty one with its tool's icon, faint (the owner on 10 Dec: the lit pills had floated alone at 1280 and 1920
 * px). Since P4c (Direction A) each status is in its own tool's button, so every tool has its place by its button, and
 * what the faint icons held holds of the mark: only the running tool's button has one; it is unseen by screen readers
 * and adds no button and no Tab stop; its tone's icon is drawn in its token's colour in the middle of the button's line,
 * its words (one a row) in the quiet words' colour. tool-dock-status.test.ts measures those colours in every appearance.
 * alpha.29 (ARR-CONSOLE; lead-approved, 16 Dec, sc-more's check): the tools are the top bar's chips and the mark is a
 * badge in its chip's top right corner by design (2d2aa5976f, tool-rail-placement.css: `position: absolute; top: 0;
 * right: 0` on the chip's own fill, its words `display: none` at every width), as a28-ui-tools.spec.ts pins it (corner,
 * no words). So in place of "in the middle of the button's line" and the words from 1360 px: the badge wholly inside its
 * chip, flush with the chip's top right corner (±0.5), clipped by nothing, its words not drawn, at every width here. Its
 * icon's colour is held exactly as before. A timer's badge draws no number (tool-dock-status.ts: only Chat's status has
 * one, its unread count), and that is held too.
 * That colour is LIVE's mark where the badge is drawn: --color-live-edge resolved beside it in its own chip (the lead's
 * ruling of 16 Dec 2026). In a colour set each zone has its own LIVE mark, readable on that zone's grounds (set-words.ts
 * liveMarks), and in White (what a light computer follows) the top zone's is not the window's, which is the left zone's:
 * resolved in the page's body, it failed :98 on Windows, whose CI follows a light computer. So it cannot pass by being
 * no colour, that mark is held at set-words' 3:1 (MARK_CONTRAST_MIN) on the badge's own ground.
 * alpha.31: the tools are the approved Console's rail (DESIGN.md, "tools down the far right"), all ten in it at every
 * width, so the marks add none to ten buttons; and its badge has no fill of its own, so the ground is what is drawn
 * under it: every background from the window's to the badge's, laid one on another.
 */

const WIDTHS = [1280, 1920] as const;

/** set-words.ts's MARK_CONTRAST_MIN: LIVE's mark at 3:1 or more on every ground of its zone. */
const MARK_CONTRAST_MIN = 3;

/** "rgb(r, g, b)" as "#rrggbb" (an opaque colour only: anything else fails the test that reads it). */
const hex = (rgb: string | null | undefined): string => {
  const at = /^rgb\((\d+), (\d+), (\d+)\)$/u.exec(rgb ?? '');
  if (!at) throw new Error(`Not an opaque colour: ${String(rgb)}`);
  return `#${at
    .slice(1, 4)
    .map((c) => Number(c).toString(16).padStart(2, '0'))
    .join('')}`;
};

/** What is seen under the badge: the page's backgrounds down to its own, each laid over the last (outermost first). */
const seenGround = (layers: readonly string[] | undefined): string => {
  const over = (layers ?? []).reduce<number[] | null>((under, colour) => {
    // A panel over the moving light (alpha.31) is glass, a mix the page writes as `color(srgb r g b / a)`, each 0 to 1.
    const mix = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/u.exec(colour);
    const [r = 0, g = 0, b = 0, alpha = 1] = mix
      ? [...mix.slice(1, 4).map((c) => Number(c) * 255), Number(mix[4] ?? 1)]
      : (/^rgba?\(([^)]*)\)$/u.exec(colour)?.[1] ?? 'none').split(', ').map(Number);
    if (Number.isNaN(r)) throw new Error(`Cannot read this background: ${colour}`);
    if (alpha === 0) return under;
    if (under === null && alpha < 1) throw new Error(`Nothing opaque under ${colour}`);
    return [r, g, b].map((c, i) => Math.round(c * alpha + (under?.[i] ?? 0) * (1 - alpha)));
  }, null);
  return over ? `rgb(${over.join(', ')})` : 'nothing';
};

/** Each tool button: whether it holds a mark, and the mark's icon and words as drawn. */
const marks = (win: Page) =>
  win.evaluate(() => {
    const bar = document.querySelector('[role="toolbar"][aria-label="Tools"]');
    if (!bar) throw new Error('No Tools grid');
    return [...bar.querySelectorAll<HTMLButtonElement>('button')].map((button) => {
      const box = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      // The chip's own box inside its edges: the badge's containing block (2d2aa5976f).
      const inner = {
        left: box.left + parseFloat(style.borderLeftWidth),
        right: box.right - parseFloat(style.borderRightWidth),
        top: box.top + parseFloat(style.borderTopWidth),
        bottom: box.bottom - parseFloat(style.borderBottomWidth),
      };
      const mark = button.querySelector<HTMLElement>('[data-tool-status]');
      const icon = mark?.querySelector('svg');
      const markBox = mark?.getBoundingClientRect();
      const words = mark?.querySelector<HTMLElement>('[data-tool-status-words]');
      const number = mark?.querySelector<HTMLElement>('[data-tool-status-badge]');
      // Every box round the badge that clips what it holds: the badge whole inside each.
      const clippers: Element[] = [];
      for (let up = mark?.parentElement; up; up = up.parentElement)
        if (getComputedStyle(up).overflow !== 'visible') clippers.push(up);
      const shown = (el: Element | null | undefined) =>
        el !== null &&
        el !== undefined &&
        getComputedStyle(el).display !== 'none' &&
        el.getBoundingClientRect().width > 0;
      // LIVE's mark where the badge is drawn: --color-live-edge resolved beside it, in its own chip (each zone of a colour
      // set has its own), and the badge's own ground.
      let live: string | null = null;
      const grounds: string[] = [];
      for (let el: Element | null = mark; el; el = el.parentElement)
        grounds.unshift(getComputedStyle(el).backgroundColor);
      if (mark) {
        const probe = document.createElement('span');
        probe.style.position = 'absolute';
        probe.style.color = 'var(--color-live-edge)';
        (mark.parentElement ?? button).append(probe);
        live = getComputedStyle(probe).color;
        probe.remove();
      }
      return {
        id: (button.dataset['testid'] ?? '').replace('tool-rail-', ''),
        live,
        ground: grounds,
        mark: mark
          ? {
              hidden: mark.getAttribute('aria-hidden') === 'true',
              focusable: [mark, ...mark.querySelectorAll<HTMLElement>('*')].some((el) => el.tabIndex >= 0),
              icon: icon ? getComputedStyle(icon).color : null,
              corner:
                markBox !== undefined &&
                markBox.width > 0 &&
                markBox.left >= inner.left - 0.5 &&
                markBox.bottom <= inner.bottom + 0.5 &&
                Math.abs(markBox.top - inner.top) <= 0.5 &&
                Math.abs(markBox.right - inner.right) <= 0.5,
              clipped:
                markBox === undefined ||
                clippers.some((c) => {
                  const r = c.getBoundingClientRect();
                  return (
                    markBox.left < r.left - 0.5 ||
                    markBox.right > r.right + 0.5 ||
                    markBox.top < r.top - 0.5 ||
                    markBox.bottom > r.bottom + 0.5
                  );
                }),
              number: shown(number) && number ? number.textContent : null,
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
    const names = EXPECTED_LIVE_TOOLS.map((t) => t.name);
    await expect(tools.getByRole('button')).toHaveCount(names.length);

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

    for (const width of WIDTHS) {
      const at = `${String(width)} px`;
      await win.setViewportSize({ width, height: 800 });
      await expect.poll(() => win.evaluate(() => window.innerWidth)).toBe(width);
      // And the operator's columns laid out for it before the marks are read (window-size.ts, columnsLaidOutFor): they
      // take the width from the resize event, which a slow Mac brings late (the a27-bar-centre family: :85 on GitHub's
      // Mac, job 153118595923, read 1024's columns at 1920).
      await columnsLaidOutFor(win, width);
      const now = await marks(win);
      expect(
        now.filter((b) => b.mark !== null).map((b) => b.id),
        `${at}: the one mark`,
      ).toEqual(['timers']);
      const timer = now.find((b) => b.id === 'timers');
      // LIVE's mark of the zone the badge is drawn in, readable there, so the colour below is no vacuous match.
      const lit = timer?.live;
      const ground = seenGround(timer?.ground);
      expect(
        contrastRatio(hex(lit), hex(ground)),
        `${at}: LIVE's mark where the badge is drawn (${String(lit)}) on the badge's ground (${ground})`,
      ).toBeGreaterThanOrEqual(MARK_CONTRAST_MIN);
      expect(timer?.mark, `${at}: the timer's mark`).toEqual({
        hidden: true,
        focusable: false,
        icon: lit,
        // In its chip's top right corner, whole, with no number and no words drawn (2d2aa5976f; lead-approved, 16 Dec),
        // in place of alpha.28's middle of the button's line and its words from 1360 px.
        corner: true,
        clipped: false,
        number: null,
        words: null,
      });
      // To a screen reader and the keyboard the rail is as before: its ten named buttons, one Tab stop, nothing more.
      await expect(tools.getByRole('button')).toHaveCount(names.length);
      for (const name of names) await expect(tools.getByRole('button', { name, exact: true })).toHaveCount(1);
      await expect(tools.getByRole('img')).toHaveCount(0);
      expect(
        await tools.evaluate(
          (bar) => [...bar.querySelectorAll<HTMLElement>('*')].filter((n) => n.tabIndex >= 0).length,
        ),
        `${at}: one Tab stop in the rail`,
      ).toBe(1);
    }
  } finally {
    await app.close();
  }
});
