import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PageGlobals } from './helpers';
import { importAndGetIds, launchApp, operatorPage, operatorReady } from './helpers';
import { makeTestImage } from './test-media';

/*
 * Clear all's and the Wallpaper's and Black-out's icon and words in the middle of their buttons while they are off
 * (alpha.27, the owner's "i still see a lot of UI mis-center in the app", 9 Dec; ui-live11's audit of rc6: their
 * see-through key kept its room after the words, which sat 12 to 17 px left of the middle). With Help off the seen icon
 * and words are centred to half a pixel; with Help on a cover's key shows at the end of the room, inside the button's
 * padding, clear of the words, and nothing in the button or the bar moves between the two. Clear all's words make room
 * for its key with Help on instead, as a lit clear's (ui-live11's pass 2: its room held the key on both sides, and the
 * bar's ? at 1008 px pushed Wallpaper and Black-out past the window's edge): its box the same, its icon, words and key
 * centred together. Pro and Simple Mode, from Drashti's least width (1008) to full HD. Placeholder content only.
 */

const WIDTHS = [1008, 1024, 1280, 1440, 1920] as const;

async function help(win: Page, on: boolean): Promise<void> {
  const toggle = win.getByTestId('help-toggle');
  if ((await toggle.getAttribute('aria-pressed')) !== String(on)) await toggle.dispatchEvent('click');
  await expect(toggle).toHaveAttribute('aria-pressed', String(on));
  if (on) await expect(win.locator('html')).not.toHaveAttribute('data-keys-hidden');
  else await expect(win.locator('html')).toHaveAttribute('data-keys-hidden', '');
}

/** Each cover off, and Clear all: its box, its seen icon and words' middle against the box's, and its key's place. */
const covers = (win: Page, ids: readonly string[]) =>
  win.evaluate((ids) => {
    const round = (n: number) => Math.round(n * 10) / 10;
    return ids.map((id) => {
      const button = document.querySelector(id);
      if (!(button instanceof HTMLElement)) throw new Error(`Missing ${id}`);
      const own = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      const key = button.querySelector('kbd');
      // The icon (from 1280 px) and the word: everything before the key.
      const seen = document.createRange();
      seen.setStartBefore(button.firstChild ?? button);
      if (key) seen.setEndBefore(key);
      else seen.setEndAfter(button.lastChild ?? button);
      const words = [...seen.getClientRects()].filter((r) => r.width > 0);
      const left = Math.min(...words.map((r) => r.left));
      const right = Math.max(...words.map((r) => r.right));
      const k = key?.getBoundingClientRect();
      const shownKey = k !== undefined && key !== null && getComputedStyle(key).position !== 'absolute';
      const inner =
        own.right - Number.parseFloat(style.borderRightWidth) - Number.parseFloat(style.paddingRight);
      return {
        id,
        dimmed: button.dataset['dimmed'] === 'true',
        box: [round(own.x), round(own.width)],
        off: round((left + right) / 2 - (own.left + own.width / 2)),
        key: k
          ? {
              gap: round(k.left - right),
              end: round(inner - k.right),
              mid: round(k.top + k.height / 2 - (own.top + own.height / 2)),
              // The icon, words and key together, when the key is in the flow (Clear all's with Help on).
              whole: shownKey ? round((left + k.right) / 2 - (own.left + own.width / 2)) : null,
            }
          : null,
      };
    });
  }, ids);

