import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { NETWORK_ENV, networkOn } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady, relaunchApp } from '../helpers/helpers';
import type { PageGlobals } from '../helpers/helpers';
import {
  chooseInPanel,
  ENGLISH,
  expectNowNext,
  flowState,
  itemOf,
  lineOf,
  nextOf,
  nowOf,
  openPanel,
  phoneOnShow,
  rowAction,
  seen,
  seenAll,
  writeFlows,
} from './sabha-flow';

/*
 * Changing the Sabha flow's list in the operator window (alpha.27, flowedit10; the owner, 9 Dec: "in sabha flow, i can
 * edit, remove or add new stuff in the list (not in pdf off course)"): a row's Edit (its pencil), Add item below (+)
 * and Remove (its trash; in a narrow list, as on CI's 1024 × 645, the same from its ⋯ menu), its right-click menu's
 * Add item above…, Delete on a row from the keyboard, and Undo; Now
 * staying on its item; Now and Next up showing an edited item's new words on the panel and a paired phone together;
 * the PDF's page as it was; all of it kept across a restart; Replace… reading the new PDF afresh. Main's store is
 * unit-tested (sabha-flow-edit.test.ts). Placeholder PDFs only.
 */

const rowsOf = (panel: Locator) => seenAll(panel.getByTestId('flow-row'));

/** The flow's items as Main keeps them: each one's number and cells. */
const keptItems = (win: Page) =>
  win.evaluate(async () => {
    const { flow } = await (globalThis as PageGlobals).drashti.flow.get();
    return flow ? { items: flow.items.map((i) => [i.no, ...i.cells]), edits: flow.edits ?? 0 } : null;
  });

/** The size of the flow's first page as Main gives it (its PNG's bytes). */
const pageBytes = (win: Page) =>
  win.evaluate(async () => {
    const g = globalThis as PageGlobals;
    const { flow } = await g.drashti.flow.get();
    return flow ? ((await g.drashti.flow.page(flow.id, 0))?.length ?? 0) : -1;
  });

/** The item dialog: its fields filled as given (null: left as it is), then Save (or Add). */
async function fillItem(win: Page, no: string | null, cells: (string | null)[]): Promise<void> {
  const dialog = win.getByTestId('flow-item-dialog');
  await expect(dialog).toBeVisible();
  if (no !== null) await dialog.getByTestId('flow-item-no').fill(no);
  const fields = dialog.getByTestId('flow-item-cell');
  for (const [i, text] of cells.entries()) if (text !== null) await fields.nth(i).fill(text);
  await dialog.getByTestId('flow-item-save').click();
  await expect(dialog).toHaveCount(0);
}

