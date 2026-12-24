import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  sizeSlideEditor,
  slideEditorWindow,
} from './helpers';
import { generatedPdf } from './pdf-tools-fixtures';

/*
 * How soon the slide editor answers with a PDF in it: opening, turning to another page, a tool's press and a mark's
 * first ink, with 5 pages and with 300. Numbers only, no limit: read beside another build's, in turn.
 *   A31_PDF_PAGES=5,300   A31_PDF_CPU=4 (the editor's page slowed)   A31_PDF_OUT=<folder>
 */
const OUT = process.env['A31_PDF_OUT'] ?? join('test-results', 'a31-pdf-pace');
const SIZES = (process.env['A31_PDF_PAGES'] ?? '5,300').split(',').map(Number);
const CPU = Number(process.env['A31_PDF_CPU'] ?? '1');
interface Pace {
  press: number[];
  long: number[];
  ink: number | null;
}
type WithPace = typeof globalThis & { __pace: Pace };
const watch = (ed: Page) =>
  ed.evaluate(() => {
    const pace: Pace = { press: [], long: [], ink: null };
    (globalThis as WithPace).__pace = pace;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        if (e.name === 'click' || e.name === 'pointerdown') pace.press.push(Math.round(e.duration));
    }).observe({ type: 'event', durationThreshold: 16 } as PerformanceObserverInit);
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) pace.long.push(Math.round(e.duration));
    }).observe({ type: 'longtask' });
    let first = 0;
    window.addEventListener(
      'pointerdown',
      () => {
        first = 0;
        pace.ink = null;
      },
      true,
    );
    window.addEventListener(
      'pointermove',
      (e) => {
        if (first || (e.buttons & 1) === 0) return;
        first = e.timeStamp;
        const look = () => {
          if (!document.querySelector('[data-testid="pdf-mark-preview"]')) {
            requestAnimationFrame(look);
            return;
          }
          requestAnimationFrame(() => {
            pace.ink = Math.round(performance.now() - first);
          });
        };
        requestAnimationFrame(look);
      },
      true,
    );
  });
const take = (ed: Page) =>
  ed.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 300));
    const pace = (globalThis as WithPace).__pace;
    const was = { press: pace.press.splice(0), long: pace.long.splice(0), ink: pace.ink };
    return { ...was, worst: Math.max(0, ...was.press), held: was.long.reduce((a, b) => a + b, 0) };
  });

for (const count of SIZES)
  test(`the editor's pace with a PDF of ${String(count)} pages`, async () => {
    test.setTimeout(420_000);
    mkdirSync(OUT, { recursive: true });
    const folder = mkdtempSync(join(tmpdir(), 'drashti-pdf-pace-'));
    const file = join(folder, 'Placeholder pages.pdf');
    writeFileSync(
      file,
      generatedPdf(
        Array.from({ length: count }, (_, i) => ({
          width: 595,
          height: 842,
          marker: `Placeholder page ${String(i + 1)}`,
          oldWords: `Page ${String(i + 1)}`,
          paragraphLines: Array.from(
            { length: 12 },
            (_, n) => `Placeholder line ${String(n + 1)} of words on this page`,
          ),
        })),
      ),
    );
    const says: Record<string, unknown> = { count, cpu: CPU, load: loadavg().map(Math.round) };
    const { app } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      let t = Date.now();
      await importAndGetIds(win, [file]);
      says['importMs'] = Date.now() - t;
      await openLibrary(win);
      await win.getByTestId('presentation-row').filter({ hasText: 'Placeholder pages' }).click();
      await expect(win.getByTestId('edit-slides')).toBeVisible();
      t = Date.now();
      await win.getByTestId('edit-slides').click();
      const { ed, editor } = await slideEditorWindow(app);
      says['openMs'] = Date.now() - t;
      await expect(editor.getByTestId('editor-slide-thumb')).toHaveCount(count, { timeout: 60_000 });
      says['listMs'] = Date.now() - t;
      says['listed'] = await ed.evaluate(() => ({
        elements: document.querySelectorAll('*').length,
        heapMb: Math.round(
          (performance as Performance & { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / 1e6,
        ),
      }));
      await sizeSlideEditor(app, ed, { width: 1280, height: 800 });
      if (CPU > 1)
        await (await ed.context().newCDPSession(ed)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
      // The first pages are ready; the rest are read behind.
      await ed.waitForTimeout(1500);
      await watch(ed);
      const turns: number[] = [];
      for (const at of [1, 2, 3, 0, 2]) {
        await editor.getByTestId('editor-slide-thumb').nth(at).click();
        turns.push((await take(ed)).worst);
      }
      says['turnMs'] = turns;
      const tab = ed.getByRole('tab', { name: /^PDF pages$|^This PDF$/u });
      await tab.click();
      says['tabMs'] = (await take(ed)).worst;
      const inks: (number | null)[] = [];
      const kept: number[] = [];
      for (let n = 0; n < 3; n++) {
        if ((await ed.getByTestId('pdf-draw').getAttribute('aria-pressed')) !== 'true') {
          await ed.getByTestId('pdf-draw').click();
          await take(ed);
        }
        const canvas = await ed.getByTestId('editor-canvas').boundingBox();
        if (!canvas) throw new Error('no page');
        const x = canvas.x + 60 + n * 40,
          y = canvas.y + 120 + n * 40;
        await ed.mouse.move(x, y);
        await ed.mouse.down();
        for (let i = 1; i <= 12; i++) await ed.mouse.move(x + i * 5, y + (i % 4) * 4);
        const held = await take(ed);
        inks.push(held.ink);
        await ed.mouse.up();
        kept.push((await take(ed)).held);
      }
      says['firstInkMs'] = inks;
      says['afterLetGoHeldMs'] = kept;
      const before = Date.now();
      await ed.getByRole('button', { name: 'Undo', exact: true }).click();
      says['undoMs'] = (await take(ed)).worst;
      says['undoWait'] = Date.now() - before - 300;
    } finally {
      says['loadAfter'] = loadavg().map(Math.round);
      console.log(`PACE ${JSON.stringify(says)}`);
      writeFileSync(
        join(OUT, `pace-${String(count)}-cpu${String(CPU)}-${String(Date.now())}.json`),
        JSON.stringify(says, null, 1),
      );
      await app.close();
    }
  });
