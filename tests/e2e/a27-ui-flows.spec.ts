import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  chooseMenuItem,
  dropFiles,
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';
import { importItem } from './import-details';
import { chooseInPanel, ENGLISH, openPanel, writeFlows } from './sabha-flow';
import { makeTestImage } from './test-media';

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

/**
 * Where the keyboard is: whether its ring shows (:focus-visible) and how far it goes past each box around it that cuts
 * what overflows it (a scroller), the most on any side (0: whole).
 */
const ringCut = (win: Page) =>
  win.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a) return { visible: false, cut: 99, by: 'nothing focused' };
    const cs = getComputedStyle(a);
    const ring = parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset);
    const r = a.getBoundingClientRect();
    let cut = 0;
    let by = '';
    for (let up = a.parentElement; up && up !== document.body; up = up.parentElement) {
      const ucs = getComputedStyle(up);
      if (ucs.overflowX === 'visible' && ucs.overflowY === 'visible') continue;
      const u = up.getBoundingClientRect();
      const l = u.left + up.clientLeft;
      const t = u.top + up.clientTop;
      const sides = [
        l - (r.left - ring),
        t - (r.top - ring),
        r.right + ring - (l + up.clientWidth),
        r.bottom + ring - (t + up.clientHeight),
      ];
      const worst = Math.max(...sides);
      if (worst > cut) {
        cut = worst;
        by = `${up.tagName.toLowerCase()}.${String(up.className).slice(0, 60)}`;
      }
    }
    return { visible: a.matches(':focus-visible') && cs.outlineStyle !== 'none', cut, by };
  });

/** Tab until `target` has the keyboard (at most `max` presses). */
async function tabTo(win: Page, target: Locator, max = 8): Promise<void> {
  for (let i = 0; i < max; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await win.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test('the Sabha flow’s PDF page: its ring, reached by the keyboard, shows whole inside the panel', async () => {
  const { english } = await writeFlows({ english: ENGLISH });
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, ENGLISH.fileName);
    await panel.getByRole('tab', { name: 'PDF page' }).click();
    const page = panel.getByTestId('flow-page-view').getByRole('region');
    await expect(page).toBeVisible();
    for (const s of SIZES) {
      await sizeTo(app, win, s);
      // From the zoom box, by the keyboard, as an operator reaches it.
      await panel.getByTestId('flow-zoom').focus();
      await tabTo(win, page);
      const got = await ringCut(win);
      expect(got.visible, `the ring shows at ${String(s.width)}`).toBe(true);
      expect(got.cut, `cut by ${got.by} at ${String(s.width)}`).toBeLessThanOrEqual(0.5);
    }
  } finally {
    await app.close();
  }
});

test('the wallpapers: the first row’s tile, reached by the keyboard, shows its ring whole', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-ui-flows-'));
    const ids = await importAndGetIds(win, [
      await makeTestImage(win, join(dir, 'Placeholder dusk.png'), {
        width: 320,
        height: 180,
        color: '#5b2a86',
      }),
      await makeTestImage(win, join(dir, 'Placeholder dawn.png'), {
        width: 320,
        height: 180,
        color: '#225588',
      }),
    ]);
    await win.evaluate(async (list) => {
      const d = (globalThis as PageGlobals).drashti;
      for (const id of list) {
        const added = await d.wallpapers.add([id], null);
        if (!added.ok) throw new Error(added.message);
      }
    }, ids);
    const wallpapers = win.getByTestId('wallpapers');
    const tile = wallpapers.getByTestId('wallpaper-tile').first();
    await expect(wallpapers.getByTestId('wallpaper-tile')).toHaveCount(2);
    for (const s of SIZES) {
      await sizeTo(app, win, s);
      // From Import…, by the keyboard.
      await wallpapers.getByTestId('wallpapers-import').focus();
      await tabTo(win, tile);
      const got = await ringCut(win);
      expect(got.visible, `the ring shows at ${String(s.width)}`).toBe(true);
      expect(got.cut, `cut by ${got.by} at ${String(s.width)}`).toBeLessThanOrEqual(0.5);
    }
  } finally {
    await app.close();
  }
});

