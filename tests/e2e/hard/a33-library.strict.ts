import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { openDatabase } from '../../../src/main/db/base/database';
import { PresentationRepo } from '../../../src/main/db/library/presentations';
import { PlaylistRepo } from '../../../src/main/db/playlists/playlists';
import type { TextElement } from '../../../src/shared/slides/model';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { chooseView } from '../helpers/seeing/playlist-view';

/*
 * alpha.33, the hard testing: a playlist of 2,000 rows, 1,500 of them presentations of their own, in the window as an
 * operator has it: Next pressed while it opens, its cards' pictures, all of it taken out and put back, and rows put
 * back after another change. Placeholder words only.
 */

const PRESENTATIONS = 1500;
const ROWS = 2000;
const SHORT = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

const box = (n: number, text: string): TextElement => ({
  id: `t${String(n)}`,
  kind: 'text',
  frame: { x: 100, y: 100 + n * 140, width: 1720, height: 130 },
  text,
  lang: 'en',
  style: {
    fontFamily: null,
    fontSize: 64,
    fontWeight: 400,
    color: '#ffffff',
    align: 'center',
    verticalAlign: 'middle',
    lineHeight: 1.2,
    shadow: true,
  },
});

/** The library as a file: the long playlist, a short one of headers and one to run. */
function filled(): string {
  const userData = mkdtempSync(join(tmpdir(), 'drashti-e2e-a33-library-'));
  const db = openDatabase(join(userData, 'drashti.sqlite'));
  const presentations = new PresentationRepo(db);
  const playlists = new PlaylistRepo(db);
  const libraryId = presentations.ensureLibrary('Placeholder');
  db.transaction(() => {
    const made = Array.from({ length: PRESENTATIONS }, (_, n) =>
      presentations.insert({
        libraryId,
        name: `Placeholder ${String(n)}`,
        groups: [
          {
            name: 'Verse',
            slides: Array.from({ length: 8 }, (_, s) => ({
              elements: Array.from({ length: 6 }, (_, line) =>
                box(line, `Placeholder ${String(n)}.${String(s)}.${String(line)}`),
              ),
            })),
          },
        ],
      }),
    );
    const list = (name: string) => playlists.create(name, null, false) ?? '';
    playlists.addItems(
      list('Placeholder show'),
      null,
      made.slice(0, 20).map((presentationId) => ({ kind: 'presentation', presentationId })),
    );
    playlists.addItems(
      list('Placeholder short'),
      null,
      SHORT.map((label) => ({ kind: 'header', label })),
    );
    playlists.addItems(
      list('Placeholder long'),
      null,
      Array.from({ length: ROWS }, (_, n) => {
        const presentationId = made[n - Math.floor(n / 4)];
        return n % 4 === 3 || presentationId === undefined
          ? { kind: 'header', label: `Part ${String(n)}` }
          : { kind: 'presentation', presentationId };
      }),
    );
  })();
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.close();
  return userData;
}

const node = (win: Page, name: string): Locator =>
  win.getByTestId('playlist-tree').getByTestId('playlist-node').filter({ hasText: name });
const rowsOf = (win: Page, name: string) =>
  win.evaluate(async (name) => {
    const { playlists } = (globalThis as PageGlobals).drashti;
    const id = (await playlists.tree()).find((n) => n.name === name)?.id ?? '';
    return { id, rows: (await playlists.items(id)).map((i) => ({ id: i.id, label: i.label })) };
  }, name);
const count = (win: Page, n: number) =>
  expect(win.getByTestId('playlist-items')).toHaveAttribute('data-count', String(n), { timeout: 60_000 });
const undo = (win: Page) =>
  win.getByTestId('undo-removal').getByRole('button', { name: 'Undo' }).click({ timeout: 60_000 });

