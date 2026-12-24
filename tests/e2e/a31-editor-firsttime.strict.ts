import { expect, test, type Locator, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drawScene, volunteerDeck } from './editor-decks31';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  sizeSlideEditor,
  slideEditorClosed,
  slideEditorWindow,
} from './helpers';
import { testFfmpeg } from './stream-helpers';

/*
 * Ten everyday jobs from an empty library, by somebody who has never seen the slide editor and opens no help (the lead,
 * 24 Dec): the presses each needs, a picture at every press, and all words on the way. It judges nothing.
 *   A31_OUT=<folder>   A31_SIZE=1280x720   DRASHTI_TEST_APPEARANCE=white|black
 */
const OUT = process.env['A31_OUT'] ?? join('test-results', 'editor-firsttime');
const [WIDTH = 1280, HEIGHT = 720] = (process.env['A31_SIZE'] ?? '1280x720').split('x').map(Number);
mkdirSync(OUT, { recursive: true });
const lines: string[] = [];
const say = (words: string) => {
  lines.push(words);
  console.log(words);
  writeFileSync(join(OUT, 'walk.log'), `${lines.join('\n')}\n`);
};

test('ten everyday jobs, for the first time', async () => {
  test.setTimeout(560_000);
  const { app } = await launchApp({ DRASHTI_TEST_SEED_PLACEHOLDERS: '0', DRASHTI_TEST_NO_CONVERTER: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  win.setDefaultTimeout(6000);
  const size = { width: WIDTH, height: HEIGHT };
  await app.evaluate(({ BrowserWindow }, want) => {
    BrowserWindow.getAllWindows()
      .find((w) => /\/index\.html/u.test(w.webContents.getURL()))
      ?.setContentSize(want.width, want.height);
  }, size);
  await win.setViewportSize(size);
  const { file } = await volunteerDeck(win, 'Placeholder Sunday slides', 4);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-firsttime-'));
  const picture = await drawScene(win, join(dir, 'Placeholder hall.png'));
  const video = join(dir, 'Placeholder film.mp4');
  spawnSync(testFfmpeg() ?? '', [
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=640x360:r=25:d=3',
    video,
  ]);
  const chooses = (path: string) =>
    app.evaluate(({ dialog }, chosen) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [chosen] });
    }, path);
  await app.evaluate(
    ({ dialog }, path) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: path });
    },
    join(dir, 'Placeholder copy.pdf'),
  );

  let n = 0;
  let presses = 0;
  const shot = async (page: Page, name: string) => {
    n++;
    await letTimePass(page, 350, 'what came has come');
    const as = `${String(n).padStart(2, '0')}-${name.replace(/[^a-z0-9]+/giu, '-').toLowerCase()}.png`;
    await page.screenshot({ path: join(OUT, as), timeout: 15_000 }).catch(() => undefined);
  };
  /** One press, counted, and a picture of what it brought. */
  const press = async (page: Page, what: string, at: Locator, how: 'click' | 'dblclick' = 'click') => {
    presses += 1;
    const words =
      (
        await at
          .first()
          .textContent()
          .catch(() => '')
      )?.trim() ?? '';
    await at.first()[how]();
    say(`   ${String(presses)}. ${what}${words && words !== what ? ` [${words.slice(0, 60)}]` : ''}`);
    // Save and close: the window may go before its picture is taken.
    await shot(page, what).catch(() => undefined);
  };
  const type = async (page: Page, what: string, words: string) => {
    presses += 1;
    await page.keyboard.insertText(words);
    say(`   ${String(presses)}. types ${what}`);
    await shot(page, `typed ${what}`);
  };
  const key = async (page: Page, what: string) => {
    presses += 1;
    await page.keyboard.press(what);
    say(`   ${String(presses)}. key ${what}`);
    await shot(page, `key ${what}`);
  };
  const job = async (name: string, fn: () => Promise<void>) => {
    presses = 0;
    say(`\n${name}`);
    try {
      await fn();
      say(`   = ${String(presses)}`);
    } catch (e) {
      say(`   STUCK after ${String(presses)}: ${String(e).replace(/\s+/gu, ' ').slice(0, 260)}`);
      for (const page of app.windows()) if (!page.isClosed()) await shot(page, `stuck ${name.slice(0, 12)}`);
    }
  };
  let ed: Page = win;
  let editor: Locator = win.locator('nothing');
  const edits = async () => {
    ({ ed, editor } = await slideEditorWindow(app, { simple: true }));
    ed.setDefaultTimeout(6000);
    await sizeSlideEditor(app, ed, size);
    await shot(ed, 'the editor');
  };
  const slide = () => editor.getByTestId('editor-slide');
  const thumbs = () => editor.getByTestId('editor-slide-thumb');
  const text = (words: RegExp) => slide().locator('[data-element]').filter({ hasText: words });
  const button = (page: Page | Locator, name: string | RegExp) => page.getByRole('button', { name }).first();

  await shot(win, 'the empty window');
  await job('1. A new bhajan of three verses', async () => {
    if ((await win.getByTestId('library-sheet').count()) === 0)
      await press(win, 'Library', win.getByTestId('library-button'));
    await press(win, 'New…', button(win, /^New…/u));
    await type(win, 'its name', 'Placeholder bhajan');
    await press(win, 'the box for the words', win.getByTestId('words-text'));
    await type(
      win,
      'three verses',
      'Placeholder first line\nPlaceholder golden line\n\nPlaceholder second verse\nPlaceholder again\n\nPlaceholder third verse\nPlaceholder ending',
    );
    await press(win, 'Make slides', button(win, /^Make slides/u));
    await shot(win, 'the new bhajan');
  });
  await job('   then its slides to be changed', async () => {
    await press(win, 'Edit slides', win.getByTestId('edit-slides'));
    await edits();
  });
  await job('2. One word made gold', async () => {
    const word = await ed.evaluate(() => {
      const walk = document.createTreeWalker(
        document.querySelector('[data-testid="editor-slide"]') ?? document.body,
        NodeFilter.SHOW_TEXT,
      );
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        const at = (node.nodeValue ?? '').indexOf('golden');
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + 6);
        const r = range.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
      return null;
    });
    if (!word) throw new Error('no word');
    presses += 1;
    await ed.mouse.dblclick(word.x, word.y);
    say(`   ${String(presses)}. double-click on the word`);
    await shot(ed, 'the word double-clicked');
    say(`      chosen: “${await ed.evaluate(() => String(getSelection() ?? ''))}”`);
    await press(ed, 'Colour', editor.getByTestId('quick-colour'));
    await press(ed, 'Gold', ed.getByRole('menuitem', { name: 'Gold', exact: true }));
    const gold = await slide()
      .locator('span[data-run]')
      .evaluateAll((all) => all.map((el) => `${el.textContent}:${getComputedStyle(el).color}`));
    say(`      now: ${gold.join(' | ')}`);
    const canvas = await editor.getByTestId('editor-canvas').boundingBox();
    if (!canvas) throw new Error('no slide');
    presses += 1;
    await ed.mouse.click(canvas.x + 8, canvas.y + 8);
    say(`   ${String(presses)}. a click beside the words`);
    await shot(ed, 'beside the words');
  });
  await job('3. A picture behind the words', async () => {
    await chooses(picture);
    await press(ed, 'Background', editor.getByTestId('quick-background'));
    await press(ed, 'Picture', ed.getByRole('menuitem', { name: /picture/iu }));
    if ((await ed.getByRole('dialog').count()) > 0)
      say(`      asks: ${(await ed.getByRole('dialog').innerText()).replace(/\s+/gu, ' ').slice(0, 400)}`);
    await letTimePass(ed, 2500, 'the picture is in');
    say(`      behind: ${await slide().evaluate((el) => String(el.querySelectorAll('img').length))} picture`);
    await shot(ed, 'the picture behind');
  });
  await job('4. A slide copied and moved', async () => {
    await press(ed, 'slide 2', thumbs().nth(1));
    await press(ed, 'Copy', editor.getByTestId('slide-duplicate'));
    await press(ed, 'Move down', button(editor, /^Move (?:this slide )?down/u));
    say(
      `      said: ${(await editor.getByTestId('editor-said').textContent()) ?? ''}; slides ${String(await thumbs().count())}`,
    );
  });
  await job('5. Two slides joined into one', async () => {
    await thumbs().nth(0).click({ button: 'right' });
    presses += 1;
    await shot(ed, 'the menu of a slide');
    say(`      offers: ${(await ed.getByRole('menuitem').allTextContents()).join(' / ')}`);
    const join = ed.getByRole('menuitem', { name: /join/iu });
    if ((await join.count()) > 0) await press(ed, 'Join', join);
    else await ed.keyboard.press('Escape');
    say(
      `      slides ${String(await thumbs().count())}, words: ${(await slide().innerText()).replace(/\s+/gu, ' ')}`,
    );
  });
  await job('8. A slide saved as a PDF, or printed', async () => {
    await press(ed, 'Save as PDF…', button(editor, /PDF/u));
    await letTimePass(ed, 4000, 'the PDF is made');
    say(
      `      said: ${
        (await editor
          .getByTestId('editor-note')
          .textContent()
          .catch(() => '')) ?? ''
      }`,
    );
    await shot(ed, 'the PDF is made');
  });
  await job('6. A video put in', async () => {
    await press(ed, 'New slide', editor.getByTestId('slide-new'));
    await chooses(video);
    await press(ed, 'Add a picture', editor.getByTestId('quick-picture'));
    say(`      offers: ${(await ed.getByRole('menuitem').allTextContents()).join(' / ')}`);
    await press(ed, 'From this computer…', ed.getByRole('menuitem', { name: /computer/iu }));
    await expect(slide().locator('[data-element]').first()).toBeVisible({ timeout: 20_000 });
    await shot(ed, 'the video on the slide');
    say(`      tools: ${(await editor.getByTestId('quick-tools').innerText()).replace(/\s+/gu, ' ')}`);
  });
  await job('7. A mistake taken back after saving', async () => {
    await press(ed, 'Save', button(editor, /^Save$/u));
    await expect(editor.getByTestId('editor-saved')).toHaveText('Saved', { timeout: 20_000 });
    await press(ed, 'Undo', button(editor, /^Undo$/u));
    say(
      `      said: ${(await editor.getByTestId('editor-said').textContent()) ?? ''}; ${(await editor.getByTestId('editor-saved').textContent()) ?? ''}`,
    );
    await button(editor, /^Redo$/u).click();
  });
  await job('   back to the Library', async () => {
    await press(ed, 'Save and close', editor.getByTestId('save-slides'));
    await slideEditorClosed(app);
    await shot(win, 'the library again');
  });
  await job('9. A PowerPoint opened and one line changed', async () => {
    await chooses(file);
    await press(win, 'Import…', button(win.getByTestId('library-tools'), /^Import/u));
    await press(win, 'Files…', win.getByRole('menuitem', { name: /^Files/u }));
    await letTimePass(win, 5000, 'the file is read');
    await shot(win, 'the file is in');
    if ((await win.getByRole('dialog').count()) > 0) {
      say(
        `      says: ${(await win.getByRole('dialog').first().innerText()).replace(/\s+/gu, ' ').slice(0, 400)}`,
      );
      await press(win, 'its button', win.getByRole('dialog').first().getByRole('button').last());
    }
    await press(
      win,
      'its name',
      win.getByTestId('presentation-list').getByRole('button', { name: /Sunday/u }),
    );
    await press(win, 'Edit slides', win.getByTestId('edit-slides'));
    await edits();
    const line = await text(/Placeholder|Welcom/u)
      .first()
      .locator('[data-run]')
      .first()
      .boundingBox();
    if (!line) throw new Error('no words');
    presses += 1;
    await ed.mouse.click(line.x + line.width - 2, line.y + line.height / 2);
    say(`   ${String(presses)}. a click at the end of the line`);
    await shot(ed, 'a click at the end of the line');
    presses += 1;
    await ed.keyboard.type(' changed');
    say(`   ${String(presses)}. types one word`);
    await shot(ed, 'typed one word');
    await press(ed, 'Save and close', editor.getByTestId('save-slides'));
    await slideEditorClosed(app);
  });
  await job('10. Back in the Library', async () => {
    await shot(win, 'the library at the end');
    say(
      `      ${(
        await win
          .getByTestId('presentation-list')
          .innerText()
          .catch(() => '(no list)')
      )
        .replace(/\s+/gu, ' ')
        .slice(0, 300)}`,
    );
  });
  await app.close();
});