test('the practice show: its slides’ heading on one line with Try the keys and LIVE, the size of a show’s own', async () => {
  // A first start as a person meets it (first-start.spec.ts): the welcome, then Try a practice show first.
  const { app } = await launchApp({ DRASHTI_TEST_NO_WIZARD: '0', DRASHTI_TEST_SEED_PLACEHOLDERS: '' });
  try {
    const win = await operatorPage(app);
    await win.getByTestId('welcome-practice').click();
    await expect(win.getByTestId('practice-banner')).toBeVisible();
    for (const s of SIZES) {
      await sizeTo(app, win, s);
      const got = await win.evaluate((box) => {
        // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the page's own copy of wordsBox
        const words = new Function(`return ${box}`)() as typeof wordsBox;
        const middle = (id: string) => {
          const el = document.getElementById(id);
          const b = el ? words(el) : null;
          return b ? (b.top + b.bottom) / 2 : NaN;
        };
        const heading = document.getElementById('practice-slides');
        return {
          slides: middle('practice-slides'),
          keys: middle('practice-keys'),
          live: middle('live-preview-title'),
          size: heading ? getComputedStyle(heading).fontSize : '',
        };
      }, wordsBox.toString());
      expect(
        Math.abs(got.slides - got.keys),
        `Practice slides vs Try the keys at ${String(s.width)}`,
      ).toBeLessThanOrEqual(0.5);
      expect(
        Math.abs(got.slides - got.live),
        `Practice slides vs LIVE at ${String(s.width)}`,
      ).toBeLessThanOrEqual(0.5);
      // text-base, as the middle's heading in a show (OpenPlaylist's and the slides' headings).
      expect(got.size).toBe('16px');
    }
  } finally {
    await app.close();
  }
});

test('the Sabha flow: the read list’s rows, the PDF’s title, Add item and the total on the space’s 12 px line', async () => {
  const { english } = await writeFlows({ english: ENGLISH });
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, ENGLISH.fileName);
    await expect(panel.getByTestId('flow-row')).toHaveCount(5, { timeout: 30_000 });
    await expect(panel.getByTestId('flow-total')).toBeVisible();
    for (const s of SIZES) {
      await sizeTo(app, win, s);
      const got = await panel.evaluate((space, box) => {
        // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the page's own copy of wordsBox
        const words = new Function(`return ${box}`)() as typeof wordsBox;
        const at = space.getBoundingClientRect().left;
        const left = (el: Element | null | undefined) => (el ? el.getBoundingClientRect().left - at : NaN);
        const wordsLeft = (el: Element | null | undefined) => (el ? (words(el)?.left ?? NaN) - at : NaN);
        const list = space.querySelector('[data-testid="flow-read-list"]');
        const scroller = list?.parentElement;
        const right = (sel: string) => space.querySelector(sel)?.getBoundingClientRect().right ?? NaN;
        return {
          line: {
            heading: left(space.querySelector('header svg')),
            file: left(space.querySelector('[data-testid="flow-file"]')?.parentElement?.querySelector('svg')),
            back: left(space.querySelector('[data-testid="flow-back-button"]')),
            tab: left(space.querySelector('[role="tab"]')),
          },
          rows: [...space.querySelectorAll('[data-testid="flow-row"]')].map((r) => left(r)),
          title: wordsLeft(list?.querySelector('p')),
          add: left(space.querySelector('[data-testid="flow-add-item"]')),
          total: wordsLeft(space.querySelector('[data-testid="flow-total"]')),
          // The rows' last button ends under Remove (the list's own scrollbar, where it shows, taken in).
          rowEnd:
            right('[data-testid="flow-row-remove"]') +
            (scroller ? scroller.offsetWidth - scroller.clientWidth : 0),
          removeEnd: right('[data-testid="flow-remove"]'),
        };
      }, wordsBox.toString());
      const at = `at ${String(s.width)}`;
      const line = got.line.heading;
      expect(Math.abs(line - 12), `the heading's icon ${at}`).toBeLessThanOrEqual(0.5);
      for (const [name, x] of Object.entries(got.line))
        expect(Math.abs(x - line), `${name} ${at}`).toBeLessThanOrEqual(0.5);
      expect(got.rows).toHaveLength(5);
      for (const x of got.rows) expect(Math.abs(x - line), `a row's box ${at}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(got.title - line), `the PDF's title ${at}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(got.add - line), `Add item ${at}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(got.total - line), `the total ${at}`).toBeLessThanOrEqual(0.5);
      expect(
        Math.abs(got.rowEnd - got.removeEnd),
        `a row's Remove under the flow's Remove ${at}`,
      ).toBeLessThanOrEqual(0.5);
    }
  } finally {
    await app.close();
  }
});

