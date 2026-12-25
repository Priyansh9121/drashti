import { expect, test } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
  slideEditorWindow,
} from '../helpers/helpers';

/*
 * How long Main stands while a PDF is saved in the slide editor, and how late Next is in the hall in that moment. A PDF
 * as a printing program makes it, words slides up in the hall, Next pressed ten times a second while it is saved.
 * Numbers only, no limit: read beside another build's, in turn.   A31_PDF_PAGES=200   A31_PDF_OUT=<folder>
 */
const OUT = process.env['A31_PDF_OUT'] ?? join('test-results', 'a31-pdf-save');
const COUNT = Number(process.env['A31_PDF_PAGES'] ?? '200');
const LINES = Number(process.env['A31_PDF_LINES'] ?? '32');

type Stands = typeof globalThis & { __stands: [number, number][] };
type Hall = typeof globalThis & { __shown: [number, string][] };

test(`a save of a PDF of ${String(COUNT)} pages, with Next pressed meanwhile`, async () => {
  test.setTimeout(480_000);
  mkdirSync(OUT, { recursive: true });
  const folder = mkdtempSync(join(tmpdir(), 'drashti-pdf-save-'));
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_NO_CONVERTER: '1' });
  const says: Record<string, unknown> = { pages: COUNT, lines: LINES, load: loadavg().map(Math.round) };
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = join(folder, 'Placeholder book.pdf');
    writeFileSync(
      file,
      Buffer.from(
        await app.evaluate(
          async ({ BrowserWindow }, [pages, lines]) => {
            const page = new BrowserWindow({ show: false });
            const body = Array.from(
              { length: pages },
              (_, p) =>
                `<div style="break-after:page"><h2>Placeholder page ${String(p + 1)}</h2>${Array.from(
                  { length: lines },
                  (_, n) =>
                    `<div>Line ${String(n + 1)} of <b>placeholder</b> words, <i>as a book</i> has them</div>`,
                ).join('')}</div>`,
            ).join('');
            await page.loadURL('about:blank');
            await page.webContents.executeJavaScript(
              `document.body.style.cssText='margin:40px;font:16px Georgia,serif';document.body.innerHTML=${JSON.stringify(body)}`,
            );
            const pdf = await page.webContents.printToPDF({ pageSize: 'A4' });
            page.destroy();
            return pdf.toString('base64');
          },
          [COUNT, LINES] as const,
        ),
        'base64',
      ),
    );
    const words = join(folder, 'Placeholder verses.txt');
    writeFileSync(
      words,
      Array.from({ length: 30 }, (_, n) => `Placeholder verse ${String(n + 1)}`).join('\n\n'),
    );
    const [, verses] = await importAndGetIds(win, [file, words]);
    if (!verses) throw new Error('not imported');
    await setUpScreen(win, 'Placeholder hall', 0);
    const out = await outputPage(app);
    await outputReady(out);
    await win.evaluate(
      (presentationId) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'goLive',
          presentationId,
          slideIndex: 0,
        }),
      verses,
    );
    await expect(out.locator('[data-slide]').last()).toBeVisible();
    await openLibrary(win);
    await win.getByTestId('presentation-row').filter({ hasText: 'Placeholder book' }).click();
    await win.getByTestId('edit-slides').click();
    const { ed, editor } = await slideEditorWindow(app, { simple: true });
    await expect(editor.getByTestId('editor-slide-thumb')).toHaveCount(COUNT, { timeout: 60_000 });
    // Every page read: none says Preparing any more.
    await expect(editor.getByText('Preparing', { exact: false })).toHaveCount(0, { timeout: 240_000 });
    await letTimePass(ed, 1500, 'what the last page brought is drawn');
    says['objects on page 1'] = await editor.locator('[data-page-words] [data-element]').count();

    await app.evaluate(() => {
      const stands: [number, number][] = [];
      (globalThis as Stands).__stands = stands;
      // Main's timers are begun on its own turn (tests/rules/e2e-tools/e2e-main-evaluate.test.ts).
      setImmediate(() => {
        let last = performance.now();
        setInterval(() => {
          const now = performance.now();
          if (now - last > 16) stands.push([Date.now(), Math.round(now - last)]);
          last = now;
        }, 2);
      });
    });
    await out.evaluate(() => {
      const shown: [number, string][] = [];
      (globalThis as Hall).__shown = shown;
      const look = () => {
        const id = [...document.querySelectorAll('[data-slide]')].at(-1)?.getAttribute('data-slide') ?? '';
        if (shown.at(-1)?.[1] !== id) shown.push([Date.now(), id]);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    /** Next ten times a second for so long, `act` in the middle of it. */
    const round = async (act: () => Promise<unknown>, ms: number) => {
      const from = await app.evaluate(() => {
        (globalThis as Stands).__stands.length = 0;
        return Date.now();
      });
      const pressed = win.evaluate(async (long) => {
        const at: number[] = [];
        const until = Date.now() + long;
        for (let n = 0; Date.now() < until; n++) {
          at.push(Date.now());
          void (globalThis as PageGlobals).drashti.engine.dispatch({
            type: n % 40 < 20 ? 'next' : 'previous',
          });
          // eslint-disable-next-line no-restricted-syntax -- the presses' own pace, ten a second, inside the window
          await new Promise((r) => setTimeout(r, 100));
        }
        return at;
      }, ms);
      await letTimePass(ed, 500, 'presses already run as the work begins');
      await act();
      const presses = await pressed;
      await letTimePass(ed, 1000, 'presses run on after it');
      const stands = (await app.evaluate(() => [...(globalThis as Stands).__stands])).map(([, long]) => long);
      const shown = (await out.evaluate(() => [...(globalThis as Hall).__shown])).filter(
        ([at]) => at >= from,
      );
      const late = presses.map((at) => (shown.find(([then]) => then >= at)?.[0] ?? Infinity) - at);
      return {
        presses: presses.length,
        shown: shown.length,
        'main stood longest': Math.max(0, ...stands),
        'main stood over 50 ms in all': stands.filter((long) => long > 50).reduce((a, b) => a + b, 0),
        'next was latest': Math.max(...late),
      };
    };
    says['nothing saved'] = await round(() => Promise.resolve(), 4000);
    for (let n = 1; n <= 3; n++) {
      await ed.getByRole('button', { name: 'Circle', exact: true }).click();
      const page = await editor.getByTestId('editor-slide').boundingBox();
      if (!page) throw new Error('no page');
      const [x, y] = [page.x + page.width * 0.2, page.y + page.height * (0.15 * n)];
      await ed.mouse.move(x, y);
      await ed.mouse.down();
      await ed.mouse.move(x + 120, y + 30, { steps: 6 });
      await ed.mouse.up();
      await ed.getByTestId('pdf-tool-stop').click();
      await expect(editor.getByTestId('editor-saved')).not.toHaveText('Saved');
      says[`save ${String(n)}`] = await round(async () => {
        const t = Date.now();
        await editor.getByTestId('save-stay').click();
        await expect(editor.getByTestId('editor-saved')).toHaveText('Saved', { timeout: 60_000 });
        says[`save ${String(n)} said after`] = Date.now() - t;
      }, 8000);
    }
  } finally {
    writeFileSync(
      join(OUT, `save-${String(COUNT)}-${String(Date.now())}.json`),
      JSON.stringify(says, null, 1),
    );
    console.log(JSON.stringify(says));
    await app.close();
  }
});
