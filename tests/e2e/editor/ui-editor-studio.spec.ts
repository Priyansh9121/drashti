import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  onEditorSlide,
  openSection,
  operatorPage,
  operatorReady,
  sizeSlideEditor,
  slideEditorWindow,
  windowShowing,
  type PageGlobals,
} from '../helpers/helpers';
import { CI_WINDOW } from '../helpers/seeing/window-size';

/*
 * alpha.27's UI pass on the slide editor's window and the Lower Thirds studio (ui-editor12): a control's focus ring
 * whole inside what scrolls it, the studio's preview the screens' shape at any size of its window, a name or a
 * select's words whole where there is room. Placeholder words only.
 */

/**
 * How much of the focused control's ring (its outline, width and offset, as drawn now) is cut: by anything between it
 * and the window that hides what overflows it, or by the window. 0 when the whole ring shows.
 */
function ringCut(): { name: string; ring: number; cut: number; by: string } {
  const a = document.activeElement as HTMLElement | null;
  if (!a || a === document.body) return { name: 'nothing', ring: 0, cut: Infinity, by: 'no focus' };
  const cs = getComputedStyle(a);
  const ring = cs.outlineStyle === 'none' ? 0 : parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset);
  const r = a.getBoundingClientRect();
  const ringBox = { l: r.left - ring, t: r.top - ring, r: r.right + ring, b: r.bottom + ring };
  let cut = Math.max(-ringBox.l, -ringBox.t, ringBox.r - innerWidth, ringBox.b - innerHeight, 0);
  let by = cut > 0 ? 'the window' : '';
  for (let up = a.parentElement; up; up = up.parentElement) {
    const ucs = getComputedStyle(up);
    if (ucs.overflowX === 'visible' && ucs.overflowY === 'visible') continue;
    const ur = up.getBoundingClientRect();
    const l = ur.left + up.clientLeft;
    const t = ur.top + up.clientTop;
    const most = Math.max(
      l - ringBox.l,
      t - ringBox.t,
      ringBox.r - (l + up.clientWidth),
      ringBox.b - (t + up.clientHeight),
    );
    if (most > cut) {
      cut = most;
      by = `${up.tagName.toLowerCase()} ${up.getAttribute('role') ?? up.getAttribute('data-testid') ?? ''}`;
    }
  }
  const name = a.getAttribute('aria-label') ?? a.getAttribute('data-testid') ?? a.textContent;
  return { name: name.trim().slice(0, 60), ring, cut, by };
}

/** Tab on until `matches` has the keyboard (as a person would get there: its ring then shown). */
async function tabTo(page: Page, matches: (el: Element) => boolean, what: string): Promise<void> {
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(`(${matches.toString()})(document.activeElement)`)) return;
  }
  throw new Error(`Tab never reached ${what}`);
}

async function expectWholeRing(page: Page, what: string): Promise<void> {
  // The keyboard's place is brought into view a frame after it moves.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const read = await page.evaluate(ringCut);
  expect(read.ring, `${what}: a ring is drawn (${JSON.stringify(read)})`).toBeGreaterThanOrEqual(3);
  expect(read.cut, `${what}: the ring whole (${JSON.stringify(read)})`).toBeLessThanOrEqual(0.5);
}

/**
 * A select's choices whose words don't fit inside it (the select draws them, so scrollWidth says nothing): each
 * choice's width in the select's own font against its width less its padding. `first`: only the choice it shows
 * first.
 */
function cutChoices(el: Element, first: boolean): { choice: string; needs: number; has: number }[] {
  const s = el as HTMLSelectElement;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return [{ choice: 'no canvas to measure with', needs: 1, has: 0 }];
  const cs = getComputedStyle(s);
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const has = s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  return Array.from(s.options)
    .slice(0, first ? 1 : undefined)
    .map((o) => ({ choice: o.text, needs: Math.round(ctx.measureText(o.text).width * 10) / 10, has }))
    .filter((c) => c.needs > c.has);
}

/** The tops of a ribbon group's clusters: all one when they stand on one row. */
function clusterTops(row: Element): number[] {
  return Array.from(row.querySelectorAll(':scope > [role="group"]')).map((c) =>
    Math.round(c.getBoundingClientRect().top),
  );
}