test('the Sabha flow: a row’s Edit, Add item below and Remove, and a video’s mark, on the middle of its first line', async () => {
  const { english } = await writeFlows({ english: ENGLISH });
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, ENGLISH.fileName);
    await expect(panel.getByTestId('flow-row')).toHaveCount(5, { timeout: 30_000 });
    for (const s of SIZES) {
      await sizeTo(app, win, s);
      const rows = await panel.getByTestId('flow-read-list').evaluate((list) =>
        [...list.querySelectorAll('li')].map((li) => {
          const row = li.querySelector('[data-testid="flow-row"]')!;
          // The first line of the row's words: its glyph box sits in the line's middle.
          const words = row.querySelector('span.min-w-0') ?? row;
          const walker = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
          let first: DOMRect | null = null;
          for (let n = walker.nextNode(); n && !first; n = walker.nextNode()) {
            if (!n.textContent?.trim() || n.parentElement?.closest('.sr-only')) continue;
            const range = document.createRange();
            range.selectNodeContents(n);
            first = [...range.getClientRects()].find((r) => r.height > 0.5) ?? null;
          }
          const line = first ? first.top + first.height / 2 : NaN;
          const off = (el: Element | null) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return r.top + r.height / 2 - line;
          };
          return {
            buttons: ['flow-row-edit', 'flow-row-add', 'flow-row-remove'].map((id) =>
              off(li.querySelector(`[data-testid="${id}"]`)),
            ),
            video: off(row.querySelector('svg')),
          };
        }),
      );
      const at = `at ${String(s.width)}`;
      expect(rows).toHaveLength(5);
      for (const [i, row] of rows.entries()) {
        for (const b of row.buttons)
          expect(Math.abs(b ?? 99), `row ${String(i)}'s button ${at}`).toBeLessThanOrEqual(0.5);
        if (row.video !== null)
          expect(Math.abs(row.video), `row ${String(i)}'s video mark ${at}`).toBeLessThanOrEqual(0.5);
      }
      // ENGLISH's second item is a video.
      expect(rows[1]?.video).not.toBeNull();
    }
  } finally {
    await app.close();
  }
});

/**
 * Each middle dot of a flow line inside `root` (Now, Next up, a row) that starts a line: one on a lower line than the
 * last letter before it. And how many of the lines wrap at all, so a size where none wraps proves nothing.
 */
function dotsStartingLines(roots: Element[]): { dots: number; wrapped: number; alone: string[] } {
  const visible = (n: Node) => !!n.textContent?.trim() && !n.parentElement?.closest('.sr-only');
  const rectAt = (n: Node, at: number) => {
    const range = document.createRange();
    range.setStart(n, at);
    range.setEnd(n, at + 1);
    return [...range.getClientRects()].find((r) => r.height > 0.5) ?? null;
  };
  let dots = 0;
  let wrapped = 0;
  const alone: string[] = [];
  for (const root of roots) {
    const texts: Node[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (visible(n)) texts.push(n);
    const tops = new Set<number>();
    for (const n of texts) {
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 0.5) tops.add(Math.round(r.top));
    }
    if (tops.size > 1) wrapped += 1;
    for (const [i, n] of texts.entries()) {
      const at = n.textContent?.indexOf('·') ?? -1;
      if (at < 0 || !n.parentElement?.closest('[aria-hidden="true"]')) continue;
      dots += 1;
      const before = texts[i - 1];
      const end = before?.textContent?.trimEnd().length ?? 0;
      const dot = rectAt(n, at);
      const last = before && end > 0 ? rectAt(before, end - 1) : null;
      if (!dot || !last) alone.push(`a dot in "${root.textContent ?? ''}" has no box`);
      else if (dot.top - last.top > dot.height / 2)
        alone.push(`"${root.textContent?.replace(/\s+/gu, ' ') ?? ''}" starts a line with its dot`);
    }
  }
  return { dots, wrapped, alone };
}

test('the Sabha flow: a wrapped line never starts with its middle dot (Now, Next up and the rows)', async () => {
  const { english } = await writeFlows({ english: ENGLISH });
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, ENGLISH.fileName);
    await expect(panel.getByTestId('flow-row')).toHaveCount(5, { timeout: 30_000 });
    // Now on the first item, so Now has a line of its own as well as Next up.
    await panel.getByTestId('flow-next-button').click();
    await expect(panel.getByTestId('flow-now')).toContainText('·');
    for (const s of SIZES) {
      await sizeTo(app, win, s);
      const got = await panel.evaluate((space, fn) => {
        // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the page's own copy of dotsStartingLines
        const check = new Function(`return ${fn}`)() as typeof dotsStartingLines;
        return check([
          ...space.querySelectorAll(
            '[data-testid="flow-now"], [data-testid="flow-next"], [data-testid="flow-row"]',
          ),
        ]);
      }, dotsStartingLines.toString());
      const at = `at ${String(s.width)}`;
      expect(got.dots, `the dots found ${at}`).toBeGreaterThanOrEqual(10);
      // At the least width the narrow rows wrap, the case this pins.
      if (s.width === 1024) expect(got.wrapped, `lines that wrap ${at}`).toBeGreaterThan(0);
      expect(got.alone, at).toEqual([]);
    }
  } finally {
    await app.close();
  }
});