for (const simple of [false, true])
  test(`${simple ? 'Simple' : 'Pro'} Mode: Clear all and the Wallpaper and Black-out off have their icon and words centred, Help off; a cover's key at the room's end, clear of the words, Help on, Clear all's beside its words; no box moves between`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (simple) {
        expect(
          await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple')),
        ).toMatchObject({
          ok: true,
        });
        await expect(win.getByTestId('simple-buttons')).toBeVisible();
      }
      await win.evaluate(() => document.fonts.ready.then(() => undefined));
      const clearAll = simple ? '[data-testid="simple-clear-all"]' : '[data-bar-room="clear-all"] > button';
      const ids = (simple ? ['simple-wallpaper', 'simple-blackout'] : ['wallpaper-button', 'blackout-button'])
        .map((id) => `[data-testid="${id}"]`)
        .concat([clearAll]);
      const soft = expect.configure({ soft: true });
      const records = [];
      for (const width of WIDTHS) {
        await win.setViewportSize({ width, height: 720 });
        await help(win, false);
        const off = await covers(win, ids);
        await help(win, true);
        const on = await covers(win, ids);
        records.push({ width, off, on });
        for (const [i, c] of off.entries()) {
          const shown = on[i];
          soft(c.dimmed, `${String(width)} ${c.id}: off`).toBe(true);
          soft(
            Math.abs(c.off),
            `${String(width)} ${c.id}: icon and word ${String(c.off)} px from the middle, Help off`,
          ).toBeLessThanOrEqual(0.5);
          soft(shown?.box, `${String(width)} ${c.id}: its box the same with Help on`).toEqual(c.box);
          if (c.id === clearAll) {
            // Its words make room for its key with Help on: the key beside them, the three centred together.
            soft(
              shown?.key?.whole ?? null,
              `${String(width)} ${c.id}: its key in the flow with Help on`,
            ).not.toBe(null);
            soft(
              shown?.key?.gap ?? 0,
              `${String(width)} ${c.id}: the key clear of the words`,
            ).toBeGreaterThanOrEqual(3.5);
            soft(
              Math.abs(shown?.key?.whole ?? 99),
              `${String(width)} ${c.id}: icon, words and key centred together`,
            ).toBeLessThanOrEqual(0.5);
            soft(
              Math.abs(shown?.key?.mid ?? 99),
              `${String(width)} ${c.id}: the key centred up and down`,
            ).toBeLessThanOrEqual(0.5);
            continue;
          }
          soft(shown?.off, `${String(width)} ${c.id}: the word does not move as the key shows`).toBe(c.off);
          if (shown?.key) {
            soft(shown.key.gap, `${String(width)} ${c.id}: the key clear of the word`).toBeGreaterThanOrEqual(
              4,
            );
            soft(
              Math.abs(shown.key.end),
              `${String(width)} ${c.id}: the key at the padding's end`,
            ).toBeLessThanOrEqual(0.5);
            soft(
              Math.abs(shown.key.mid),
              `${String(width)} ${c.id}: the key centred up and down`,
            ).toBeLessThanOrEqual(0.5);
          }
        }
      }
      await test.info().attach('cover-centre.json', {
        body: JSON.stringify(records, null, 2),
        contentType: 'application/json',
      });
      // The bar whole in one row at every width (no sideways scroll), as before; and in Depth (the look a new install
      // starts in) its first button at the outer edge of the panels above it (ui-live11's audit: 2 px inside them), its
      // start never under the 4 px a focus ring needs, and its last button the normal 12 px from the window's corner,
      // as in every other look (alpha.28 P7's pr-3; the owner's "Yes, 12 px", 11 Dec 2026).
      await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
      // With Help on: the bar's ? in it too (ui-live11's pass 2: at 1008 px it pushed Wallpaper and Black-out 8 px past
      // the window's edge while Clear all's room held its key on both sides).
      await help(win, true);
      const spares: { width: number; spare: number }[] = [];
      for (const width of WIDTHS) {
        await win.setViewportSize({ width, height: 720 });
        const bar = win.getByTestId(simple ? 'simple-buttons' : 'layer-bar');
        expect(
          await bar.evaluate((b) => b.scrollWidth - b.clientWidth),
          `${String(width)}: no sideways scroll`,
        ).toBe(0);
        const ends = await bar.evaluate((b) => {
          const seen = (el: Element) => el.getBoundingClientRect().width > 0;
          const panels = [...document.querySelectorAll('[data-depth-column-content]')]
            .filter(seen)
            .map((el) => el.getBoundingClientRect());
          const parts = [...b.children].filter(seen).map((el) => el.getBoundingClientRect());
          const style = getComputedStyle(b);
          // The room left in the bar (labels10: 10.9 px at 1008 on this Mac's fonts, CI Windows' Segoe UI wider):
          // the widest gap between its parts, less the bar's own gap.
          const sorted = [...parts].sort((x, y) => x.left - y.left);
          const gaps = sorted.slice(1).map((r, i) => r.left - (sorted[i]?.right ?? r.left));
          return {
            spare: Math.round((Math.max(0, ...gaps) - Number.parseFloat(style.columnGap)) * 10) / 10,
            panels: panels.length,
            first: Math.min(...parts.map((r) => r.left)) - Math.min(...panels.map((r) => r.left)),
            last: Math.max(...panels.map((r) => r.right)) - Math.max(...parts.map((r) => r.right)),
            padding: [style.paddingLeft, style.paddingRight],
          };
        });
        expect(ends.panels, `${String(width)}: the panels above the bar`).toBeGreaterThan(0);
        // alpha.28 UI (Direction A): the columns are full-bleed, so the bar's start sits its 4 px in from theirs, and
        // its end its 12 px.
        soft(
          Math.abs(ends.first - 4),
          `${String(width)}: the first button 4 px in from the columns' left edge`,
        ).toBeLessThanOrEqual(0.5);
        soft(
          Math.abs(ends.last - 12),
          `${String(width)}: the last button 12 px in from the columns' right edge`,
        ).toBeLessThanOrEqual(0.5);
        soft(ends.padding, `${String(width)}: a focus ring's 4 px at the start, 12 px at the end`).toEqual([
          '4px',
          '12px',
        ]);
        spares.push({ width, spare: ends.spare });
      }
      console.log(`A27_BAR_CENTRE_SPARE ${JSON.stringify({ mode: simple ? 'simple' : 'pro', spares })}`);
    } finally {
      await app.close();
    }
  });

