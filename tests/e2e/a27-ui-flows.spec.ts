import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chooseMenuItem, dropFiles, launchApp, openLibrary, operatorPage, operatorReady } from './helpers';
import { importItem } from './import-details';

/*
 * The first start, the setup wizard, Practice, the Sabha flow, the calendar and the wallpapers, lined up (alpha.27,
 * ui-flows12; the owner, 9 Dec: "please fix all UI issues"). Each test pins one fix at the two ends of the window's
 * sizes (1024 × 645, the least, and 1920 × 1080), to half a pixel.
 */

const SIZES = [
  { width: 1024, height: 645 },
  { width: 1920, height: 1080 },
] as const;

async function sizeTo(
  app: ElectronApplication,
  win: Page,
  s: { width: number; height: number },
): Promise<void> {
  await app.evaluate(({ BrowserWindow }, want) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'));
    w?.setContentSize(want.width, want.height);
  }, s);
  await win.setViewportSize(s);
  await expect
    .poll(() => win.evaluate(() => [window.innerWidth, window.innerHeight]))
    .toEqual([s.width, s.height]);
  // The layout has taken the new size.
  await win.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

/** The words' own boxes (their glyphs' line boxes, not their element's) inside `el`: left, right, top and bottom. */
function wordsBox(el: Element): { left: number; right: number; top: number; bottom: number } | null {
  const rects: DOMRect[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.trim() || n.parentElement?.closest('.sr-only')) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (r.width > 0.5 && r.height > 0.5) rects.push(r);
  }
  if (rects.length === 0) return null;
  return {
    left: Math.min(...rects.map((r) => r.left)),
    right: Math.max(...rects.map((r) => r.right)),
    top: Math.min(...rects.map((r) => r.top)),
    bottom: Math.max(...rects.map((r) => r.bottom)),
  };
}

/** This computer's date `days` from today, "YYYY-MM-DD". */
function dateIn(days: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

test('the Calendar: each column’s heading stands on its words (Days over its numbers, not 12 px right of them)', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-ui-flows-'));
    const file = join(dir, 'placeholder-calendar.json');
    writeFileSync(
      file,
      JSON.stringify({
        format: 'drashti-calendar',
        version: 1,
        name: 'Placeholder calendar',
        days: [0, 1].map((k) => ({
          date: dateIn(k),
          samvat: 1001,
          month: { gu: 'નમૂના માસ', en: 'Placeholder month' },
          paksha: { gu: 'પહેલો પક્ષ', en: 'First half' },
          tithi: { gu: 'નમૂના તિથિ', en: 'Placeholder tithi' },
          festivals: [],
        })),
      }),
    );
    await openLibrary(win);
    await dropFiles(win, win.getByTestId('library-drop'), [file]);
    await expect.poll(() => importItem(win, file)).toMatchObject({ outcome: 'imported' });
    await win.getByTestId('today-calendar').click();
    const dialog = win.getByTestId('calendar-dialog');
    await expect(dialog.getByTestId('calendar-row')).toHaveCount(1);
    for (const s of SIZES) {
      await sizeTo(app, win, s);
      const edges = await dialog.getByTestId('calendar-table').evaluate((table, box) => {
        // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the page's own copy of wordsBox
        const words = new Function(`return ${box}`)() as typeof wordsBox;
        const heads = [...table.querySelectorAll('thead th')].slice(0, 3);
        const cells = [...table.querySelectorAll('tbody tr:first-child td')].slice(0, 3);
        return heads.map((th, i) => {
          const h = words(th);
          const c = cells[i] ? words(cells[i]) : null;
          return h && c ? { left: h.left - c.left, right: h.right - c.right } : null;
        });
      }, wordsBox.toString());
      // Name and Dates start where their words start; Days ends where its numbers end.
      expect(Math.abs(edges[0]?.left ?? 99), `Name at ${String(s.width)}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(edges[1]?.left ?? 99), `Dates at ${String(s.width)}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(edges[2]?.right ?? 99), `Days at ${String(s.width)}`).toBeLessThanOrEqual(0.5);
    }
  } finally {
    await app.close();
  }
});

/** The middle of each radio against the middle of its words' first line, and each row's height. */
const radioRows = (rows: Locator) =>
  rows.evaluateAll((labels) =>
    labels.map((label) => {
      const radio = label.querySelector('input')!.getBoundingClientRect();
      const range = document.createRange();
      const words = [...label.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
      range.selectNodeContents(words!);
      // The first line's glyph box: it sits in the middle of its line (the half-leading even above and below).
      const first = [...range.getClientRects()].find((r) => r.height > 0.5)!;
      const lineMid = first.top + first.height / 2;
      return {
        height: label.getBoundingClientRect().height,
        off: radio.top + radio.height / 2 - lineMid,
      };
    }),
  );

test('the setup wizard’s Sound step: each output a row at least 24 px tall, its radio on the words’ first line; the menu’s path as the menus write it', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await chooseMenuItem(app, 'set-up-screens');
    const wizard = win.getByTestId('setup-wizard');
    await expect(wizard.getByTestId('setup-step')).toHaveText('Welcome');
    // View › Set Up Screens…, as the app writes a menu's path everywhere else.
    await expect(wizard).toContainText('run again from View › Set Up Screens…');
    await expect(wizard).not.toContainText('View, Set Up');
    await wizard.getByTestId('setup-next').click();
    await expect(wizard.getByTestId('setup-step')).toHaveText('Screens');
    await wizard.getByTestId('setup-next').click();
    await expect(wizard.getByTestId('setup-step')).toHaveText('Sound');
    const rows = wizard.getByTestId('setup-sound');
    await expect(rows.first()).toBeVisible();
    for (const s of SIZES) {
      await sizeTo(app, win, s);
      // A name long enough to wrap, as some sound cards' are.
      await rows.last().evaluate((label) => {
        const words = [...label.childNodes].find(
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim(),
        );
        if (words)
          words.textContent = `${'Placeholder output with a long name '.repeat(6)}(2- USB Audio Device)`;
      });
      const got = await radioRows(rows);
      // The computer's default output at least (a CI runner may have no other).
      expect(got.length).toBeGreaterThanOrEqual(1);
      for (const [i, row] of got.entries()) {
        expect(row.height, `row ${String(i)} at ${String(s.width)}`).toBeGreaterThanOrEqual(24);
        expect(Math.abs(row.off), `row ${String(i)}'s radio at ${String(s.width)}`).toBeLessThanOrEqual(0.5);
      }
      // The long one did wrap, and its radio stayed on the first line.
      expect(got.at(-1)?.height ?? 0).toBeGreaterThan(40);
    }
  } finally {
    await app.close();
  }
});