test('Sabha flow: the operator edits, adds and removes items in the list (with Undo), seen on a paired phone at once; kept across a restart; Replace starts afresh', async () => {
  test.setTimeout(240_000);
  const { english } = await writeFlows({ english: ENGLISH });
  const { app, userData } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const { base } = await networkOn(win);
  const phone = await phoneOnShow(win, base, 'chromium', 'Placeholder phone');
  const onPhone = phone.page.getByTestId('remote-flow');
  try {
    await phone.page.setViewportSize({ width: 390, height: 844 });
    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, ENGLISH.fileName);
    const rows = panel.getByTestId('flow-row');
    await expect(rows).toHaveCount(5, { timeout: 30_000 });
    const pageBefore = await pageBytes(win);
    expect(pageBefore).toBeGreaterThan(0);

    // Now on item 2.
    await rows.nth(1).click();
    await expectNowNext(panel, onPhone, nowOf(itemOf(ENGLISH, 1)), nextOf(itemOf(ENGLISH, 2)));

    // Edit item 3 (Next up) with its pencil (or its ⋯'s Edit…): its new words in Next up on the panel and the phone
    // together.
    await rowAction(win, panel, 2, 'edit');
    const dialog = win.getByTestId('flow-item-dialog');
    await expect(dialog.getByTestId('flow-item-no')).toHaveValue('3');
    await expect(dialog.getByTestId('flow-item-cell')).toHaveCount(4);
    await expect(dialog.getByTestId('flow-item-cell').nth(1)).toHaveValue('Flowcheck words three');
    const edited = ['3', 'Talk', 'Flowcheck words changed', '10 min', 'Presenter B'];
    await fillItem(win, null, [null, 'Flowcheck words changed']);
    await expect.poll(() => seen(rows.nth(2))).toBe(lineOf(edited));
    await expectNowNext(panel, onPhone, nowOf(itemOf(ENGLISH, 1)), nextOf(edited));

    // Edit the Now item: its new words in Now on both together.
    await rows.nth(1).focus();
    await win.keyboard.press('F2');
    await expect(dialog.getByTestId('flow-item-no')).toHaveValue('2');
    const nowEdited = ['2', 'Video', 'Flowcheck clip changed', '10 min', 'Presenter B'];
    await fillItem(win, null, [null, 'Flowcheck clip changed']);
    await expectNowNext(panel, onPhone, nowOf(nowEdited), nextOf(edited));

    // Add an item below item 1 with its + (or its ⋯'s Add item below…): numbered "1a" to begin with; Now stays on
    // item 2.
    await rowAction(win, panel, 0, 'add');
    await expect(dialog.getByTestId('flow-item-no')).toHaveValue('1a');
    await fillItem(win, null, ['Welcome', 'Flowcheck words added', '2 min', 'Presenter A']);
    const added = ['1a', 'Welcome', 'Flowcheck words added', '2 min', 'Presenter A'];
    await expect
      .poll(() => rowsOf(panel))
      .toEqual([
        lineOf(itemOf(ENGLISH, 0)),
        lineOf(added),
        lineOf(nowEdited),
        lineOf(edited),
        lineOf(itemOf(ENGLISH, 3)),
        lineOf(itemOf(ENGLISH, 4)),
      ]);
    await expectNowNext(panel, onPhone, nowOf(nowEdited), nextOf(edited));
    await expect.poll(async () => (await flowState(win))?.now).toBe(2);

    // Delete on a row (the keyboard): it goes, no question; the keyboard stays in the list; Undo puts it back.
    await rows.nth(4).focus();
    await win.keyboard.press('Delete');
    await expect(rows).toHaveCount(5);
    await expect.poll(() => seen(rows.nth(4))).toBe(lineOf(itemOf(ENGLISH, 4)));
    await expect(rows.nth(4)).toBeFocused();
    const undo = win.getByTestId('undo-removal');
    await expect(undo).toContainText('Removed “4 · Reading” from the Sabha flow');
    await undo.getByRole('button').click();
    await expect(rows).toHaveCount(6);
    await expect.poll(() => seen(rows.nth(4))).toBe(lineOf(itemOf(ENGLISH, 3)));

    // Remove the Now item with its trash (or its ⋯'s Remove): Now goes to the item before it, Next up to the one
    // after it.
    await rowAction(win, panel, 2, 'remove');
    await expect(rows).toHaveCount(5);
    await expectNowNext(panel, onPhone, nowOf(added), nextOf(edited));

    // Add an item above the first from its right-click menu: numbered "0" to begin with; Now stays on its item.
    await rows.nth(0).click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Add item above…' }).click();
    await expect(dialog.getByTestId('flow-item-no')).toHaveValue('0');
    const above = ['0', 'Prelude', '', '', ''];
    await fillItem(win, null, ['Prelude']);
    await expect.poll(() => seen(rows.nth(0))).toBe(lineOf(above));
    await expectNowNext(panel, onPhone, nowOf(added), nextOf(edited));

    const kept = await keptItems(win);
    expect(kept?.items).toEqual([
      above,
      itemOf(ENGLISH, 0),
      added,
      edited,
      itemOf(ENGLISH, 3),
      itemOf(ENGLISH, 4),
    ]);
    // The phone's read list is the same list (less the word its Now and Next up rows have above them).
    await onPhone.getByTestId('remote-open-flow').click();
    const sheet = phone.page.getByTestId('remote-flow-sheet');
    await expect
      .poll(async () =>
        (await seenAll(sheet.getByTestId('remote-flow-row'))).map((l) =>
          l.replace(/^(?:Now|Next up):?\s*/u, ''),
        ),
      )
      .toEqual(kept?.items.map((i) => lineOf(i)));
    // The PDF's page is as it was.
    await panel.getByRole('tab', { name: 'PDF page' }).click();
    await expect(panel.getByTestId('flow-file')).toHaveText(ENGLISH.fileName);
    expect(await pageBytes(win)).toBe(pageBefore);
    await phone.close();
    await app.close();

    // A restart: the list as changed, Now where it was.
    const second = await relaunchApp(userData, NETWORK_ENV);
    const again = await operatorPage(second.app);
    await operatorReady(again);
    expect(await keptItems(again)).toEqual(kept);
    const panel2 = await openPanel(again);
    await panel2.getByRole('tab', { name: 'Read list' }).click();
    await expect.poll(() => rowsOf(panel2)).toEqual(kept?.items.map((i) => lineOf(i)));
    await expect.poll(() => seen(panel2.getByTestId('flow-now'))).toBe(nowOf(added));

    // Replace… with the same PDF: read afresh, the changes gone, Now none.
    await chooseInPanel(second.app, panel2, english, ENGLISH.fileName);
    await expect.poll(() => keptItems(again)).toEqual({ items: ENGLISH.items, edits: 0 });
    await expect.poll(() => rowsOf(panel2)).toEqual(ENGLISH.items.map((i) => lineOf(i)));
    await second.app.close();
  } finally {
    await phone.close().catch(() => undefined);
  }
});