/*
 * A lit clear (the lead's ruling (b), 9 Dec): its words in the middle at rest, its hidden key out of the flow
 * (help.css); with Help on its key back beside the words, inside the padding, the button's box the same, its key
 * said (aria-keyshortcuts) and in the button all the while. A placeholder slide goes up, nothing else.
 */
for (const simple of [false, true])
  test(`${simple ? 'Simple' : 'Pro'} Mode: a lit clear has its words centred at rest, its key beside them with Help on, its box the same`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (simple) {
        expect(
          await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple')),
        ).toMatchObject({ ok: true });
        await expect(win.getByTestId('simple-buttons')).toBeVisible();
      }
      await win.evaluate(() => document.fonts.ready.then(() => undefined));
      const problem = await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        const [first] = await d.library.listPresentations();
        if (!first) return 'no placeholder presentation';
        await d.engine.dispatch({ type: 'goLive', presentationId: first.id, slideIndex: 0 });
        return '';
      });
      expect(problem).toBe('');
      const lit = '[data-clear-room="slide"] > button';
      await expect(win.locator(lit)).toHaveAttribute('data-lit', 'true');
      await expect(win.locator(lit)).toHaveAccessibleName(/^Clear slide \(on screen\)/u);
      const soft = expect.configure({ soft: true });
      const records = [];
      for (const width of WIDTHS) {
        await win.setViewportSize({ width, height: 720 });
        await help(win, false);
        const [rest] = await covers(win, [lit]);
        await help(win, true);
        const [shown] = await covers(win, [lit]);
        records.push({ width, rest, shown });
        const at = `${String(width)} Clear slide, lit`;
        soft(rest?.dimmed, `${at}: lit`).toBe(false);
        soft(
          Math.abs(rest?.off ?? 99),
          `${at}: words ${String(rest?.off)} px from the middle at rest`,
        ).toBeLessThanOrEqual(0.5);
        soft(shown?.box, `${at}: its box the same with Help on`).toEqual(rest?.box);
        soft(shown?.key, `${at}: its key shown with Help on`).not.toBeNull();
        if (shown?.key) {
          soft(shown.key.gap, `${at}: the key clear of the words`).toBeGreaterThanOrEqual(3.5);
          soft(shown.key.end, `${at}: the key inside the padding`).toBeGreaterThanOrEqual(-0.5);
          soft(Math.abs(shown.key.mid), `${at}: the key centred up and down`).toBeLessThanOrEqual(0.5);
        }
      }
      await help(win, false);
      // Its key still said at rest (its name is its aria-label, its key its aria-keyshortcuts), and still in the
      // button, see-through (help.css), never taken out of it.
      await expect(win.locator(lit)).toHaveAttribute('aria-keyshortcuts', /F2/u);
      await expect(win.locator(`${lit} > kbd`)).toHaveText('F2');
      await test.info().attach('lit-clear-centre.json', {
        body: JSON.stringify(records, null, 2),
        contentType: 'application/json',
      });
      for (const width of WIDTHS) {
        await win.setViewportSize({ width, height: 720 });
        const bar = win.getByTestId(simple ? 'simple-buttons' : 'layer-bar');
        expect(
          await bar.evaluate((b) => b.scrollWidth - b.clientWidth),
          `${String(width)}: no sideways scroll`,
        ).toBe(0);
      }
    } finally {
      await app.close();
    }
  });