/** How many lines `text`'s words take inside `el` (the lines their glyph boxes sit on). */
function linesOf(el: Element, text: string): number {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const at = n.textContent?.indexOf(text) ?? -1;
    if (at < 0) continue;
    const range = document.createRange();
    range.setStart(n, at);
    range.setEnd(n, at + text.length);
    return new Set([...range.getClientRects()].filter((r) => r.width > 0.5).map((r) => Math.round(r.top)))
      .size;
  }
  return 0;
}

test('the first start: the welcome never splits Set Up Screens… over two lines; Try the keys leaves no word alone', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_NO_WIZARD: '0', DRASHTI_TEST_SEED_PLACEHOLDERS: '' });
  try {
    const win = await operatorPage(app);
    const welcome = win.getByTestId('welcome');
    await expect(welcome).toBeVisible();
    // 1280 × 720 split it too.
    for (const s of [...SIZES, { width: 1280, height: 720 }]) {
      await sizeTo(app, win, s);
      const lines = await welcome.evaluate((el, fn) => {
        // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the page's own copy of linesOf
        const count = new Function(`return ${fn}`)() as typeof linesOf;
        return [...el.querySelectorAll('p')].map((p) => count(p, 'Set Up Screens…'));
      }, linesOf.toString());
      // Said in the first words and in the note under the buttons, each on one line.
      expect(
        lines.filter((n) => n > 0),
        `at ${String(s.width)}`,
      ).toEqual([1, 1]);
    }
    await win.getByTestId('welcome-practice').click();
    const intro = win.locator('section[aria-labelledby="practice-keys"] p').first();
    await expect(intro).toHaveText('They work here as in a show. Press a slide to put it up.');
    for (const s of SIZES) {
      await sizeTo(app, win, s);
      const last = await intro.evaluate((p) => {
        const range = document.createRange();
        range.selectNodeContents(p);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0.5);
        const bottom = Math.max(...rects.map((r) => r.top));
        // The last line's words, from where it starts.
        const lastLine = rects.filter((r) => Math.abs(r.top - bottom) < 1);
        const words = p.textContent.trim().split(/\s+/u);
        // Measure each word's line: how many words sit on the last one.
        let onLast = 0;
        let from = 0;
        const text = p.textContent;
        for (const w of words) {
          const at = text.indexOf(w, from);
          from = at + w.length;
          const r = document.createRange();
          r.setStart(p.firstChild!, at);
          r.setEnd(p.firstChild!, at + w.length);
          const box = [...r.getClientRects()].find((q) => q.width > 0.5);
          if (box && Math.abs(box.top - bottom) < 1) onLast += 1;
        }
        return { onLast, lines: new Set(rects.map((r) => Math.round(r.top))).size, width: lastLine.length };
      });
      if (last.lines > 1)
        expect(last.onLast, `the last line's words at ${String(s.width)}`).toBeGreaterThanOrEqual(2);
    }
  } finally {
    await app.close();
  }
});

test('the wallpapers: two to a row in a narrow column, so a name shows more than its first letters; three where it is wide', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-ui-flows-'));
    const ids = await importAndGetIds(win, [
      await makeTestImage(win, join(dir, 'Placeholder dusk.png'), {
        width: 320,
        height: 180,
        color: '#5b2a86',
      }),
      await makeTestImage(win, join(dir, 'Placeholder dawn.png'), {
        width: 320,
        height: 180,
        color: '#225588',
      }),
      await makeTestImage(win, join(dir, 'Placeholder noon.png'), {
        width: 320,
        height: 180,
        color: '#885522',
      }),
    ]);
    await win.evaluate(async (list) => {
      const d = (globalThis as PageGlobals).drashti;
      for (const id of list) {
        const added = await d.wallpapers.add([id], null);
        if (!added.ok) throw new Error(added.message);
      }
    }, ids);
    const tiles = win.getByTestId('wallpapers').getByTestId('wallpaper-tile');
    await expect(tiles).toHaveCount(3);
    const read = () =>
      tiles.evaluateAll((all) => {
        const first = all[0]?.getBoundingClientRect();
        return {
          // How many share the first row, and the room each name has.
          perRow: all.filter((t) => Math.abs(t.getBoundingClientRect().top - (first?.top ?? 0)) < 1).length,
          name: all.map(
            (t) => t.querySelector('[title]:not([data-testid])')?.getBoundingClientRect().width ?? 0,
          ),
        };
      });
    // The least window: its left column is narrower than 15rem.
    await sizeTo(app, win, SIZES[0]);
    const narrow = await read();
    expect(narrow.perRow).toBe(2);
    for (const w of narrow.name) expect(w).toBeGreaterThanOrEqual(80);
    await sizeTo(app, win, SIZES[1]);
    expect((await read()).perRow).toBe(3);
  } finally {
    await app.close();
  }
});