/** The window's content `width` × `height`, as the page sees it once it has laid out again. */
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

/**
 * Each row's lines (its words' glyph boxes, one line per top more than half a line below the last), its height, and
 * how many words end on its last line (a word: a run of characters between spaces, as the row breaks its lines).
 * alpha.29 (dd5ed145bd: a row clamps its words to two lines, `line-clamp-2`, its whole words in its title; the lead's
 * ruling of 16 Dec, lead-approved): the lines as the eye sees them, a glyph box counted where its middle lies inside
 * every clipping box of the row's that holds it, not those laid out past them (as the test after this one counts).
 */
const rowLines = (rows: Locator) =>
  rows.evaluateAll((all) =>
    all.map((row) => {
      const rects: DOMRect[] = [];
      const wordTops: number[] = [];
      const clips = [row, ...row.querySelectorAll<HTMLElement>('*')].filter(
        (el) => el === row || getComputedStyle(el).overflow !== 'visible',
      );
      const seen = (node: Node, r: DOMRect) =>
        r.width > 0.5 &&
        r.height > 0.5 &&
        clips
          .filter((clip) => clip.contains(node))
          .every((clip) => {
            const box = clip.getBoundingClientRect();
            const middle = r.top + r.height / 2;
            return middle >= box.top && middle <= box.bottom;
          });
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent ?? '';
        if (!text.trim() || n.parentElement?.closest('.sr-only')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) if (seen(n, r)) rects.push(r);
        // Each word's last glyphs: the line it ends on.
        for (const m of text.matchAll(/\S+/gu)) {
          const word = document.createRange();
          word.setStart(n, m.index);
          word.setEnd(n, m.index + m[0].length);
          const tops = [...word.getClientRects()].filter((r) => seen(n, r)).map((r) => r.top);
          if (tops.length > 0) wordTops.push(Math.max(...tops));
        }
      }
      // A line: the row's line height (its glyphs' own height where that is "normal").
      const given = Number.parseFloat(getComputedStyle(row).lineHeight);
      const line = Number.isFinite(given) ? given : Math.max(0, ...rects.map((r) => r.height));
      const tops = rects.map((r) => r.top).sort((a, b) => a - b);
      let lines = 0;
      let last = Number.NEGATIVE_INFINITY;
      for (const top of tops)
        if (top - last > line / 2) {
          lines += 1;
          last = top;
        }
      const lastLine = wordTops.filter((top) => top > last - line / 2).length;
      return { lines, lastLine, height: row.getBoundingClientRect().height };
    }),
  );

/** The words of a row that lie under one of its shown buttons: each as its text. */
const wordsUnderButtons = (row: Locator) =>
  row.evaluate((el) => {
    const shown = [...(el.parentElement?.querySelectorAll('[data-testid^="flow-row-"]') ?? [])]
      .filter((b) => b.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      .map((b) => b.getBoundingClientRect());
    if (shown.length === 0) return ['no button shown'];
    const out: string[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim() || n.parentElement?.closest('.sr-only')) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects())
        if (
          r.width > 0.5 &&
          shown.some(
            (b) =>
              Math.min(r.right, b.right) - Math.max(r.left, b.left) > 0.5 &&
              Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 0.5,
          )
        )
          out.push(`“${n.textContent.trim()}”`);
    }
    return out;
  });