const isStudio = (p: Page) => p.url().includes('lower-thirds.html');

async function openStudio(): Promise<{ app: ElectronApplication; studio: Page }> {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.setViewportSize({ width: 1440, height: 900 });
    await openSection(win, 'lower-thirds');
    const panel = win.getByTestId('lower-thirds-panel');
    await panel.scrollIntoViewIfNeeded();
    await panel.getByTestId('lower-third-studio').click();
    const studio = await windowShowing(app, isStudio, 'the Lower Thirds studio');
    await expect(studio.getByTestId('lt-studio')).toBeVisible({ timeout: 30_000 });
    return { app, studio };
  } catch (error) {
    await app.close();
    throw error;
  }
}

async function sizeStudio(app: ElectronApplication, studio: Page, size: { width: number; height: number }) {
  await app.evaluate(({ BrowserWindow }, want) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('lower-thirds.html'))
      ?.setContentSize(want.width, want.height);
  }, size);
  await studio.setViewportSize(size);
  await expect
    .poll(() => studio.evaluate(() => [innerWidth, innerHeight]))
    .toEqual([size.width, size.height]);
}

async function studioTab(studio: Page, name: string): Promise<void> {
  const tab = studio.getByRole('tab', { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

test('the studio’s settings: a field’s and a choice’s focus ring whole inside the tab’s scroll, at its left and at the end of the scroll', async () => {
  test.setTimeout(120_000);
  const { app, studio } = await openStudio();
  try {
    await sizeStudio(app, studio, CI_WINDOW);
    // The first line's field, at the panel's left edge (its ring's left 4 px were cut).
    await studioTab(studio, 'Words');
    await tabTo(studio, (el) => el.getAttribute('data-testid') === 'lower-third-line', 'the first line');
    await expectWholeRing(studio, 'Words: the first line');
    // The Background tab's last choice, at the end of its long list's scroll (its ring's foot was cut).
    await studioTab(studio, 'Background');
    await tabTo(
      studio,
      (el) => el.getAttribute('role') === 'radio' && !!el.closest('[data-testid="lower-third-motion"]'),
      'the backgrounds',
    );
    await studio.keyboard.press('End');
    const last = studio.getByTestId('lower-third-motion').locator('[data-choice]').last();
    await expect(last).toBeFocused();
    const panel = studio.getByRole('tabpanel');
    expect(
      await panel.evaluate((p) => p.scrollHeight > p.clientHeight + 1),
      'the list scrolls at 1024 × 645',
    ).toBe(true);
    await expect
      .poll(() => panel.evaluate((p) => Math.abs(p.scrollTop + p.clientHeight - p.scrollHeight) < 1))
      .toBe(true);
    await expectWholeRing(studio, 'Background: the last choice');
  } finally {
    await app.close();
  }
});

test('the slide editor’s Objects list: a row’s and its Hide’s focus rings whole inside the list’s scroll', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = join(userData, 'Placeholder Objects Rings.txt');
    writeFileSync(file, '[Verse]\nPlaceholder objects words\n');
    const [id] = await importAndGetIds(win, [file]);
    if (!id) throw new Error('Placeholder presentation did not import');
    const opened = await win.evaluate(
      (pid) => (globalThis as PageGlobals).drashti.slideEditor.open(pid, null),
      id,
    );
    expect(opened.ok).toBe(true);
    const { ed, editor } = await slideEditorWindow(app);
    await sizeSlideEditor(app, ed, CI_WINDOW);
    const p = await onEditorSlide(ed, 960, 540);
    await ed.mouse.click(p.x, p.y);
    await expect(editor.getByTestId('editor-status')).toContainText('Text box');
    const objects = editor.getByTestId('editor-objects');
    await expect(objects.getByTestId('editor-object')).toHaveCount(1);
    await tabTo(ed, (el) => el.getAttribute('data-testid') === 'object-select', 'the object’s row');
    await expectWholeRing(ed, 'the object’s row');
    await ed.keyboard.press('Tab');
    await expect(objects.getByRole('button', { name: /^Hide / })).toBeFocused();
    await expectWholeRing(ed, 'its Hide');
  } finally {
    await app.close();
  }
});

test('the slide editor’s selects show their words whole: Design’s every choice at any size, still on one row at 1024 × 645; Font’s first choice from 1280 wide, Words still on one row', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = join(userData, 'Placeholder Select Words.txt');
    writeFileSync(file, '[Verse]\nPlaceholder select words\n');
    const [id] = await importAndGetIds(win, [file]);
    if (!id) throw new Error('Placeholder presentation did not import');
    const opened = await win.evaluate(
      (pid) => (globalThis as PageGlobals).drashti.slideEditor.open(pid, null),
      id,
    );
    expect(opened.ok).toBe(true);
    const { ed } = await slideEditorWindow(app);
    await ed.evaluate(() => document.fonts.ready.then(() => undefined));
    for (const size of [CI_WINDOW, { width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
      const at = `at ${String(size.width)} × ${String(size.height)}`;
      await sizeSlideEditor(app, ed, size);
      const design = ed.getByRole('tab', { name: 'Design', exact: true });
      await design.click();
      await expect(design).toHaveAttribute('aria-selected', 'true');
      // "Transparent / master" and "Keep placements" (what they show first) and "A band behind the words" were cut.
      for (const select of ['design-darken', 'design-background-kind', 'design-layout'])
        expect(
          await ed.getByTestId(select).evaluate(cutChoices, false),
          `${at}: ${select}’s choices`,
        ).toEqual([]);
      if (size === CI_WINDOW) {
        // The wider selects keep Design's tools on one row in the least window.
        const tops = await ed.getByTestId('design-group').evaluate(clusterTops);
        expect(tops.length, `${at}: Design's tools`).toBeGreaterThanOrEqual(4);
        expect(new Set(tops).size, `${at}: Design's tools on one row (${JSON.stringify(tops)})`).toBe(1);
        continue;
      }
      // What the Font shows first was cut at every size.
      await ed.getByRole('tab', { name: 'Words', exact: true }).click();
      expect(
        await ed.getByTestId('field-font').evaluate(cutChoices, true),
        `${at}: the Font’s first choice`,
      ).toEqual([]);
      // The wider Font keeps the Words group's tools on one row (review12 E2).
      const tops = await ed.getByTestId('words-group').evaluate(clusterTops);
      expect(tops.length, `${at}: the Words group's tools`).toBeGreaterThanOrEqual(4);
      expect(new Set(tops).size, `${at}: the Words group's tools on one row (${JSON.stringify(tops)})`).toBe(
        1,
      );
    }
  } finally {
    await app.close();
  }
});

/** The slide editor open on a placeholder presentation of one slide. */
async function openSlideEditor(
  name: string,
): Promise<{ app: ElectronApplication; ed: Page; editor: Locator }> {
  const { app, userData } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = join(userData, `${name}.txt`);
    writeFileSync(file, `[Verse]\n${name} words\n`);
    const [id] = await importAndGetIds(win, [file]);
    if (!id) throw new Error('Placeholder presentation did not import');
    const opened = await win.evaluate(
      (pid) => (globalThis as PageGlobals).drashti.slideEditor.open(pid, null),
      id,
    );
    expect(opened.ok).toBe(true);
    const { ed, editor } = await slideEditorWindow(app);
    await ed.evaluate(() => document.fonts.ready.then(() => undefined));
    return { app, ed, editor };
  } catch (error) {
    await app.close();
    throw error;
  }
}

