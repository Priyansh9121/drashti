import { expect, test } from '@playwright/test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

/*
 * What each window starts with (alpha.28, the owner's "The app should also become more efficient and faster"): the
 * JavaScript a built page loads before it can draw, its own script and every module it preloads, read from out/renderer
 * as built. Less starts sooner, each time a window opens, and phones fetch their pages over the mandir's Wi-Fi.
 * Each page stays under its budget: alpha.28's own figure with a quarter more room for the work still to come, and
 * never above alpha.27's. The operator keeps only 5% over its measured figure after its rare panels were deferred.
 * A page added later, until it has a line here, stays under the hall screen's budget.
 * Files only: no Drashti is started.
 */

const BUILT = resolve('out/renderer');

/** Each page's start-up JavaScript in KB (1,024 bytes): alpha.27's as built (31f408f5e), and alpha.28's budget. */
const PAGES: Record<string, { alpha27: number; budget: number }> = {
  'index.html': { alpha27: 4112, budget: 2348 },
  'output.html': { alpha27: 1715, budget: 1050 },
  'stream.html': { alpha27: 1635, budget: 1000 },
  'node.html': { alpha27: 1725, budget: 1100 },
  'stage-display.html': { alpha27: 1597, budget: 1000 },
  'slide-editor.html': { alpha27: 2619, budget: 1650 },
  'tools.html': { alpha27: 1516, budget: 950 },
  'lower-thirds.html': { alpha27: 1232, budget: 750 },
  'remote.html': { alpha27: 1806, budget: 1150 },
  'chat.html': { alpha27: 1035, budget: 600 },
  'pair.html': { alpha27: 908, budget: 500 },
  'camera.html': { alpha27: 856, budget: 500 },
  'lock.html': { alpha27: 735, budget: 400 },
  'access-list.html': { alpha27: 812, budget: 450 },
  'gallery.html': { alpha27: 1102, budget: 650 },
  'zoom.html': { alpha27: 631, budget: 300 },
  'audio.html': { alpha27: 388, budget: 300 },
  'stream-sound.html': { alpha27: 414, budget: 300 },
  'display-copy.html': { alpha27: 218, budget: 150 },
  'sharpen.html': { alpha27: 217, budget: 150 },
  'pdf.html': { alpha27: 3288, budget: 2400 },
  'pdf-export.html': { alpha27: 4993, budget: 3450 },
};

/** A page added after these, until it has its own line: the hall screen's budget. */
const NEW_PAGE_BUDGET = PAGES['output.html']?.budget ?? 0;

/** A built page's start-up JavaScript in KB: its scripts and preloaded modules, each counted once. */
function startKb(page: string): number {
  const html = readFileSync(join(BUILT, page), 'utf8');
  const files = new Set(
    [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="\.?\/?(assets\/[^"]+\.js)"/gu)].map(
      (m) => m[1] ?? '',
    ),
  );
  let bytes = 0;
  for (const f of files) bytes += statSync(join(BUILT, f)).size;
  return Math.round(bytes / 1024);
}

test('no page’s budget is above alpha.27’s figure for it', () => {
  for (const [page, { alpha27, budget }] of Object.entries(PAGES))
    expect(budget, `${page}: alpha.27 started with ${String(alpha27)} KB`).toBeLessThanOrEqual(alpha27);
});

test('each window starts with no more JavaScript than its budget', () => {
  const pages = readdirSync(BUILT).filter((n) => n.endsWith('.html'));
  expect(pages, 'the built pages').toContain('index.html');
  const over: string[] = [];
  for (const page of pages) {
    const budget = PAGES[page]?.budget ?? NEW_PAGE_BUDGET;
    const kb = startKb(page);
    console.log(`${page}: ${String(kb)} KB (budget ${String(budget)} KB)`);
    if (kb > budget) over.push(`${page} ${String(kb)} KB, over its ${String(budget)} KB`);
  }
  expect(over).toEqual([]);
});
