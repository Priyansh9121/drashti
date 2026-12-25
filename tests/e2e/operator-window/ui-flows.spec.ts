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
} from '../helpers/helpers';
import { expectFits } from '../helpers/seeing/fit';
import { importItem } from '../helpers/shows/import-details';
import { chooseInPanel, ENGLISH, openPanel, writeFlows } from '../sabha-flow/sabha-flow';
import { makeTestImage } from '../helpers/shows/test-media';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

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

/** wordsBox of what `loc` finds, worked out in its page. */
const boxOf = (loc: Locator) => loc.evaluate(wordsBox);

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
    // The Calendar opens from the date: alpha.29's top bar Calendar button (badcdf7ba; ui29 CHANGES-29.md Layout §3,
    // "The date is the Calendar button"). The open library's heading has its own too, so the window has two.
    await win.getByTestId('app-header').getByTestId('today-calendar').click();
    const dialog = win.getByTestId('calendar-dialog');
    await expect(dialog.getByTestId('calendar-row')).toHaveCount(1);
    for (const s of SIZES) {
      await sizeTo(app, win, s);
      const table = dialog.getByTestId('calendar-table');
      const heads = table.locator('thead th');
      const cells = table.locator('tbody tr').first().locator('td');
      const edges: ({ left: number; right: number } | null)[] = [];
      for (const i of [0, 1, 2]) {
        const h = await boxOf(heads.nth(i));
        const c = await boxOf(cells.nth(i));
        edges.push(h && c ? { left: h.left - c.left, right: h.right - c.right } : null);
      }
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
      const radio = label.querySelector('input')?.getBoundingClientRect();
      const words = [...label.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      const range = document.createRange();
      if (words) range.selectNodeContents(words);
      // The first line's glyph box: it sits in the middle of its line (the half-leading even above and below).
      const first = words ? [...range.getClientRects()].find((r) => r.height > 0.5) : undefined;
      return {
        height: label.getBoundingClientRect().height,
        off: radio && first ? radio.top + radio.height / 2 - (first.top + first.height / 2) : NaN,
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
    // The menu opens it at Screens; Back shows its Welcome.
    await expect(wizard.getByTestId('setup-step')).toHaveText('Screens');
    await wizard.getByRole('button', { name: 'Back', exact: true }).click();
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
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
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
        by = `${up.tagName.toLowerCase()}.${(up.getAttribute('class') ?? '').slice(0, 60)}`;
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

interface Edges {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

test('Set Up Screens keeps one height from step to step: its Back and its Start, Done, Next or Finish stay put, and a long step scrolls inside it with nothing cut (1024 × 645 and 1920 × 1080)', async () => {
  // alpha.27 A (ui-flows12): centred at each step's own height, its buttons moved up to 116 px from one step to the next
  // at 1024 × 645 (Next at 449, 500, 492, 563, then Finish at 447), so a second click of Next landed on the step.
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await chooseMenuItem(app, 'set-up-screens');
    const wizard = win.getByTestId('setup-wizard');
    const step = wizard.getByTestId('setup-step');
    await expect(step).toHaveText('Screens');
    const STEPS = ['Welcome', 'Screens', 'Sound', 'Stream', 'Finish'];
    let at = 1;
    const measure = () =>
      wizard.evaluate((w) => {
        const edges = (el: Element | null | undefined): Edges | null => {
          const b = el?.getBoundingClientRect();
          return b ? { top: b.top, bottom: b.bottom, left: b.left, right: b.right } : null;
        };
        const footer = w.querySelector('footer');
        const buttons = [...(footer?.querySelectorAll('button') ?? [])];
        const body = footer?.previousElementSibling ?? null;
        return {
          window: window.innerHeight,
          dialog: edges(w),
          footer: edges(footer),
          last: edges(buttons.at(-1)),
          back: edges(buttons.find((b) => b.textContent.trim() === 'Back')),
          body: edges(body),
          scrolls: body ? getComputedStyle(body).overflowY : '',
          // Its last line, with the body scrolled to its end: inside the body, not under the footer.
          end: body
            ? (() => {
                body.scrollTop = body.scrollHeight;
                const last = [...body.querySelectorAll('*')]
                  .filter((e) => e.getClientRects().length > 0)
                  .at(-1);
                return last ? last.getBoundingClientRect().bottom : NaN;
              })()
            : NaN,
        };
      });
    const off = (a: Edges | null, b: Edges | null) =>
      a && b
        ? Math.max(
            Math.abs(a.top - b.top),
            Math.abs(a.bottom - b.bottom),
            Math.abs(a.left - b.left),
            Math.abs(a.right - b.right),
          )
        : 99;
    for (const s of SIZES) {
      await sizeTo(app, win, s);
      // From its Welcome.
      for (; at > 0; at--) {
        await wizard.getByRole('button', { name: 'Back', exact: true }).click();
        await expect(step).toHaveText(STEPS[at - 1] ?? '');
      }
      let first: Awaited<ReturnType<typeof measure>> | null = null;
      let back: Edges | null = null;
      for (const [i, name] of STEPS.entries()) {
        const where = `${name} at ${String(s.width)}`;
        await expect(step).toHaveText(name);
        if (!first) {
          // Arrived (its rise over): two reads alike.
          await expect
            .poll(async () => off((await measure()).dialog, (await measure()).dialog))
            .toBeLessThanOrEqual(0.5);
          first = await measure();
        }
        const ref = first;
        await expect
          .poll(async () => off((await measure()).dialog, ref.dialog), `the dialog, ${where}`)
          .toBeLessThanOrEqual(0.5);
        const got = await measure();
        expect(off(got.footer, ref.footer), `its footer, ${where}`).toBeLessThanOrEqual(0.5);
        // Its last button (Start, Done, Next, Finish: their words' widths differ) on one line, ending at one place.
        const last = got.last && ref.last ? { ...got.last, left: ref.last.left } : null;
        expect(off(last, ref.last), `its Start, Done, Next or Finish, ${where}`).toBeLessThanOrEqual(0.5);
        if (i > 0) {
          back ??= got.back;
          expect(off(got.back, back), `its Back, ${where}`).toBeLessThanOrEqual(0.5);
        }
        // All of it in the window; a long step scrolls in its body, its last line above the footer.
        expect(got.dialog?.top ?? -1, `its top in the window, ${where}`).toBeGreaterThanOrEqual(0);
        expect(got.dialog?.bottom ?? 1e9, `its foot in the window, ${where}`).toBeLessThanOrEqual(got.window);
        expect(got.scrolls, `its body scrolls, ${where}`).toBe('auto');
        expect(got.end, `its last line inside its body, ${where}`).toBeLessThanOrEqual(
          (got.body?.bottom ?? 0) + 0.5,
        );
        await expectFits(wizard, `Set Up Screens, ${where}`);
        if (i < STEPS.length - 1) {
          await wizard.getByTestId('setup-next').click();
          at = i + 1;
        }
      }
    }
  } finally {
    await app.close();
  }
});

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
    // alpha.29 (781956238, 33ed72189; ui29 CHANGES-29.md Layout §5, design-zones/BUILD-SPEC.md §1b): the wallpapers are
    // chosen in the picker the Wallpaper row's ▾ opens, alpha.28's panel (its Import… and its tiles) inside it.
    await win.getByTestId('wallpaper-choose').click();
    const picker = win.getByTestId('wallpaper-picker');
    await expect(picker).toBeVisible();
    const wallpapers = picker.getByTestId('wallpapers');
    const tile = wallpapers.getByTestId('wallpaper-tile').first();
    await expect(wallpapers.getByTestId('wallpaper-tile')).toHaveCount(2);
    for (const s of SIZES) {
      await sizeTo(app, win, s);
      await expect(picker).toBeVisible();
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
      await win.evaluate(() => document.fonts.ready);
      const got = await win.evaluate(() => {
        const heading = (id: string) => {
          const el = document.getElementById(id);
          if (!el) throw new Error(`Missing heading: ${id}`);
          const r = el.getBoundingClientRect();
          if (!el.isConnected || r.width <= 0 || r.height <= 0) throw new Error(`Undrawn heading: ${id}`);
          const style = getComputedStyle(el);
          return {
            middle: (r.top + r.bottom) / 2,
            size: style.fontSize,
          };
        };
        const slides = heading('practice-slides');
        return {
          slides: slides.middle,
          keys: heading('practice-keys').middle,
          live: heading('live-preview-title').middle,
          size: slides.size,
        };
      });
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

test('the Sabha flow: the read list’s rows, the PDF’s title, Add item and the total on the space’s 6 px line', async () => {
  const { english } = await writeFlows({ english: ENGLISH });
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, ENGLISH.fileName);
    await expect(panel.getByTestId('flow-row')).toHaveCount(5, { timeout: 30_000 });
    await expect(panel.getByTestId('flow-total')).toBeVisible();
    // Both rows' layouts (a-flowrows): the ⋯ at 1024 and at 1920 as it opens (the list under 20rem), and the three with
    // the playlists' column at its most (520 px), last, as it is kept.
    const CASES = [
      { s: SIZES[0], most: false },
      { s: SIZES[1], most: false },
      { s: SIZES[1], most: true },
    ] as const;
    for (const { s, most } of CASES) {
      await sizeTo(app, win, s);
      if (most) await playlistsColumn(win, 'End');
      const got = await panel.evaluate((space) => {
        const at = space.getBoundingClientRect().left;
        const left = (el: Element | null | undefined) => (el ? el.getBoundingClientRect().left - at : NaN);
        const list = space.querySelector('[data-testid="flow-read-list"]');
        const scroller = list?.parentElement;
        const right = (sel: string) => space.querySelector(sel)?.getBoundingClientRect().right ?? NaN;
        // The first row's last button laid out: Remove, or the ⋯ that folds the three in a narrow list.
        const ends = [...(list?.querySelector('li')?.querySelectorAll('button') ?? [])].filter(
          (b) => b.getAttribute('data-testid') !== 'flow-row' && b.getClientRects().length > 0,
        );
        return {
          at,
          line: {
            heading: left(space.querySelector('header svg')),
            file: left(space.querySelector('[data-testid="flow-file"]')?.parentElement?.querySelector('svg')),
            back: left(space.querySelector('[data-testid="flow-back-button"]')),
            tab: left(space.querySelector('[role="tab"]')),
          },
          rows: [...space.querySelectorAll('[data-testid="flow-row"]')].map((r) => left(r)),
          add: left(space.querySelector('[data-testid="flow-add-item"]')),
          // The rows' last button ends under Remove (the list's own scrollbar, where it shows, taken in).
          rowEnd:
            (ends.at(-1)?.getBoundingClientRect().right ?? NaN) +
            (scroller ? scroller.offsetWidth - scroller.clientWidth : 0),
          removeEnd: right('[data-testid="flow-remove"]'),
        };
      });
      const title = (await boxOf(panel.getByTestId('flow-read-list').locator('p').first()))?.left ?? NaN;
      const total = (await boxOf(panel.getByTestId('flow-total')))?.left ?? NaN;
      const at = `at ${String(s.width)}${most ? ', the playlists’ column at its most' : ''}`;
      // The owner's responsive room revision moves the strip to12/16px; A2's6px body stays unchanged.
      // Keep the original exact alignment, row count, title, total and Remove-end checks.
      const stripInset = s.width < 1200 || s.height < 780 ? 12 : 16;
      expect(Math.abs(got.line.heading - stripInset), `the heading's icon ${at}`).toBeLessThanOrEqual(0.5);
      const line = got.line.file;
      expect(Math.abs(line - 6), `the space's body line (the file's icon) ${at}`).toBeLessThanOrEqual(0.5);
      for (const name of ['back', 'tab'] as const)
        expect(Math.abs(got.line[name] - line), `${name} ${at}`).toBeLessThanOrEqual(0.5);
      expect(got.rows).toHaveLength(5);
      for (const x of got.rows) expect(Math.abs(x - line), `a row's box ${at}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(title - got.at - line), `the PDF's title ${at}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(got.add - line), `Add item ${at}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(total - got.at - line), `the total ${at}`).toBeLessThanOrEqual(0.5);
      expect(
        Math.abs(got.rowEnd - got.removeEnd),
        `a row's Remove under the flow's Remove ${at}`,
      ).toBeLessThanOrEqual(0.5);
    }
  } finally {
    await app.close();
  }
});

test('the Sabha flow: a row’s Edit, Add item below and Remove (or its ⋯), and a video’s mark, on the middle of its first line', async () => {
  const { english } = await writeFlows({ english: ENGLISH });
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, ENGLISH.fileName);
    await expect(panel.getByTestId('flow-row')).toHaveCount(5, { timeout: 30_000 });
    // The ⋯ under 20rem (a-flowrows): at 1024 and at 1920 as it opens (the playlists' first width, 300 px: the list
    // ~272 px); the three with the playlists' column at its most (520 px: the list ~490 px), last, as it is kept.
    const CASES = [
      { s: SIZES[0], most: false },
      { s: SIZES[1], most: false },
      { s: SIZES[1], most: true },
    ] as const;
    for (const { s, most } of CASES) {
      await sizeTo(app, win, s);
      if (most) await playlistsColumn(win, 'End');
      const rows = await panel.getByTestId('flow-read-list').evaluate((list) =>
        [...list.querySelectorAll('li')].map((li) => {
          const row = li.querySelector('[data-testid="flow-row"]');
          if (!row) return { buttons: [], names: [], video: null };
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
          // The buttons laid out: the three where the list is wide, the ⋯ alone where it is narrow.
          const shown = ['flow-row-edit', 'flow-row-add', 'flow-row-remove', 'flow-row-more']
            .map((id) => li.querySelector(`[data-testid="${id}"]`))
            .filter((b) => b !== null && b.getClientRects().length > 0);
          return {
            buttons: shown.map((b) => off(b)),
            names: shown.map((b) => b?.getAttribute('data-testid')),
            video: off(row.querySelector('svg')),
          };
        }),
      );
      const at = `at ${String(s.width)}${most ? ', the playlists’ column at its most' : ''}`;
      expect(rows).toHaveLength(5);
      for (const [i, row] of rows.entries()) {
        expect(row.names, `row ${String(i)}'s buttons ${at}`).toEqual(
          most ? ['flow-row-edit', 'flow-row-add', 'flow-row-remove'] : ['flow-row-more'],
        );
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
 * The playlists' column (with the Sabha flow's space over it) at its least or its most, by its splitter's keys (as
 * sabha-flow-now-next.spec.ts's); the keyboard then leaves it.
 */
async function playlistsColumn(win: Page, key: 'Home' | 'End'): Promise<void> {
  const splitter = win.getByRole('separator', { name: 'Resize the playlists', exact: true });
  await splitter.focus();
  await splitter.press(key);
  await win.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });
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

/** Each word of these rows that breaks inside itself (one word on two lines: break-words' last resort). */
function wordsBroken(rows: Element[]): string[] {
  const broken: string[] = [];
  for (const row of rows) {
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent ?? '';
      if (!text.trim() || n.parentElement?.closest('.sr-only')) continue;
      for (const m of text.matchAll(/\S+/gu)) {
        const range = document.createRange();
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        const tops = new Set(
          [...range.getClientRects()].filter((r) => r.width > 0.5).map((r) => Math.round(r.top)),
        );
        if (tops.size > 1) broken.push(m[0]);
      }
    }
  }
  return broken;
}

test('the Sabha flow: in a narrow list a row’s Edit, Add item below and Remove fold into one ⋯, so its words break only between words; its menu, F2, Delete and Shift+F10 as before; at 1920 as it opens (under 20rem) the ⋯ and its menu; with the playlists’ column at its most, the three', async () => {
  const { english } = await writeFlows({ english: ENGLISH });
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, ENGLISH.fileName);
    const rows = panel.getByTestId('flow-row');
    await expect(rows).toHaveCount(5, { timeout: 30_000 });
    const laidOut = (id: string) =>
      panel.getByTestId(id).evaluateAll((all) => all.filter((b) => b.getClientRects().length > 0).length);
    const dialog = win.getByTestId('flow-item-dialog');
    const cancel = async () => {
      await dialog.getByTestId('flow-item-cancel').click();
      await expect(dialog).toHaveCount(0);
    };
    const THREE = ['flow-row-edit', 'flow-row-add', 'flow-row-remove'];

    // 1920 × 1080 as it opens (the playlists' first width, 300 px: the list ~272 px, under 20rem, a-flowrows): the ⋯
    // alone on each row, its words whole; its menu's Edit…, Add item below… and Remove do as the three did.
    await sizeTo(app, win, SIZES[1]);
    expect(await laidOut('flow-row-more'), 'the ⋯ at 1920').toBe(5);
    for (const id of THREE) expect(await laidOut(id), `${id} at 1920`).toBe(0);
    expect(await rows.evaluateAll(wordsBroken), 'words broken at 1920').toEqual([]);
    const moreButtons = panel.getByTestId('flow-row-more');
    const menuOf = (no: string) => win.getByRole('menu', { name: `Item ${no}`, exact: true });
    await rows.nth(2).hover();
    await moreButtons.nth(2).click();
    const items1920 = menuOf('3').getByRole('menuitem');
    await expect(items1920).toHaveCount(4);
    for (const [k, name] of ['Edit…', 'Add item above…', 'Add item below…', 'Remove'].entries())
      await expect(items1920.nth(k)).toContainText(name);
    await menuOf('3').getByRole('menuitem', { name: 'Edit…' }).click();
    await expect(dialog.getByTestId('flow-item-no')).toHaveValue('3');
    await cancel();
    await rows.nth(1).hover();
    await moreButtons.nth(1).click();
    await menuOf('2').getByRole('menuitem', { name: 'Add item below…' }).click();
    await expect(dialog.getByTestId('flow-item-no')).toHaveValue('2a');
    await cancel();
    await expect(rows).toHaveCount(5);
    await rows.nth(4).hover();
    await moreButtons.nth(4).click();
    await menuOf('5').getByRole('menuitem', { name: 'Remove' }).click();
    await expect(rows).toHaveCount(4);
    await win.getByTestId('undo-removal').getByRole('button').click();
    await expect(rows).toHaveCount(5);

    // 1024 × 645 (the playlists' least, 220 px): the ⋯ alone on each row, and every word whole on its line.
    await sizeTo(app, win, SIZES[0]);
    expect(await laidOut('flow-row-more'), 'the ⋯ at 1024').toBe(5);
    for (const id of THREE) expect(await laidOut(id), `${id} at 1024`).toBe(0);
    expect(await rows.evaluateAll(wordsBroken), 'words broken at 1024').toEqual([]);
    const more = panel.getByTestId('flow-row-more');
    // The three's Tab rules: shown and a Tab stop on the row with the keyboard only, straight after the row.
    await rows.nth(2).focus();
    await expect(more.nth(2)).toBeVisible();
    // Named for its item, saying it opens a menu; a 28 px target, as the three are.
    await expect(more.nth(2)).toHaveAccessibleName('Actions for item 3');
    await expect(more.nth(2)).toHaveAttribute('aria-haspopup', 'menu');
    const box = await more.nth(2).boundingBox();
    expect(Math.abs((box?.width ?? 0) - 28), 'the ⋯ is 28 px wide').toBeLessThanOrEqual(0.5);
    expect(Math.abs((box?.height ?? 0) - 28), 'the ⋯ is 28 px tall').toBeLessThanOrEqual(0.5);
    await expect(more.nth(2)).toHaveAttribute('tabindex', '0');
    await expect(more.nth(1)).toHaveAttribute('tabindex', '-1');
    await win.keyboard.press('Tab');
    await expect(more.nth(2)).toBeFocused();
    await expect(more.nth(2)).toBeVisible();
    // Its menu: the row's four, as a right-click's; Escape gives the keyboard back to the ⋯.
    await win.keyboard.press('Enter');
    const menu = win.getByRole('menu', { name: 'Item 3', exact: true });
    const items = menu.getByRole('menuitem');
    await expect(items).toHaveCount(4);
    for (const [k, name] of ['Edit…', 'Add item above…', 'Add item below…', 'Remove'].entries())
      await expect(items.nth(k)).toContainText(name);
    await win.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(more.nth(2)).toBeFocused();
    // By the mouse: its Edit… edits that item.
    await more.nth(2).click();
    await menu.getByRole('menuitem', { name: 'Edit…' }).click();
    await expect(dialog.getByTestId('flow-item-no')).toHaveValue('3');
    await cancel();

    // The row's own keys, as before: F2 edits it, Shift+F10 opens the same menu, Delete removes it (Undo puts it back).
    await rows.nth(1).focus();
    await win.keyboard.press('F2');
    await expect(dialog.getByTestId('flow-item-no')).toHaveValue('2');
    await cancel();
    await rows.nth(1).focus();
    await win.keyboard.press('Shift+F10');
    const menu2 = win.getByRole('menu', { name: 'Item 2', exact: true });
    await expect(menu2.getByRole('menuitem')).toHaveCount(4);
    await win.keyboard.press('Escape');
    await expect(menu2).toHaveCount(0);
    await expect(rows.nth(1)).toBeFocused();
    await rows.nth(4).focus();
    await win.keyboard.press('Delete');
    await expect(rows).toHaveCount(4);
    await win.getByTestId('undo-removal').getByRole('button').click();
    await expect(rows).toHaveCount(5);

    // Wide (1920 × 1080, the playlists' column at its most, 520 px: the list ~490 px, from 20rem): the three on each
    // row, no ⋯; the pencil edits.
    await sizeTo(app, win, SIZES[1]);
    await playlistsColumn(win, 'End');
    for (const id of THREE) expect(await laidOut(id), `${id} at 1920, the column at its most`).toBe(5);
    expect(await laidOut('flow-row-more'), 'the ⋯ at 1920, the column at its most').toBe(0);
    expect(await rows.evaluateAll(wordsBroken), 'words broken at 1920, the column at its most').toEqual([]);
    await rows.nth(2).hover();
    await panel.getByTestId('flow-row-edit').nth(2).click();
    await expect(dialog.getByTestId('flow-item-no')).toHaveValue('3');
    await cancel();
    // Its + adds below it (numbered "2a" to begin with; Cancel adds nothing), its trash removes it (Undo puts it back).
    await rows.nth(1).hover();
    await panel.getByTestId('flow-row-add').nth(1).click();
    await expect(dialog.getByTestId('flow-item-no')).toHaveValue('2a');
    await cancel();
    await expect(rows).toHaveCount(5);
    await rows.nth(4).hover();
    await panel.getByTestId('flow-row-remove').nth(4).click();
    await expect(rows).toHaveCount(4);
    await win.getByTestId('undo-removal').getByRole('button').click();
    await expect(rows).toHaveCount(5);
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
      if (!dot || !last) alone.push(`a dot in "${root.textContent}" has no box`);
      else if (dot.top - last.top > dot.height / 2)
        alone.push(`"${root.textContent.replace(/\s+/gu, ' ')}" starts a line with its dot`);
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
    // Now on item 2, so Next up is item 3 ("3 · Talk · Flowcheck words three · 10 min · Presenter B"), which wrapped
    // as "· 10 min · Presenter B" in a 1024-wide window.
    await panel.getByTestId('flow-row').nth(1).click();
    await expect(panel.getByTestId('flow-next')).toContainText('Talk');
    const lines = panel.locator(
      '[data-testid="flow-now"], [data-testid="flow-next"], [data-testid="flow-row"]',
    );
    // The read list: Now's 2 dots (its number, program and details), Next up's 4 and the rows' 20; the PDF page: Now's
    // and Next up's.
    for (const [tab, least] of [
      ['Read list', 26],
      ['PDF page', 6],
    ] as const) {
      await panel.getByRole('tab', { name: tab }).click();
      for (const s of SIZES) {
        await sizeTo(app, win, s);
        const got = await lines.evaluateAll(dotsStartingLines);
        const at = `in ${tab} at ${String(s.width)}`;
        expect(got.dots, `the dots found ${at}`).toBeGreaterThanOrEqual(least);
        // At the least width lines wrap, the case this pins.
        if (s.width === 1024) expect(got.wrapped, `lines that wrap ${at}`).toBeGreaterThan(0);
        expect(got.alone, at).toEqual([]);
      }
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
      const ps = welcome.locator('p');
      const lines: number[] = [];
      for (let i = 0; i < (await ps.count()); i++)
        lines.push(await ps.nth(i).evaluate(linesOf, 'Set Up Screens…'));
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
        // Measure each word's line: how many words sit on the last one (the paragraph is one text).
        let onLast = 0;
        let from = 0;
        const text = p.textContent;
        const node = p.firstChild;
        for (const w of words) {
          if (!node) break;
          const at = text.indexOf(w, from);
          from = at + w.length;
          const r = document.createRange();
          r.setStart(node, at);
          r.setEnd(node, at + w.length);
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

/** Each wallpaper: its box, its picture's, its name's (and whether its words are cut), its tick's and its count's. */
function wallpaperParts(tiles: Element[]) {
  const box = (el: Element | null) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  };
  return tiles.map((t) => {
    const name = t.querySelector<HTMLElement>('span[title]');
    return {
      name: name?.title ?? '',
      own: box(t),
      picture: box(t.querySelector('[data-wallpaper-picture]')),
      words: box(name),
      cut: name ? name.scrollWidth > name.clientWidth + 1 : true,
      tick: box(t.querySelector('[data-testid="wallpaper-chosen"]')),
      count: box(t.querySelector('[data-testid="wallpaper-count"]')),
    };
  });
}

test('the wallpapers at 1024 × 645: each a short row, its whole name beside a small picture with its tick and count, the playlists keeping their room; tiles again from 1280 × 720', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // wallpapers.spec's three names (its :215 keeps the playlists' 180 px with them), one of two pictures and one chosen.
    const dir = mkdtempSync(join(tmpdir(), 'drashti-ui-flows-'));
    const files: string[] = [];
    for (const [name, color] of [
      ['Placeholder darshan blue', '#1e3a8a'],
      ['Placeholder darshan green', '#14532d'],
      ['Placeholder sunrise.jpg', '#7c2d12'],
      ['Placeholder blue again', '#1d4ed8'],
    ] as const)
      files.push(await makeTestImage(win, join(dir, `${name}.png`), { width: 320, height: 180, color }));
    const ids = await importAndGetIds(win, files);
    await win.evaluate(async (list) => {
      const d = (globalThis as PageGlobals).drashti;
      const made: string[] = [];
      for (const id of list.slice(0, 3)) {
        const added = await d.wallpapers.add([id], null);
        if (!added.ok) throw new Error(added.message);
        made.push(added.ids[0] ?? '');
      }
      const into = await d.wallpapers.add([list[3] ?? ''], made[0] ?? '');
      if (!into.ok) throw new Error(into.message);
      const chosen = await d.wallpapers.choose(made[1] ?? '');
      if (!chosen.ok) throw new Error(chosen.message);
    }, ids);
    // alpha.29 (781956238 "Build list columns and the approved wallpaper picker", 33ed72189; CHANGES-29.md Layout §5;
    // BUILD-SPEC.md §1b; the lead's Wallpaper picker ruling): the Wallpapers panel is drawn in the picker the Wallpaper
    // row's ▾ opens over the list column's foot, as wide as the column less 12 px (wallpaper-picker.ts), so its own
    // 15rem rule (WallpapersPanel.tsx) still gives short rows at 1024 and tiles from 1280. It is opened (again, where a
    // new size shut it) before each read; every check on the tiles is as it was.
    const picker = win.getByTestId('wallpaper-picker');
    const openPicker = async () => {
      if ((await picker.count()) === 0)
        await win.locator('[data-arrangement-slot="wallpaper"]').getByTestId('wallpaper-choose').click();
      await expect(picker).toBeVisible();
    };
    await openPicker();
    const section = picker.getByTestId('wallpapers');
    const tiles = section.getByTestId('wallpaper-tile');
    await expect(tiles).toHaveCount(3);
    // In the picker its count carries its word (781956238, WallpapersPanel.tsx; wallpaper-picker-parity.test.tsx).
    await expect(
      tiles.filter({ hasText: 'Placeholder darshan blue' }).getByTestId('wallpaper-count'),
    ).toHaveText('2 pictures');
    await expect(tiles.filter({ hasText: 'Placeholder darshan green' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    /*
     * Each wallpaper a tile, each apart, its picture over its whole name, its tick and count on its picture's corners,
     * by the picker's own rules (781956238), read from its width (the column's is the lead's to re-measure):
     * - two tiles to a row, three from a 270 px picker (wallpaper-picker.css);
     * - the tick is the "In use" badge, 3 px inside the chosen picture's 2 px frame (.wallpaper-picker-badge): 5 px in;
     * - the count is 1 px inside the picture's 1 px frame, 2 px from a 15rem panel (WallpapersPanel.tsx): 2 or 3 px in.
     */
    const expectTiles = async () => {
      const perRow = (await picker.evaluate((el) => el.clientWidth)) >= 270 ? 3 : 2;
      const countIn = (await section.evaluate((el) => el.clientWidth)) >= 240 ? 3 : 2;
      // Each tile on its row's line: the first of a row starts it, the others share its top.
      await expect
        .poll(async () => {
          const tops = (await tiles.evaluateAll(wallpaperParts)).map((t) => Math.round(t.own?.top ?? 0));
          return tops.map((top, i) =>
            i % perRow === 0 ? 'row' : top === tops[i - (i % perRow)] ? 'same' : `off ${String(top)}`,
          );
        })
        .toEqual([0, 1, 2].map((i) => (i % perRow === 0 ? 'row' : 'same')));
      const all = await tiles.evaluateAll(wallpaperParts);
      for (const [i, t] of all.entries()) {
        const own = t.own;
        const picture = t.picture;
        const words = t.words;
        if (!own || !picture || !words) throw new Error(`${t.name}'s tile: no picture or name`);
        expect(words.top, `${t.name}'s tile: its name under its picture`).toBeGreaterThanOrEqual(
          picture.bottom,
        );
        expect(picture.width, `${t.name}'s tile: its picture the tile's width`).toBeGreaterThan(40);
        if (t.tick) {
          expect(t.tick.left - picture.left, `${t.name}'s tick on its picture's corner`).toBeCloseTo(5, 0);
          expect(t.tick.top - picture.top, `${t.name}'s tick on its picture's corner`).toBeCloseTo(5, 0);
        }
        if (t.count) {
          expect(picture.right - t.count.right, `${t.name}'s count on its picture's corner`).toBeCloseTo(
            countIn,
            0,
          );
          expect(picture.bottom - t.count.bottom, `${t.name}'s count on its picture's corner`).toBeCloseTo(
            countIn,
            0,
          );
        }
        if (i % perRow > 0)
          expect(own.left, `${t.name}'s tile: apart from the one before it`).toBeGreaterThanOrEqual(
            all[i - 1]?.own?.right ?? 0,
          );
        else if (i > 0)
          expect(own.top, `${t.name}'s tile: a row of its own, under the row before`).toBeGreaterThanOrEqual(
            Math.max(...all.slice(i - perRow, i).map((before) => before.own?.bottom ?? 0)),
          );
      }
    };

    /*
     * CI's window. alpha.28's left column was narrower than 15rem here, so the panel drew short rows. The picker over
     * the column (781956238) draws its own grid of tiles here (ui29-wallpaper-picker-parity.spec reads a tile's corner
     * marks at 1024 x 645). So the short-row checks (a 32 x 18 picture, the name beside it, one 24 px line) are
     * retired, naming 781956238. The tile checks hold here as at 1280, with each tile apart in its row and each row
     * under the one before. No name is cut, as before.
     */
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await openPicker();
    await expect
      .poll(async () => (await tiles.evaluateAll(wallpaperParts)).map((t) => t.cut))
      .toEqual([false, false, false]);
    const rows = await tiles.evaluateAll(wallpaperParts);
    expect(rows.map((r) => r.name)).toEqual([
      'Placeholder darshan blue',
      'Placeholder darshan green',
      'Placeholder sunrise.jpg',
    ]);
    await expectTiles();
    expect(rows[0]?.count, 'the blue one’s count').not.toBeNull();
    expect(rows[1]?.tick, 'the green one’s tick').not.toBeNull();
    // Retired, a lead-approved supersede (16 Dec): the playlists' 180 px beside the wallpapers' 141 in the column they
    // shared (wallpapers.spec:215) has no equivalent, the panel being in the picker over the column, not in it
    // (781956238). Its own room stays: all three in sight in the picker, none scrolled away, and the panel whole there.
    const allInSight = await section.evaluate((el) => {
      const list = el.querySelector('ul');
      return list ? list.scrollHeight <= list.clientHeight + 1 : false;
    });
    expect(allInSight, 'all three in sight, none scrolled away').toBe(true);
    await expectFits(section, 'the wallpapers, three tiles two to a row, in CI’s window');

    // Wide: the tiles again, each picture over its name, the tick and the count on its corners.
    await sizeTo(app, win, { width: 1280, height: 720 });
    await openPicker();
    await expectTiles();
  } finally {
    await app.close();
  }
});