test('A: the studio’s Font and the Inspector’s Darken show every choice whole; the Words Font names its whole choice to the pointer', async () => {
  test.setTimeout(120_000);
  const { app, ed, editor } = await openSlideEditor('Placeholder A Selects');
  try {
    await sizeSlideEditor(app, ed, CI_WINDOW);
    // The Inspector's Darken had 72 px beside its name: "A band behind the words" and "The whole picture" were cut.
    const darken = editor.getByTestId('slide-darken');
    await expect(darken).toBeVisible();
    expect(
      await darken.evaluate(cutChoices, false),
      'the Inspector’s Darken’s choices at 1024 × 645',
    ).toEqual([]);
    // Below xl the Words group has no room for a long font's name: the pointer over it shows the whole choice.
    await expect(ed.getByTestId('field-font')).toHaveAttribute('title', 'Font: Usual');
  } finally {
    await app.close();
  }
  const { app: app2, studio } = await openStudio();
  try {
    for (const size of [CI_WINDOW, { width: 1920, height: 1080 }]) {
      await sizeStudio(app2, studio, size);
      await studioTab(studio, 'Style');
      // Beside the Weight every font's languages were cut, "Noto Sans (English, ગુજરાતી, …", at every size.
      expect(
        await studio.getByTestId('lower-third-font').evaluate(cutChoices, false),
        `the studio’s Font’s choices at ${String(size.width)} × ${String(size.height)}`,
      ).toEqual([]);
    }
  } finally {
    await app2.close();
  }
});