// docs10 (9 Dec): in the left column (the list ~265 px at 1280 × 900; 256 since alpha.28's even start and the Sabha
// flow's 6 px line, the owner's A2; 222 in alpha.29's Console list column) each row kept ~90 px for its hidden Edit,
// Add item below and Remove, so its words had ~150 px and ran to 3 or 4 lines; there they fold into the ⋯ (under
// 20rem), which keeps its own room (nothing lies over a row: sabha-flow-now-next's fit sweep). CI's light runners and
// its Black job give both looks.
test('Sabha flow: in the left column (1280 × 900) each row reads in one or two lines beside its ⋯; under the mouse or the keyboard no row moves and no word is under a button', async () => {
  const { english } = await writeFlows({ english: ENGLISH });
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeTo(app, win, { width: 1280, height: 900 });
    // The arranged columns are sized from the width the resize gave (ArrangementGrid.tsx `data-window-width`).
    await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-window-width', '1280');
    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, ENGLISH.fileName);
    const rows = panel.getByTestId('flow-row');
    await expect(rows).toHaveCount(5, { timeout: 30_000 });
    // The left column's list: under 20rem, so each row's ⋯ alone. alpha.29 (the Console arrangement: 6883eeb92 grid,
    // 96a5ae10b sizing): the list column (arrangement-grid.ts `console` [[224, 258], '1fr', [300, 340]]) less its
    // gutter and the read list's 6 px edges (FlowViews.tsx `px-1.5`), read from the window as it is laid out, not
    // pinned: the lead's ruling for sabha-flow-edit:310 (16 Dec 2026). 222 was 258 − 24 − 12 where scrollbars take no
    // room, until 7fcb0cb5f3 gave the list's column its 24 px back for an 8 px end at its line; Windows' list was 236
    // there. The gutter is what every box between the column and the list keeps from it, each by name: the splitter's
    // gutter where the slot has one (arrangement-grid.css), the 8 px end at the line and the Sabha flow's reach back
    // over it (arrangement-left.css), and a scroller's scrollbar where scrollbars take room (the body's steady one,
    // SabhaFlowPanel.tsx). The list is that width exactly: nothing else takes from it.
    const fit = await panel.getByRole('list', { name: 'Sabha flow items' }).evaluate((list) => {
      const px = (v: string) => Number.parseFloat(v) || 0;
      const slot = list.closest<HTMLElement>('[data-testid="column-left"]');
      const edges = list.parentElement;
      if (!slot || !edges) throw new Error('the Sabha flow list is not in the left column');
      const kept: string[] = [];
      let gutter = 0;
      for (let el: HTMLElement | null = edges.parentElement; el; el = el === slot ? null : el.parentElement) {
        const st = getComputedStyle(el);
        const border = px(st.borderLeftWidth) + px(st.borderRightWidth);
        const parts: [string, number][] = [
          ['padding', px(st.paddingLeft) + px(st.paddingRight)],
          ['border', border],
          // A scroller's scrollbar, where scrollbars take room.
          ['scrollbar', el.offsetWidth - el.clientWidth - border],
          // A box laid over the column (the Sabha flow's space): its insets, its reach back over the line's end.
          ['inset', st.position === 'absolute' ? px(st.left) + px(st.right) : 0],
        ];
        const name = el.dataset['testid'] ?? el.classList.item(0) ?? el.tagName.toLowerCase();
        for (const [what, n] of parts) {
          if (n === 0) continue;
          gutter += n;
          kept.push(`${name} ${what} ${String(n)}`);
        }
      }
      const style = getComputedStyle(edges);
      return {
        column: slot.getBoundingClientRect().width,
        gutter,
        kept,
        start: px(style.paddingLeft),
        end: px(style.paddingRight),
        width: list.getBoundingClientRect().width,
      };
    });
    const { width } = fit;
    expect(fit.end, 'the read list’s edges, the same at both ends').toBe(fit.start);
    const want = fit.column - fit.gutter - 2 * fit.start;
    expect(
      Math.abs(width - want),
      `the list in the left column, ${String(width)} px: its column's ${String(fit.column)} less ${fit.kept.join(', ') || 'nothing'} and 2 × ${String(fit.start)}`,
    ).toBeLessThanOrEqual(0.5);
    expect(width, 'the list in the left column').toBeLessThan(320);
    const rest = await rowLines(rows);
    expect(rest).toHaveLength(5);
    // Where scrollbars take room (Windows, CI's Mac VM), the Sabha flow's body keeps its scrollbar's room all the time
    // (its steady gutter, SabhaFlowPanel.tsx), so the list is that much narrower there, and a row may put one word on a
    // third line: the owner's ruling for the left column (12 Dec 2026, ~10:2x: "Yes, A2"; the playlists' even 32 px
    // edges kept, the Sabha flow's 30). Where scrollbars take none, as on his Mac, two lines at most, as before.
    const bar = await panel
      .getByTestId('sabha-flow-body')
      .evaluate((body) => (body as HTMLElement).offsetWidth - (body as HTMLElement).clientWidth);
    for (const [i, row] of rest.entries()) {
      const at = `row ${String(i + 1)}'s lines at ${String(width)} px`;
      if (bar > 0 && row.lines === 3)
        expect(row.lastLine, `${at}: one word on its third line (scrollbars take ${String(bar)} px)`).toBe(1);
      else expect(row.lines, `${at} (scrollbars take ${String(bar)} px)`).toBeLessThanOrEqual(2);
    }
    await expect(panel.getByTestId('flow-row-edit')).toHaveCount(5);
    for (const id of ['flow-row-edit', 'flow-row-add', 'flow-row-remove'])
      await expect(panel.getByTestId(id).first()).toBeHidden();
    // Under the mouse: its ⋯ shown, in its own room; no row grows or moves.
    await rows.nth(0).hover();
    await expect(panel.getByTestId('flow-row-more').nth(0)).toBeVisible();
    expect(await rowLines(rows), 'under the mouse').toEqual(rest);
    expect(await wordsUnderButtons(rows.nth(0)), 'the words under the mouse’s row’s ⋯').toEqual([]);
    // With the keyboard on a row: its ⋯ shown, the same.
    await rows.nth(3).focus();
    await expect(panel.getByTestId('flow-row-more').nth(3)).toBeVisible();
    expect(await rowLines(rows), 'with the keyboard').toEqual(rest);
    expect(await wordsUnderButtons(rows.nth(3)), 'the chosen row’s words under its ⋯').toEqual([]);
  } finally {
    await app.close();
  }
});

