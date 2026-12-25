import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Both side columns at their least, as the owner keeps them (22 Nov 2026, alpha.20.1 at his 1410 × 900: "dont like the
 * design here. frontend issue."): the Wallpapers heading whole beside its buttons, a deleted playlist's undo note
 * whole with its Undo, and Back, Next and the next picture each whole in their row. Placeholder names only.
 *
 * alpha.29 (781956238, 33ed72189; ui29 CHANGES-29.md Layout §5, design-zones/BUILD-SPEC.md §1b): the Wallpapers panel's
 * heading and Import… are the head of the picker the Wallpaper row's ▾ opens, over the foot of the same column, 6 px in
 * from its sides; the row itself (Wallpaper, F12, ▾) is what the column's foot shows. Each is checked at the column's
 * least. The least widths come from the arrangement (arrangement-columns.ts; 96a5ae10b), Home on each splitter, as before.
 */

const OWNERS_WINDOW = { width: 1410, height: 900 } as const;

/** Both side columns at their least, as Home on each splitter puts them. */
async function narrowest(win: Page): Promise<void> {
  for (const name of ['Resize the playlists', 'Resize the live column']) {
    const splitter = win.getByRole('separator', { name, exact: true });
    await splitter.focus();
    await splitter.press('Home');
  }
}

/** What in `selector` is cut (its words run past it), sticks out of `column`, or lies over another of them. */
const cutOrOver = (win: Page, column: string, selector: string) =>
  win.evaluate(
    ({ column, selector }) => {
      const out: string[] = [];
      const edge = document.querySelector(column)?.getBoundingClientRect();
      if (!edge) return [`no ${column}`];
      const parts = [...document.querySelectorAll(selector)].filter(
        (el): el is HTMLElement => el instanceof HTMLElement && el.getClientRects().length > 0,
      );
      if (parts.length === 0) return [`nothing for ${selector}`];
      const named = (el: Element) =>
        el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.textContent.trim().slice(0, 30);
      parts.forEach((el, i) => {
        const r = el.getBoundingClientRect();
        if (el.scrollWidth > el.clientWidth + 1)
          out.push(`${named(el)} is cut (${String(el.scrollWidth)} > ${String(el.clientWidth)} px)`);
        if (r.left < edge.left - 0.5 || r.right > edge.right + 0.5)
          out.push(`${named(el)} sticks out of its column`);
        for (const other of parts.slice(i + 1)) {
          if (other.contains(el) || el.contains(other)) continue;
          const o = other.getBoundingClientRect();
          const across = Math.min(r.right, o.right) - Math.max(r.left, o.left);
          const down = Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top);
          if (across > 0.5 && down > 0.5) out.push(`${named(el)} and ${named(other)} lie over each other`);
        }
      });
      return out;
    },
    { column, selector },
  );

test('both side columns at their least, at the owner’s 1410 × 900: the Wallpapers heading, a deleted playlist’s undo note, and Back, Next and the next picture, each whole and none over another', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, OWNERS_WINDOW);
  await narrowest(win);
  const left = '[data-testid="column-left"]';
  const right = 'aside[aria-label="Live"]';
  await expect(win.locator(left)).toBeVisible();

  // The Wallpaper row at the column's foot: its main part's words and key (not its picture) and ▾, each whole there.
  expect(
    await cutOrOver(
      win,
      '[data-arrangement-slot="wallpaper"]',
      '[data-testid="wallpaper-button"], [data-testid="wallpaper-button"] > :not([aria-hidden="true"]), [data-testid="wallpaper-choose"]',
    ),
    'the Wallpaper row',
  ).toEqual([]);

  // The Wallpapers heading and its buttons (Import… and Close), the head of the picker its ▾ opens.
  await win.getByTestId('wallpaper-choose').click();
  const picker = '[data-testid="wallpaper-picker"]';
  await expect(win.locator(picker)).toBeVisible();
  const wallpapers = win.locator(picker).getByTestId('wallpapers-import');
  await expect(wallpapers).toBeVisible();
  const head = [
    '[data-testid="wallpapers-import"]',
    '[data-testid="wallpapers-import"] ~ button',
    'h2:has(+ [data-testid="wallpapers-import"])',
    '[data-testid="wallpaper-picker-close"]',
  ]
    .map((part) => `${picker} ${part}`)
    .join(', ');
  expect(await cutOrOver(win, left, head), 'the Wallpapers heading').toEqual([]);
  expect(await cutOrOver(win, picker, head), 'the Wallpapers heading, in its picker').toEqual([]);
  // Import… keeps its name, its words shown or not.
  await expect(win.getByRole('button', { name: 'Import…' }).and(wallpapers)).toHaveCount(1);
  // The picker shut (Esc), so the playlists it lies over take the pointer again, as alpha.28's column did.
  await win.keyboard.press('Escape');
  await expect(win.locator(picker)).toHaveCount(0);

  // A deleted playlist's note, with Undo.
  await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.playlists.create('Placeholder Evening Kirtan', null, false),
  );
  const panel = win.getByTestId('playlists');
  const node = panel.getByTestId('playlist-node').filter({ hasText: 'Placeholder Evening Kirtan' });
  await node.click();
  await panel.getByRole('button', { name: 'Delete playlist “Placeholder Evening Kirtan”' }).click();
  await win.getByTestId('remove-confirm').getByRole('button', { name: 'Delete' }).click();
  const undo = win.getByTestId('undo-removal');
  await expect(undo).toContainText('Deleted playlist “Placeholder Evening Kirtan”');
  // alpha.31 opens the note out of its Undo (bdfaae1dd; motion/notices/notice.ts): a face of the note's own, laid under all of
  // it, grows until it is whole and is then taken out. So the note is measured as it stands once that is over, told by
  // the end of its movements and the face gone with them, never by a time.
  await undo.evaluate((note) =>
    Promise.allSettled(note.getAnimations({ subtree: true }).map((motion) => motion.finished)).then(
      () => undefined,
    ),
  );
  await expect(undo.locator('[data-answer-face31]')).toHaveCount(0);
  // Its own parts, each whole and none over another. alpha.29's approved notice motion paints the note's arrival with a
  // span of its own appended to it (799092628 "Include native Undo host in approved notice motion"; operator-paint.ts:
  // `data-operator-motion-paint`, aria-hidden, inert, absolute at inset -2 px behind the note), a picture of the
  // note, not a part of it, so it is not one of the parts measured.
  expect(
    await cutOrOver(win, left, '[data-testid="undo-removal"] > :not([data-operator-motion-paint])'),
    'the undo note',
  ).toEqual([]);

  // Back, Next and the next picture.
  expect(
    await cutOrOver(
      win,
      right,
      '[data-testid="show-back"], [data-testid="show-next"], [data-testid="next-up"]',
    ),
    'Back, Next and the next picture',
  ).toEqual([]);
  await app.close();
});