test('A: the Motion group on one row at 1024 × 645 and 1280 × 720, its words on seconds told by Preview and not drawn beside it', async () => {
  test.setTimeout(120_000);
  const { app, ed } = await openSlideEditor('Placeholder A Motion');
  try {
    const hint = 'Seconds from the slide going up. Animated slides stay whole, including on the stream.';
    for (const size of [CI_WINDOW, { width: 1280, height: 720 }]) {
      const at = `at ${String(size.width)} × ${String(size.height)}`;
      await sizeSlideEditor(app, ed, size);
      const motion = ed.getByRole('tab', { name: 'Motion', exact: true });
      await motion.click();
      await expect(motion).toHaveAttribute('aria-selected', 'true');
      // Its four lines of words put "From the slide going up" alone on a second row at 1024 × 645.
      const tops = await ed.getByTestId('motion-group').evaluate(clusterTops);
      expect(tops.length, `${at}: the Motion group's tools`).toBeGreaterThanOrEqual(5);
      expect(new Set(tops).size, `${at}: the Motion group's tools on one row (${JSON.stringify(tops)})`).toBe(
        1,
      );
      await expect(ed.getByTestId('motion-preview')).toHaveAccessibleDescription(hint);
      // They were drawn under it from 1280 until alpha.31 (ab247092c, one hint less): the pointer over it shows them.
      await expect(ed.getByTestId('motion-preview')).toHaveAttribute('title', hint);
      await expect(ed.getByText(hint, { exact: true })).toBeHidden();
    }
  } finally {
    await app.close();
  }
});

test('A: the Motion group’s Pace on alpha.29’s forty new kinds, every choice’s words whole, the group still on one row at 1024 × 645', async () => {
  test.setTimeout(120_000);
  const { app, ed } = await openSlideEditor('Placeholder A Pace');
  try {
    for (const size of [CI_WINDOW, { width: 1280, height: 720 }]) {
      const at = `at ${String(size.width)} × ${String(size.height)}`;
      await sizeSlideEditor(app, ed, size);
      const motion = ed.getByRole('tab', { name: 'Motion', exact: true });
      await motion.click();
      await expect(motion).toHaveAttribute('aria-selected', 'true');
      const kind = ed.getByTestId('motion-transition');
      const seconds = ed.getByTestId('motion-transition-seconds');
      const pace = ed.getByTestId('motion-transition-pace');
      // A kept alpha.28 kind has its seconds only, as in the side panel.
      await kind.selectOption('dissolve');
      await expect(seconds).toBeEnabled();
      await expect(pace).toHaveCount(0);
      // A new one starts at Steady, its reviewed length; Slow sets 1.6 times it.
      await kind.selectOption('clock-wipe');
      await expect(pace).toHaveValue('steady');
      await expect(pace).toHaveAccessibleName('Pace (ગતિ)');
      // Each choice its English word, as every word of the Motion group is; its Gujarati on the pointer.
      await expect(pace.locator('option')).toHaveText(['Quick', 'Steady', 'Slow']);
      await expect(pace).toHaveAttribute('title', 'Steady (મધ્યમ)');
      await expect(seconds).toHaveValue('0.9');
      await pace.selectOption('slow');
      await expect(seconds).toHaveValue('1.44');
      // Seconds typed between the three read as Other, which cannot be chosen; every choice's words whole then.
      await seconds.fill('1');
      await expect(pace).toHaveValue('other');
      await expect(pace.locator('option[value="other"]')).toBeDisabled();
      expect(await pace.evaluate(cutChoices, false), `${at}: Pace’s choices whole`).toEqual([]);
      const tops = await ed.getByTestId('motion-group').evaluate(clusterTops);
      expect(tops.length, `${at}: the Motion group's tools`).toBeGreaterThanOrEqual(5);
      expect(new Set(tops).size, `${at}: the Motion group's tools on one row (${JSON.stringify(tops)})`).toBe(
        1,
      );
      // On from the seconds to the pace, as by Tab; choosing it sets them.
      await seconds.press('Tab');
      await expect(pace).toBeFocused();
      await pace.selectOption('quick');
      await expect(seconds).toHaveValue('0.54');
      await expect(pace).toHaveAttribute('title', 'Quick (ઝડપી)');
    }
  } finally {
    await app.close();
  }
});