/*
 * Picture in Picture lit (Take off): its icon and words in the middle from 1280 px (1440 until a-opener1280, its one
 * line's start; ui-live11's pass 2: 2 px left of the middle at 1920, padded 10 at the start and 14 at its dot's end),
 * beside its dot below 1280 px (centred there they
 * would meet it); its box Picture in Picture's at every width. A placeholder picture goes in the box, nothing else.
 */
test("Pro Mode: Take off lit has its icon and words centred from 1280 px, its box the same as Picture in Picture's", async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    const dir = mkdtempSync(join(tmpdir(), 'drashti-a27-pip-centre-'));
    const [pictureId = ''] = await importAndGetIds(win, [
      await makeTestImage(win, join(dir, 'Placeholder box.png'), { color: '#2d6a4f' }),
    ]);
    expect(pictureId).not.toBe('');
    const pip = win.getByTestId('bar-pip');
    // Its icon and words (never its dot): their middle against the box's.
    const look = () =>
      pip.evaluate((b) => {
        const round = (n: number) => Math.round(n * 10) / 10;
        const own = b.getBoundingClientRect();
        const parts: DOMRect[] = [];
        const walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          if (n instanceof SVGSVGElement) parts.push(n.getBoundingClientRect());
          else if (n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '') {
            const range = document.createRange();
            range.selectNodeContents(n);
            parts.push(...[...range.getClientRects()].filter((r) => r.width > 0));
          }
        }
        const left = Math.min(...parts.map((r) => r.left));
        const right = Math.max(...parts.map((r) => r.right));
        return {
          box: [round(own.x), round(own.width)],
          off: round((left + right) / 2 - (own.left + own.width / 2)),
        };
      });
    const soft = expect.configure({ soft: true });
    const unlit = new Map<number, number[]>();
    for (const width of WIDTHS) {
      await win.setViewportSize({ width, height: 720 });
      unlit.set(width, (await look()).box);
    }
    expect(
      await win.evaluate(
        (id) =>
          (globalThis as PageGlobals).drashti.engine.dispatch({
            type: 'showPip',
            source: { kind: 'media', mediaId: id },
          } as never),
        pictureId,
      ),
    ).toMatchObject({ ok: true });
    await expect(pip).toHaveAttribute('data-lit', 'true');
    const records = [];
    for (const width of WIDTHS) {
      await win.setViewportSize({ width, height: 720 });
      const lit = await look();
      records.push({ width, lit });
      soft(lit.box, `${String(width)}: Take off's box Picture in Picture's`).toEqual(unlit.get(width));
      if (width >= 1280)
        soft(
          Math.abs(lit.off),
          `${String(width)}: Take off's icon and words ${String(lit.off)} px from the middle`,
        ).toBeLessThanOrEqual(0.5);
    }
    await test.info().attach('pip-lit-centre.json', {
      body: JSON.stringify(records, null, 2),
      contentType: 'application/json',
    });
  } finally {
    await app.close();
  }
});