test('a playlist of 2,000 rows: Next goes on at once as it opens, its cards have pictures, and all of it comes back', async () => {
  test.setTimeout(600_000);
  const { app } = await launchApp({}, filled());
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(node(win, 'Placeholder long')).toBeVisible({ timeout: 60_000 });

    await test.step('Next while it opens', async () => {
      const show = await rowsOf(win, 'Placeholder show');
      await win.evaluate(async ({ id }) => {
        const { engine, playlists } = (globalThis as PageGlobals).drashti;
        const [first] = await playlists.items(id);
        if (first?.kind !== 'presentation') throw new Error('no presentation to show');
        const live = await engine.dispatch({
          type: 'goLive',
          presentationId: first.presentationId,
          slideIndex: 0,
          playlist: { playlistId: id, itemId: first.id },
        });
        if (!live.ok) throw new Error(live.message);
      }, show);
      const pressed = win.evaluate(async () => {
        const { engine } = (globalThis as PageGlobals).drashti;
        const took: number[] = [];
        for (let n = 0; n < 60; n++) {
          const from = performance.now();
          const done = await engine.dispatch({ type: 'next' });
          took.push(performance.now() - from);
          if (!done.ok) throw new Error(done.message);
          // eslint-disable-next-line no-restricted-syntax -- the presses' own pace, as a person's
          await new Promise((go) => setTimeout(go, 40));
        }
        return took;
      });
      await node(win, 'Placeholder long').click();
      const took = (await pressed).sort((a, b) => b - a);
      console.log(
        `Next as the long playlist opens: longest ${took.slice(0, 5).map(Math.round).join(', ')} ms`,
      );
      expect(took[0]).toBeLessThan(400);
      await count(win, ROWS);
    });

    await test.step('its cards have their pictures', async () => {
      await chooseView(win.getByTestId('open-playlist'), 'cards');
      await expect(
        win
          .getByTestId('playlist-items')
          .locator('[data-item-row]')
          .first()
          .locator('[data-item-preview][data-a11y-picture]'),
      ).toBeVisible({ timeout: 60_000 });
      await chooseView(win.getByTestId('open-playlist'), 'list');
    });

    await test.step('all of it taken out, and put back', async () => {
      const before = await rowsOf(win, 'Placeholder long');
      const first = win.getByTestId('playlist-items').getByTestId('playlist-item').first();
      await first.click();
      // A long playlist's rows are drawn a few at a time: its last one is there once all are.
      await expect(win.getByTestId('playlist-items').getByTestId('playlist-item')).toHaveCount(ROWS, {
        timeout: 120_000,
      });
      await win.evaluate(() => {
        const all = document.querySelectorAll('[data-testid="playlist-items"] [data-testid="playlist-item"]');
        all[all.length - 1]?.scrollIntoView({ block: 'center' });
      });
      await win
        .getByTestId('playlist-items')
        .getByTestId('playlist-item')
        .last()
        .click({ modifiers: ['Shift'] });
      await win.keyboard.press('Delete');
      // It asks first where one of them is on the screens.
      const asked = win.getByTestId('remove-items-confirm').getByRole('button', { name: 'Take out' });
      await expect
        .poll(async () => {
          if (await asked.isVisible()) await asked.click();
          return (await rowsOf(win, 'Placeholder long')).rows.length;
        })
        .toBe(0);
      await undo(win);
      await expect
        .poll(async () => (await rowsOf(win, 'Placeholder long')).rows, { timeout: 60_000 })
        .toEqual(before.rows);
    });
  } finally {
    await app.close();
  }
});

test('rows taken out come back where they were, after another row was added and that undone', async () => {
  test.setTimeout(300_000);
  const { app } = await launchApp({}, filled());
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await node(win, 'Placeholder short').click();
    await count(win, SHORT.length);
    const items = win.getByTestId('playlist-items').getByTestId('playlist-item');
    await items.nth(0).click();
    await items.nth(3).click({ modifiers: ['Shift'] });
    await win.keyboard.press('Delete');
    await count(win, 4);
    await win.evaluate(async () => {
      const { playlists } = (globalThis as PageGlobals).drashti;
      const id = (await playlists.tree()).find((n) => n.name === 'Placeholder short')?.id ?? '';
      const added = await playlists.addItems(id, 0, [{ kind: 'header', label: 'X' }]);
      if (!added.ok) throw new Error(added.message);
    });
    await count(win, 5);
    await undo(win);
    await count(win, 9);
    const labels = (await rowsOf(win, 'Placeholder short')).rows.map((r) => r.label);
    expect(labels.filter((label) => label !== 'X')).toEqual(SHORT);
    await expect(items.first()).toBeVisible();
  } finally {
    await app.close();
  }
});