/**
 * A group's thin lines between clusters that are wrong: seen where a row breaks beside them (at the end of a row or the
 * start of the next), or unseen between two clusters on their row (review12); and how many rows its clusters take.
 */
function breakLines(row: Element): { rows: number; wrong: string[] } {
  const top = (el: Element) => Math.round(el.getBoundingClientRect().top);
  const name = (el: Element | null) => el?.getAttribute('aria-label') ?? 'nothing';
  const rows = new Set(Array.from(row.querySelectorAll(':scope > [role="group"]')).map(top)).size;
  const wrong: string[] = [];
  for (const line of Array.from(row.querySelectorAll(':scope > span[aria-hidden="true"]'))) {
    const prev = line.previousElementSibling;
    const next = line.nextElementSibling;
    const startsRow = !prev || top(prev) !== top(line);
    const endsRow = !next || top(next) !== top(line);
    if (getComputedStyle(line).visibility === 'hidden') {
      if (!startsRow && !endsRow) wrong.push(`unseen between ${name(prev)} and ${name(next)} on their row`);
      continue;
    }
    if (startsRow) wrong.push(`seen at a row's start, before ${name(next)}`);
    if (endsRow) wrong.push(`seen at a row's end, after ${name(prev)}`);
  }
  return { rows, wrong };
}

test('A: no thin line left at the end or start of a row where a group goes onto two, and none hidden between two tools on a row, in the editor’s least window', async () => {
  test.setTimeout(120_000);
  const { app, ed } = await openSlideEditor('Placeholder A Lines');
  try {
    await sizeSlideEditor(app, ed, { width: 900, height: 645 });
    let broken = 0;
    for (const [name, id] of [
      ['Words', 'words-group'],
      ['Insert', 'insert-group'],
      ['Arrange', 'arrange-group'],
      ['Design', 'design-group'],
      ['Motion', 'motion-group'],
      ['Slides', 'slides-group'],
    ] as const) {
      const tab = ed.getByRole('tab', { name, exact: true });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await ed.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const read = await ed.getByTestId(id).evaluate(breakLines);
      if (read.rows > 1) broken++;
      expect(read.wrong, `${name} at 900 × 645 (${String(read.rows)} rows)`).toEqual([]);
    }
    // The least window breaks some group onto two rows (Words, ~990 px of tools): else this checks nothing.
    expect(broken, 'groups on two rows at 900 × 645').toBeGreaterThanOrEqual(1);
  } finally {
    await app.close();
  }
});

test('A: Motion’s “Starts at” and “Lasts” each under the middle of its box', async () => {
  test.setTimeout(120_000);
  const { app, ed } = await openSlideEditor('Placeholder A Words Under');
  try {
    await sizeSlideEditor(app, ed, CI_WINDOW);
    const motion = ed.getByRole('tab', { name: 'Motion', exact: true });
    await motion.click();
    await expect(motion).toHaveAttribute('aria-selected', 'true');
    await ed.evaluate(() => document.fonts.ready.then(() => undefined));
    for (const [phase, name] of [
      ['in', 'Comes in'],
      ['emphasis', 'Draws attention'],
      ['out', 'Goes out'],
    ] as const) {
      const cluster = ed.getByRole('group', { name, exact: true });
      // They were spread around under both boxes, 2-6 px off their middles.
      for (const [word, field] of [
        ['Starts at', `motion-${phase}-delay`],
        ['Lasts', `motion-${phase}-duration`],
      ] as const) {
        const input = await ed.getByTestId(field).elementHandle();
        // Read both boxes in one browser task, after fonts: separate IPC reads can straddle a layout frame.
        const off = await cluster.getByText(word, { exact: true }).evaluate((caption, input) => {
          if (!(input instanceof HTMLElement) || !input.isConnected || !caption.isConnected)
            throw new Error('Missing timing field');
          const labelBox = caption.getBoundingClientRect();
          const inputBox = input.getBoundingClientRect();
          if (labelBox.width <= 0 || inputBox.width <= 0) throw new Error('Timing field not drawn');
          return labelBox.left + labelBox.width / 2 - inputBox.left - inputBox.width / 2;
        }, input);
        expect(
          Math.abs(off),
          `${name}: “${word}” under the middle of its box (${off.toFixed(1)} px off)`,
        ).toBeLessThan(0.75);
      }
    }
  } finally {
    await app.close();
  }
});

