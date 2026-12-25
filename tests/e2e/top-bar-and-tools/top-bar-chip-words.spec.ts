import { expect, test, type Page } from '@playwright/test';
import { ACTIVE_LAYOUTS as LAYOUTS } from '../helpers/seeing/approved-appearance-axis';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { inLayout, inLayoutTitle } from '../helpers/seeing/layouts';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * D105 (A29-OPEN-ITEMS-SWEEP; SC-HOVER-REPORT.md "Open issues" 5): at 1410 × 900 the top bar's "Lower 3rds" chip
 * wrapped onto two lines, its second line cut by the chip's foot. A chip's words are its caption under its icon in its
 * 60 px (tool-rail-placement.css, tool-rail-layout.ts toolChipCaption); where the bar has no room, tools fold into More
 * from the last, by sc-more's measured order (top-bar-fold.ts topBarRoom), never a chip cut. So every chip the bar
 * shows, More's too, has its caption on one line inside its own box, or none drawn (icon only), at every width from
 * CI's window to a wide one, in each Layout.
 */

/** Widths from CI's window to past the 1440 px words, the 1410 × 900 that showed it among them. */
const SIZES = [
  { width: 1024, height: 645 },
  { width: 1100, height: 720 },
  { width: 1280, height: 720 },
  { width: 1344, height: 720 },
  { width: 1410, height: 900 },
  { width: 1440, height: 900 },
  { width: 1512, height: 982 },
  { width: 1680, height: 1000 },
] as const;

/** Each chip in the top bar's tools with a caption drawn: its rows of words and how far they reach past the chip. */
const chipWords = (win: Page) =>
  win.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        ".placed-tools[data-tool-placement='rail'] :is(.placed-tool-trigger, .placed-tool-more)",
      ),
    ]
      .filter((chip) => chip.getClientRects().length > 0 && !chip.closest('[role="menu"]'))
      .flatMap((chip) => {
        // A tool's caption, or More's own word (its count of folded states is not words).
        const name =
          chip.querySelector<HTMLElement>('.placed-tool-name') ??
          chip.querySelector<HTMLElement>(':scope > span:not([data-testid])');
        if (!name) return [];
        const range = document.createRange();
        range.selectNodeContents(name);
        const glyphs = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
        const style = getComputedStyle(name);
        if (glyphs.length === 0 || style.visibility === 'hidden' || style.getPropertyValue('clip') !== 'auto')
          return [];
        const box = chip.getBoundingClientRect();
        // Its words' width on one line, in its own type, for the failure's message.
        const probe = document.createElement('span');
        probe.textContent = name.textContent;
        probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${style.font};letter-spacing:${style.letterSpacing}`;
        document.body.append(probe);
        const natural = probe.getBoundingClientRect().width;
        probe.remove();
        return [
          {
            chip: chip.dataset['testid'] ?? chip.getAttribute('aria-label') ?? '?',
            words: name.textContent.trim(),
            room: `${natural.toFixed(1)} px of words, ${String(name.clientWidth)} px for them in a ${box.width.toFixed(0)} px chip`,
            rows: new Set(glyphs.map((r) => Math.round((r.top + r.bottom) / 2))).size,
            over: Math.round(
              Math.max(
                0,
                ...glyphs.map((r) =>
                  Math.max(box.top - r.top, r.bottom - box.bottom, box.left - r.left, r.right - box.right),
                ),
              ),
            ),
          },
        ];
      }),
  );

for (const layout of LAYOUTS)
  test(`each approved rail tile’s words on one line inside it, from 1024 to 1680 px${inLayoutTitle(layout)}`, async () => {
    inLayout(layout);
    test.setTimeout(180_000);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await expect(win.getByTestId('simple-mode')).toHaveCount(0);
      const found: string[] = [];
      for (const size of SIZES) {
        await sizeOperatorWindow(app, win, size);
        const at = `${String(size.width)} × ${String(size.height)}`;
        // The fold is measured after layout (top-bar-fold.ts): read the chips once two reads agree.
        let last = '';
        await expect
          .poll(
            async () => {
              const now = JSON.stringify(await chipWords(win));
              const same = now === last;
              last = now;
              return same;
            },
            { message: `${at}: the top bar settled` },
          )
          .toBe(true);
        const chips = await chipWords(win);
        expect(chips.length, `${at}: chips with words`).toBeGreaterThan(0);
        for (const chip of chips)
          if (chip.rows !== 1 || chip.over > 0)
            found.push(
              `${at} ${chip.chip} "${chip.words}": ${String(chip.rows)} lines, ${String(chip.over)} px past it (${chip.room})`,
            );
      }
      expect(found, 'each chip’s words on one line inside it').toEqual([]);
    } finally {
      await app.close();
    }
  });
