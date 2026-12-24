import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchApp, operatorPage, operatorReady, letTimePass, slideEditorWindow } from './helpers';
import { generatedPdf, type GeneratedPage } from './pdf-tools-fixtures';

/* A first look at every window a volunteer meets with a PDF: pictures and the words on every button. */
const OUT = process.env['A31_PDF_OUT'] ?? join('test-results', 'a31-pdf-walk');
const pagesOf = (count: number, name: string): GeneratedPage[] =>
  Array.from({ length: count }, (_, i) => ({
    width: 595,
    height: 842,
    marker: `${name} page ${String(i + 1)}`,
    oldWords: `Page ${String(i + 1)}`,
  }));
const words = async (at: Locator): Promise<string[]> =>
  at.evaluate((root) =>
    [
      ...root.querySelectorAll<HTMLElement>(
        'button, input, select, textarea, [role="tab"], [role="menuitem"]',
      ),
    ]
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => {
        const r = el.getBoundingClientRect();
        const name = el.getAttribute('aria-label') ?? el.innerText.trim();
        const off = (el as HTMLButtonElement).disabled ? ' [off]' : '';
        return `${el.tagName.toLowerCase()} "${name}"${off} ${String(Math.round(r.width))}x${String(Math.round(r.height))}`;
      }),
  );

test('every window a PDF meets, as it is today', async () => {
  test.setTimeout(420_000);
  mkdirSync(OUT, { recursive: true });
  const folder = mkdtempSync(join(tmpdir(), 'drashti-pdf-walk-'));
  const first = join(folder, 'Placeholder programme.pdf');
  const second = join(folder, 'Placeholder second.pdf');
  writeFileSync(first, generatedPdf(pagesOf(9, 'Programme')));
  writeFileSync(second, generatedPdf(pagesOf(3, 'Second')));
  const log: string[] = [];
  const say = (line: string) => {
    log.push(line);
    console.log(line);
  };
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_NO_CONVERTER: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const shot = async (page: Page, name: string) => {
      await letTimePass(page, 500, 'what opened has settled');
      await page.screenshot({ path: join(OUT, `${name}.png`) });
      say(`--- ${name}`);
    };
    await shot(win, '01-start');
    await win.getByTestId('library-button').click();
    await shot(win, '02-library');
    await win.getByRole('button', { name: 'Import…', exact: true }).click();
    await shot(win, '03-import-menu');
    say((await words(win.locator('body'))).join('\n'));
    await app.evaluate(
      ({ dialog }, paths) => {
        dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: paths });
      },
      [first, second],
    );
    await win.getByRole('menuitem', { name: 'Files…' }).click();
    await expect(
      win.getByTestId('presentation-row').filter({ hasText: 'Placeholder programme' }),
    ).toBeVisible({
      timeout: 60_000,
    });
    await shot(win, '04-imported');
    await win.getByTestId('presentation-row').filter({ hasText: 'Placeholder programme' }).click();
    await shot(win, '05-chosen');
    await win.getByTestId('edit-slides').click();
    const { ed, editor } = await slideEditorWindow(app);
    await shot(ed, '06-editor-opens');
    say((await words(editor)).join('\n'));
    for (const tab of ['Words', 'Insert', 'Arrange', 'Design', 'Motion', 'Slides', 'PDF pages']) {
      await ed.getByRole('tab', { name: tab, exact: true }).click();
      await shot(ed, `07-tab-${tab.replace(' ', '-').toLowerCase()}`);
      say((await words(ed.getByTestId('editor-ribbon'))).join('\n'));
    }
    for (const [button, dialogId] of [
      ['Crop page…', 'pdf-crop-dialog'],
      ['Insert pages…', 'pdf-insert-dialog'],
      ['Extract pages…', 'pdf-pages-dialog'],
      ['Replace page…', 'pdf-insert-dialog'],
      ['Hand-out…', 'pdf-handout-dialog'],
    ] as const) {
      await ed.getByRole('button', { name: button, exact: true }).click();
      const dialog = ed.getByTestId(dialogId);
      await expect(dialog).toBeVisible();
      await shot(ed, `08-${button.replace(/\W+/gu, '-').toLowerCase()}`);
      say((await words(dialog)).join('\n'));
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(dialog).toHaveCount(0);
    }
    await ed.getByRole('button', { name: 'Make a slide…', exact: true }).click();
    await shot(ed, '08-make-a-slide');
    await ed.keyboard.press('Escape');
    for (const [w, h] of [
      [1024, 700],
      [1440, 900],
      [1920, 1080],
    ] as const) {
      await app.evaluate(
        ({ BrowserWindow }, size) => {
          BrowserWindow.getAllWindows()
            .find((b) => b.webContents.getURL().includes('slide-editor.html'))
            ?.setContentSize(size[0], size[1]);
        },
        [w, h] as [number, number],
      );
      await ed.setViewportSize({ width: w, height: h });
      await shot(ed, `09-pdf-tab-${String(w)}`);
    }
  } finally {
    writeFileSync(join(OUT, 'words.txt'), log.join('\n'));
    await app.close();
  }
});