/**
 * Where a paragraph's last line holds a single word: as drawn now, then at each width asked for (the paragraph's own
 * width set for the measure and put back), so a scrollbar beside it (Windows) or none (Mac) is covered too.
 */
function loneLastWord(p: Element, widths: number[]): string[] {
  const el = p as HTMLElement;
  const lastLine = (): string[] => {
    const words: { text: string; top: number }[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const text = n.textContent ?? '';
      const re = /\S+/gu;
      for (let m = re.exec(text); m; m = re.exec(text)) {
        const range = document.createRange();
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        const rects = range.getClientRects();
        const box = rects[rects.length - 1];
        if (box) words.push({ text: m[0], top: Math.round(box.top) });
      }
    }
    const bottom = Math.max(...words.map((w) => w.top));
    return words.filter((w) => w.top > bottom - 2).map((w) => w.text);
  };
  const was = el.style.width;
  const lone: string[] = [];
  for (const width of [null, ...widths]) {
    if (width !== null) el.style.width = `${String(width)}px`;
    const last = lastLine();
    if (last.length < 2)
      lone.push(`${width === null ? 'as drawn' : `${String(width)} px wide`}: “${last.join(' ')}” alone`);
  }
  el.style.width = was;
  return lone;
}

const span = (from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

test('A: the Inspector’s Loop note and the studio’s preview note never end on one word alone, as drawn and at any width near it', async () => {
  test.setTimeout(120_000);
  const { app, ed } = await openSlideEditor('Placeholder A Last Line');
  try {
    // "…until something else goes up or this is turned / off.": "off." alone at every size of the window.
    const loop = ed
      .getByTestId('slide-panel')
      .locator('p', { hasText: 'After the last slide, the first comes again' });
    for (const size of [
      CI_WINDOW,
      { width: 1280, height: 720 },
      { width: 1410, height: 900 },
      { width: 1920, height: 1080 },
    ]) {
      await sizeSlideEditor(app, ed, size);
      await expect(loop).toBeVisible();
      expect(
        await loop.evaluate(loneLastWord, size === CI_WINDOW ? span(200, 320, 1) : []),
        `the Loop note at ${String(size.width)} × ${String(size.height)}`,
      ).toEqual([]);
    }
  } finally {
    await app.close();
  }
  const { app: app2, studio } = await openStudio();
  try {
    // "…and changes it on the screens at once if it is / up.": "up." alone at 1410 × 900. Two short sentences since
    // alpha.31, the first by what the hall sees of the design: a new one only fades there.
    const note = studio.getByTestId('lt-studio').locator('p', {
      hasText: 'On the screens this one just fades in and out. If it is up, Save changes it',
    });
    for (const size of [
      CI_WINDOW,
      { width: 1280, height: 720 },
      { width: 1410, height: 900 },
      { width: 1920, height: 1080 },
    ]) {
      await sizeStudio(app2, studio, size);
      await expect(note).toBeVisible();
      expect(
        await note.evaluate(loneLastWord, size === CI_WINDOW ? span(280, 1000, 2) : []),
        `the studio’s preview note at ${String(size.width)} × ${String(size.height)}`,
      ).toEqual([]);
    }
  } finally {
    await app2.close();
  }
});

test('the studio’s preview keeps the screens’ 16:9 at any size of its window, its row and words under it, above the footer: as wide as its area where that fits', async () => {
  test.setTimeout(120_000);
  const { app, studio } = await openStudio();
  try {
    // Wide and short (it was squeezed to 2.15:1 and 1.90:1), the least window, and sizes where its width rules.
    for (const size of [
      { width: 1920, height: 800 },
      { width: 1280, height: 560 },
      { width: 900, height: 560 },
      CI_WINDOW,
      { width: 1280, height: 720 },
      { width: 1920, height: 1080 },
    ]) {
      const what = `the studio at ${String(size.width)} × ${String(size.height)}`;
      await sizeStudio(app, studio, size);
      // Laid out with the window's new size (CSS alone places it: no frame to wait for).
      const read = await studio.evaluate(() => {
        const box = (sel: string) => document.querySelector(sel)?.getBoundingClientRect() ?? null;
        const preview = box('[data-testid="lower-third-preview"]');
        const area = box('section[aria-label="Preview"]');
        const row = document.querySelector('[aria-label="Behind the preview"]')?.parentElement;
        const words = row?.nextElementSibling?.getBoundingClientRect() ?? null;
        const footer = box('[data-testid="lt-studio"] footer');
        if (!preview || !area || !words || !footer) return null;
        return {
          shape: preview.width / preview.height,
          width: preview.width,
          area: { width: area.width, height: area.height },
          // What goes under the preview: the gaps, the row and the words.
          under: words.bottom - preview.bottom,
          leftRoom: preview.left - area.left,
          rightRoom: area.right - preview.right,
          top: preview.top - area.top,
          wordsBottom: words.bottom,
          areaBottom: area.bottom,
          footerTop: footer.top,
        };
      });
      expect(read, `${what}: the preview, its area, its row and words, the footer`).not.toBeNull();
      if (!read) continue;
      const said = `${what}: ${JSON.stringify(read)}`;
      expect(Math.abs(read.shape - 16 / 9), `${said}: 16:9`).toBeLessThan(0.02);
      expect(Math.abs(read.top), `${said}: at its area's top`).toBeLessThan(0.5);
      expect(read.leftRoom, `${said}: inside its area`).toBeGreaterThanOrEqual(-0.5);
      expect(Math.abs(read.leftRoom - read.rightRoom), `${said}: in the middle`).toBeLessThan(1);
      expect(read.wordsBottom, `${said}: its words inside its area`).toBeLessThanOrEqual(
        read.areaBottom + 0.5,
      );
      expect(read.wordsBottom, `${said}: its words above the footer`).toBeLessThanOrEqual(
        read.footerTop + 0.5,
      );
      // As wide as its area wherever its area has the height for that and what goes under it, as before.
      if ((read.area.width * 9) / 16 + read.under <= read.area.height)
        expect(Math.abs(read.width - read.area.width), `${said}: as wide as its area`).toBeLessThan(1);
    }
  } finally {
    await app.close();
  }
});

test('the studio’s list shows a lower third’s whole name in a large window; at 1024 × 645 the preview keeps its width', async () => {
  test.setTimeout(120_000);
  const { app, studio } = await openStudio();
  try {
    await studio.getByTestId('studio-new').click();
    await studioTab(studio, 'Words');
    await studio.getByTestId('lower-third-line').first().fill('Placeholder Speaker Name');
    await studio.getByTestId('lower-third-save').click();
    const row = studio.getByTestId('studio-row');
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    const name = row.locator('[title="Placeholder Speaker Name"]');
    for (const size of [
      { width: 1920, height: 1080 },
      { width: 1280, height: 720 },
    ]) {
      await sizeStudio(app, studio, size);
      const fit = await name.evaluate((el) => ({ needs: el.scrollWidth, has: el.clientWidth }));
      expect(
        fit.needs,
        `at ${String(size.width)} × ${String(size.height)}: the whole name (${JSON.stringify(fit)})`,
      ).toBeLessThanOrEqual(fit.has);
    }
    await sizeStudio(app, studio, CI_WINDOW);
    const list = await studio.getByRole('complementary', { name: 'Lower thirds' }).boundingBox();
    const preview = await studio.getByTestId('lower-third-preview').boundingBox();
    expect(list?.width, 'the list at 1024 × 645 as before').toBe(208);
    expect(preview?.width ?? 0, 'the preview at 1024 × 645 as before').toBeGreaterThanOrEqual(431.5);
  } finally {
    await app.close();
  }
});

test('the studio with nothing made yet: one lit key makes the first, Save says why it waits, nothing cut at any width, and the keys along the bottom never move', async () => {
  test.setTimeout(120_000);
  const { app, studio } = await openStudio();
  try {
    const empty = studio.getByTestId('studio-empty');
    const make = studio.getByTestId('studio-empty-new');
    const reason = studio.getByTestId('studio-save-waits');
    const save = studio.getByTestId('lower-third-save');
    const show = studio.getByTestId('studio-show');
    const line = studio.getByTestId('lower-third-line').first();
    for (const size of [
      CI_WINDOW,
      { width: 1280, height: 720 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
    ]) {
      const what = `the empty studio at ${String(size.width)} × ${String(size.height)}`;
      await sizeStudio(app, studio, size);
      await expect(empty, what).toBeInViewport({ ratio: 1 });
      await expect(make, what).toBeInViewport({ ratio: 1 });
      await expect(reason, what).toBeInViewport({ ratio: 1 });
      await expect(reason, what).toHaveText('Type a first line to save it.');
      expect((await make.boundingBox())?.height ?? 0, `${what}: the key's height`).toBeGreaterThanOrEqual(32);
      // The key's words are on one line, never cut: it is as wide as they are, and the list holds all of it.
      for (const part of [studio.getByTestId('studio-list'), reason]) {
        const fit = await part.evaluate((el) => ({ needs: el.scrollWidth, has: el.clientWidth }));
        expect(fit.needs, `${what}: nothing cut (${JSON.stringify(fit)})`).toBeLessThanOrEqual(fit.has);
      }
    }
    // Its five words in one groove: whole, in one row and easy to press at the window's least size, and the arrows, Home
    // and End go from one to the next.
    await sizeStudio(app, studio, { width: 900, height: 560 });
    const tabs = studio.getByRole('tablist', { name: 'Settings' }).getByRole('tab');
    await expect(tabs).toHaveText(['Words', 'Style', 'Animation', 'Background', 'Timing']);
    const boxes = await tabs.evaluateAll((all) =>
      all.map((tab) => ({
        top: tab.getBoundingClientRect().top,
        height: tab.getBoundingClientRect().height,
        cut: tab.scrollWidth > tab.clientWidth,
      })),
    );
    for (const box of boxes) {
      expect(box).toMatchObject({ top: boxes[0]?.top, cut: false });
      expect(box.height).toBeGreaterThanOrEqual(32);
    }
    await expect(tabs.last()).toBeInViewport({ ratio: 1 });
    await tabs.first().focus();
    for (const [key, name] of [
      ['ArrowLeft', 'Timing'],
      ['ArrowRight', 'Words'],
      ['ArrowDown', 'Style'],
      ['ArrowUp', 'Words'],
      ['End', 'Timing'],
      ['Home', 'Words'],
    ] as const) {
      await studio.keyboard.press(key);
      const now = studio.getByRole('tab', { name, exact: true });
      await expect(now, key).toBeFocused();
      await expect(now, key).toHaveAttribute('aria-selected', 'true');
    }
    // The one lit key of the window, while there is nothing to save.
    await expect(make).toHaveAttribute('data-variant', 'primary');
    await expect(save).toBeDisabled();
    await expect(save).toHaveAccessibleDescription('Type a first line to save it.');
    await expect(show).toHaveAccessibleDescription('Type a first line to save it.');

    // By the keyboard: it makes a new one, and the first line is there to type in.
    await studioTab(studio, 'Timing');
    await make.press('Enter');
    await expect(studio.getByRole('tab', { name: 'Words', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(line).toBeFocused();

    const keys = async () => ({ save: await save.boundingBox(), show: await show.boundingBox() });
    const before = await keys();
    await studio.keyboard.type('Placeholder first name');
    await expect(save).toBeEnabled();
    await expect(reason).toHaveCount(0);
    await expect(make).toHaveAttribute('data-variant', 'secondary');
    expect(await keys(), 'the keys along the bottom as the reason goes').toEqual(before);

    // Saved: its row in the list, and the empty place gone.
    await save.click();
    await expect(studio.getByTestId('studio-row')).toHaveCount(1, { timeout: 15_000 });
    await expect(empty).toHaveCount(0);
    await expect(reason).toHaveCount(0);
  } finally {
    await app.close();
  }
});