/*
 * alpha.29's narrower left column (the lead's ruling for sabha-flow-edit:296, 16 Dec 2026): its list is its column
 * less its gutter and 2 × 6 at 1280 × 900 (the test above reads it), and there a row may take two lines, never
 * three. A row cut short ends there and has its whole words in its title. Counted as the eye sees them: the lines
 * inside the row's own clipping boxes, not those laid out past them.
 */
test('Sabha flow: in alpha.29’s narrower left column (1280 × 900) each row shows at most two lines, and a row cut short has its whole words in its title', async () => {
  const { english } = await writeFlows({ english: ENGLISH });
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeTo(app, win, { width: 1280, height: 900 });
    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, ENGLISH.fileName);
    const rows = panel.getByTestId('flow-row');
    await expect(rows).toHaveCount(5, { timeout: 30_000 });
    const width = await panel
      .getByRole('list', { name: 'Sabha flow items' })
      .evaluate((list) => list.getBoundingClientRect().width);
    const drawn = await rows.evaluateAll((all) =>
      all.map((row) => {
        // The row's visible room: itself and every box inside it that clips.
        const clips = [row, ...row.querySelectorAll<HTMLElement>('*')].filter(
          (el) => el === row || getComputedStyle(el).overflow !== 'visible',
        );
        const tops: number[] = [];
        let hidden = false;
        let words = '';
        const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (n.parentElement?.closest('.sr-only')) continue;
          words += n.textContent ?? '';
          if (!(n.textContent ?? '').trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          for (const r of range.getClientRects()) {
            if (r.width <= 0.5 || r.height <= 0.5) continue;
            const middle = r.top + r.height / 2;
            const shown = clips
              .filter((c) => c.contains(n))
              .every((c) => {
                const b = c.getBoundingClientRect();
                return middle >= b.top && middle <= b.bottom;
              });
            if (shown) tops.push(r.top);
            else hidden = true;
          }
        }
        const line = Number.parseFloat(getComputedStyle(row).lineHeight) || 20;
        let lines = 0;
        let last = Number.NEGATIVE_INFINITY;
        for (const top of tops.sort((a, b) => a - b))
          if (top - last > line / 2) {
            lines += 1;
            last = top;
          }
        const titled = row.closest('[title]')?.getAttribute('title') ?? '';
        const plain = (s: string) => s.replace(/\s+/gu, ' ').trim();
        return { lines, hidden, whole: plain(titled) === plain(words), words: plain(words) };
      }),
    );
    for (const [i, row] of drawn.entries()) {
      const at = `row ${String(i + 1)} (“${row.words}”) at ${String(width)} px`;
      expect(row.lines, `${at}: lines shown`).toBeLessThanOrEqual(2);
      if (row.hidden) expect(row.whole, `${at}: cut short, its whole words in its title`).toBe(true);
    }
  } finally {
    await app.close();
  }
});
