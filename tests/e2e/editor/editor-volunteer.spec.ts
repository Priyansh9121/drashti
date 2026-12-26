import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { TYPO, volunteerDeck } from './editor-decks';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  sizeSlideEditor,
  slideEditorClosed,
  slideEditorWindow,
  type PageGlobals,
} from '../helpers/helpers';
import { inspectPdf } from '../pdf/pdf-export-oracle';
import { engineState, goLive } from '../helpers/shows/placeholder-slides';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * The slide editor as somebody opens it who has only ever typed a letter (alpha.31; the owner: "even a laymen should
 * understand"): a PowerPoint file's slides, the one row of tools that follows what is chosen, and no All tools. Every
 * press is counted, and what the window says is read as he reads it.
 */

const NAME = 'Placeholder Sunday slides';
const slideOf = (editor: Locator) => editor.getByTestId('editor-slide');
const thumbs = (editor: Locator) => editor.getByTestId('editor-slide-thumb');
const said = (editor: Locator) => editor.getByTestId('editor-said');

/** A PowerPoint file's slides open in the editor; or, given `song`, slides of these words. */
async function open(count = 10, song?: string) {
  const { app } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const { file, picture } = await volunteerDeck(win, NAME, count);
  const words = join(dirname(file), 'Placeholder bhajan.txt');
  if (song) writeFileSync(words, song);
  const [id = ''] = await importAndGetIds(win, [song ? words : file]);
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: song ? 'Placeholder bhajan' : NAME })
    .first()
    .click();
  await win.getByTestId('edit-slides').click();
  const { ed, editor } = await slideEditorWindow(app, { simple: true });
  await sizeSlideEditor(app, ed, { width: 1280, height: 800 });
  let presses = 0;
  /** One press of the mouse, counted. */
  const press = async (what: Locator) => {
    presses += 1;
    await what.click();
  };
  const counted = () => {
    const was = presses;
    presses = 0;
    return was;
  };
  return { app, win, id, ed, editor, picture, press, counted };
}

/** The computer's own box for choosing a file, answered with this one. */
const chooses = (app: ElectronApplication, file: string) =>
  app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
  }, file);

/** The computer's own box for saving a file, answered with this one. */
const savesAs = (app: ElectronApplication, file: string) =>
  app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath });
  }, file);

/** Where the words end in the window: just after the first `until` letters of the first line that holds them. */
const after = (page: Page, words: string, until: number) =>
  page.evaluate(
    ([text, end]) => {
      const walk = document.createTreeWalker(
        document.querySelector('[data-testid="editor-slide"]') ?? document.body,
        NodeFilter.SHOW_TEXT,
      );
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        const at = (node.nodeValue ?? '').indexOf(text);
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(node, at + end - 1);
        range.setEnd(node, at + end);
        const box = range.getBoundingClientRect();
        return { x: box.right - 1, y: box.top + box.height / 2 };
      }
      throw new Error(`No “${text}” on the slide`);
    },
    [words, until] as const,
  );

test('a volunteer mends, colours, fills, orders and saves a PowerPoint’s slides, each in a press or two', async () => {
  test.setTimeout(180_000);
  const { app, win, ed, editor, picture, press, counted } = await open();
  const took: Record<string, number> = {};
  const state = editor.getByTestId('editor-saved');
  await expect(state).toHaveText('Saved');
  await expect(editor.getByTestId('save-slides')).toHaveText(/^Close/u);
  await expect(editor.getByRole('tablist', { name: 'The editor’s groups' })).toHaveCount(0);
  await expect(editor.getByTestId('inspector')).toHaveCount(0);

  await test.step('a wrong letter: a click where it is missing, and the letter', async () => {
    const at = await after(ed, TYPO, 'Welcom'.length);
    await ed.mouse.click(at.x, at.y);
    await expect(editor.getByTestId('quick-tools')).toHaveAttribute('data-for', 'text');
    await ed.keyboard.type('e');
    await expect(slideOf(editor)).toContainText('Welcome everybody to the placeholder hall');
    await expect(state).toHaveText('Not saved yet');
    await expect(editor.getByTestId('save-slides')).toHaveAccessibleName('Save and close');
    took['spelling'] = 1;
    await ed.keyboard.press('Escape');
  });

  const title = slideOf(editor).locator('[data-element]').filter({ hasText: 'everybody to the' });
  await test.step('the words larger, and gold', async () => {
    counted();
    const size = () =>
      title.evaluate((el) => parseFloat(getComputedStyle(el.querySelector('span') ?? el).fontSize));
    const before = await size();
    await press(editor.getByTestId('quick-bigger'));
    await expect.poll(size).toBeGreaterThan(before);
    took['bigger'] = counted();
    await press(editor.getByTestId('quick-colour'));
    await press(ed.getByRole('menuitem', { name: 'Gold', exact: true }));
    await expect(title.locator('span').first()).toHaveCSS('color', 'rgb(245, 189, 61)');
    took['colour'] = counted();
    // Words chosen: tools for words, and none for pictures.
    for (const id of ['quick-fill', 'quick-crop', 'quick-front'])
      await expect(editor.getByTestId(id)).toHaveCount(0);
  });

  await test.step('a picture put in, moved and made larger', async () => {
    await chooses(app, picture);
    // The words are still chosen: what can be added is one press away all the same, first in the row.
    await expect(editor.getByTestId('quick-tools').getByRole('button').first()).toHaveAccessibleName('Add');
    await press(editor.getByTestId('quick-add'));
    await press(ed.getByRole('menuitem', { name: 'Picture or video from this computer…' }));
    const added = slideOf(editor).locator('img[data-element]');
    await expect(added).toHaveCount(1);
    await expect(editor.getByTestId('quick-tools')).toHaveAttribute('data-for', 'image');
    took['picture'] = counted();
    for (const id of ['quick-bold', 'quick-size']) await expect(editor.getByTestId(id)).toHaveCount(0);
    // Two things here are called Delete: each says what it takes away.
    await expect(editor.getByTestId('quick-delete')).toHaveAttribute('title', 'Delete this picture');
    await expect(editor.getByTestId('slide-delete')).toHaveAttribute('title', 'Delete this slide');
    await expect(editor.getByRole('navigation', { name: 'Slides' }).getByText('This slide')).toBeVisible();
    const box = async () => {
      const at = await added.boundingBox();
      if (!at) throw new Error('No picture');
      return at;
    };
    const drag = async (from: { x: number; y: number }, by: { x: number; y: number }) => {
      await ed.mouse.move(from.x, from.y);
      await ed.mouse.down();
      await ed.mouse.move(from.x + by.x / 2, from.y + by.y / 2, { steps: 4 });
      await ed.mouse.move(from.x + by.x, from.y + by.y, { steps: 4 });
      await ed.mouse.up();
    };
    const first = await box();
    await drag({ x: first.x + first.width / 2, y: first.y + first.height / 2 }, { x: 90, y: 40 });
    await expect.poll(async () => (await box()).x).toBeGreaterThan(first.x + 40);
    const corner = await editor.getByTestId('handle-se').boundingBox();
    if (!corner) throw new Error('No corner to drag');
    expect(
      Math.min(corner.width, corner.height),
      'a corner is large enough to take hold of',
    ).toBeGreaterThanOrEqual(12);
    const moved = await box();
    await drag({ x: corner.x + corner.width / 2, y: corner.y + corner.height / 2 }, { x: -120, y: -80 });
    await expect.poll(async () => (await box()).width).toBeLessThan(moved.width - 50);
    took['move and size'] = 2;
  });

  await test.step('slides: one out, one moved, one copied, each said in a line, and the one Undo', async () => {
    // Its first line: its number is written under it, and changes as it moves.
    const heading = async (at: number) => (await thumbs(editor).nth(at).innerText()).split('\n')[0];
    await press(thumbs(editor).nth(3));
    await press(editor.getByTestId('slide-delete'));
    await expect(thumbs(editor)).toHaveCount(9);
    await expect(said(editor)).toContainText('deleted');
    took['a slide out'] = counted();
    await press(thumbs(editor).nth(4));
    const moving = await heading(4);
    await press(editor.getByTestId('slide-up'));
    await expect.poll(() => heading(3)).toBe(moving);
    await expect(said(editor)).toHaveText('Slide 5 is now slide 4.');
    took['order'] = counted();
    await press(editor.getByTestId('slide-duplicate'));
    await expect(thumbs(editor)).toHaveCount(10);
    took['copy'] = counted();
    // The one Undo, at the top, takes back just that.
    await editor.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(thumbs(editor)).toHaveCount(9);
    await editor.getByRole('button', { name: 'Redo', exact: true }).click();
    await expect(thumbs(editor)).toHaveCount(10);
  });

  await test.step('a new slide says where to write', async () => {
    counted();
    await press(editor.getByTestId('slide-new'));
    await press(editor.getByRole('button', { name: 'Click here to write' }));
    await ed.keyboard.type('Placeholder words of my own');
    await expect(slideOf(editor)).toContainText('Placeholder words of my own');
    took['a slide with words'] = counted();
    await ed.keyboard.press('Escape');
    await ed.keyboard.press('Escape');
  });

  await test.step('how it comes in, and three steps back', async () => {
    counted();
    const said = editor.getByText('Fade for this slide.');
    await press(editor.getByRole('button', { name: 'Slide changes…' }));
    await press(ed.locator('[data-testid="transition-gallery"] [data-kind="dissolve"]'));
    await expect(said).toBeVisible();
    took['comes in'] = counted();
    const count = await thumbs(editor).count();
    const undo = editor.getByRole('button', { name: 'Undo', exact: true });
    await press(undo);
    await expect(said).toHaveCount(0);
    await press(undo);
    await press(undo);
    await expect(thumbs(editor)).toHaveCount(count - 1);
    took['three steps back'] = counted();
  });

  await test.step('saved, and in the list', async () => {
    await press(editor.getByTestId('save-slides'));
    await slideEditorClosed(app);
    took['save'] = counted();
    await expect(win.getByTestId('undo-removal')).toContainText(NAME);
    await win.getByTestId('edit-slides').click();
    const again = await slideEditorWindow(app, { simple: true });
    await expect(slideOf(again.editor)).toContainText('Welcome everybody to the placeholder hall');
    await expect(again.editor.getByTestId('editor-saved')).toHaveText('Saved');
  });
  console.log(`presses: ${JSON.stringify(took)}`);
  for (const [what, presses] of Object.entries(took))
    expect(presses, what).toBeLessThanOrEqual(what === 'three steps back' ? 3 : 2);
  await app.close();
});

test('a bhajan’s slides, by somebody who opens no help: one word gold, two slides one, a picture behind, a video, a PDF', async () => {
  test.setTimeout(240_000);
  const { app, ed, editor, picture, press, counted } = await open(
    2,
    'Placeholder first golden line\n\nPlaceholder second verse\n\nPlaceholder third verse\n',
  );
  const dir = dirname(picture);
  const undo = editor.getByRole('button', { name: 'Undo', exact: true });

  await test.step('a double-click on a word chooses it, chosen before or not, and gold is for it alone', async () => {
    const chosen = () => ed.evaluate(() => String(getSelection()));
    const at = await after(ed, 'golden', 3);
    await ed.mouse.dblclick(at.x, at.y);
    await expect.poll(chosen).toBe('golden');
    await ed.keyboard.press('Escape');
    await ed.mouse.click(at.x, at.y);
    await letTimePass(ed, 700, 'slower than a double-click with it: the words are only chosen by now');
    await ed.mouse.dblclick(at.x, at.y);
    await expect.poll(chosen).toBe('golden');
    await letTimePass(ed, 700, 'the words were open before: in them the system chooses');
    const other = await after(ed, 'first', 3);
    await ed.mouse.dblclick(other.x, other.y);
    await expect.poll(chosen).toBe('first');
    // Windows takes the space after it too, as its second press goes down: on a Mac the test does.
    await ed.mouse.click(at.x, at.y);
    await ed.mouse.down({ clickCount: 2 });
    await ed.evaluate(() => {
      const words = getSelection();
      if (!/\s$/u.test(String(words))) words?.modify('extend', 'forward', 'character');
    });
    await expect.poll(chosen).toBe('golden ');
    await ed.mouse.up({ clickCount: 2 });
    await expect.poll(chosen).toBe('golden');
    await press(editor.getByTestId('quick-colour'));
    await press(ed.getByRole('menuitem', { name: 'Gold', exact: true }));
    expect(counted()).toBe(2);
    await ed.keyboard.press('Escape');
    const runs = slideOf(editor).locator('[data-run]');
    const gold = await runs.filter({ hasText: /^golden$/u }).evaluate((el) => getComputedStyle(el).color);
    expect(gold).not.toBe('rgb(255, 255, 255)');
    expect(
      await runs.filter({ hasText: 'Placeholder first' }).evaluate((el) => getComputedStyle(el).color),
    ).toBe('rgb(255, 255, 255)');
  });

  await test.step('two slides made one, from a slide’s menu and with Choose; Undo parts them again', async () => {
    await thumbs(editor).first().click({ button: 'right' });
    await ed.getByRole('menuitem', { name: 'Join with the slide after it' }).click();
    await expect(thumbs(editor)).toHaveCount(2);
    await expect(said(editor)).toContainText('2 slides are now one: slide 1.');
    await expect(slideOf(editor)).toContainText('golden');
    await expect(slideOf(editor)).toContainText('Placeholder second verse');
    await expect(slideOf(editor).locator('[data-element]')).toHaveCount(1);
    await undo.click();
    await expect(thumbs(editor)).toHaveCount(3);
    await press(editor.getByTestId('slides-choose'));
    await expect(editor.getByTestId('slide-join')).toHaveCount(0);
    await press(thumbs(editor).nth(1));
    await press(thumbs(editor).nth(2));
    await press(editor.getByTestId('slide-join'));
    await expect(thumbs(editor)).toHaveCount(2);
    await expect(slideOf(editor)).toContainText('Placeholder third verse');
    await expect(editor.getByTestId('slide-join')).toHaveCount(0);
  });

  await test.step('a picture from this computer behind the words', async () => {
    counted();
    await chooses(app, picture);
    await press(editor.getByTestId('quick-background'));
    await press(ed.getByRole('menuitem', { name: 'Picture from this computer…' }));
    await expect(slideOf(editor).locator('img')).toHaveCount(1, { timeout: 15_000 });
    expect(counted()).toBe(2);
    await expect(slideOf(editor)).toContainText('Placeholder second verse');
  });

  await test.step('all the slides in a PDF, to print or to send', async () => {
    const pdf = join(dir, 'Placeholder bhajan.pdf');
    await savesAs(app, pdf);
    await press(editor.getByTestId('quick-pdf'));
    await expect(editor.getByTestId('editor-note')).toContainText('Open that file to print it', {
      timeout: 30_000,
    });
    expect(existsSync(pdf)).toBe(true);
  });
  await test.step('a video from this computer, on a slide of its own', async () => {
    counted();
    const film = join(dir, 'Placeholder film.mp4');
    const made = ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=2'];
    spawnSync(testFfmpeg() ?? '', [...made, '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', film]);
    await chooses(app, film);
    await press(editor.getByTestId('slide-new'));
    await press(editor.getByTestId('quick-picture'));
    await press(ed.getByRole('menuitem', { name: 'From this computer…' }));
    // Its own picture, not a dark box: this window made it.
    await expect(slideOf(editor).locator('img[data-still]')).toBeVisible({ timeout: 30_000 });
    await expect(editor.getByTestId('quick-tools')).toHaveAttribute('data-for', 'image');
    await expect(thumbs(editor).nth(2).locator('img[data-still]')).toBeAttached();
    // Turned and stretched like a picture, but nothing is cut off a video here.
    await expect(editor.getByTestId('quick-crop')).toHaveCount(0);
    expect(counted()).toBe(3);
  });

  await test.step('on paper the video is its still picture, made for it where no window has shown the video', async () => {
    const stills = join(await app.evaluate(({ app: it }) => it.getPath('userData')), 'Media', 'stills');
    for (const still of readdirSync(stills)) rmSync(join(stills, still));
    const pdf = join(dir, 'Placeholder with a film.pdf');
    await savesAs(app, pdf);
    await ed.keyboard.press('Escape');
    await press(editor.getByTestId('quick-pdf'));
    await expect(editor.getByTestId('editor-note')).toContainText('Placeholder with a film', {
      timeout: 60_000,
    });
    const page = (await inspectPdf(pdf))[2];
    if (!page) throw new Error('No third page');
    // Pure red, blue and green are the film's own: the picture behind the words has none of them.
    const at = (red: number, green: number, blue: number) => {
      let found = 0;
      for (let i = 0; i < page.pixels.length; i += 4)
        if (
          Math.abs((page.pixels[i] ?? 0) - red) < 40 &&
          Math.abs((page.pixels[i + 1] ?? 0) - green) < 40 &&
          Math.abs((page.pixels[i + 2] ?? 0) - blue) < 40
        )
          found += 1;
      return found;
    };
    expect([at(255, 0, 0), at(0, 255, 0), at(0, 0, 255)].every((many) => many > 1_000)).toBe(true);
    expect(readdirSync(stills)).toHaveLength(1);
  });

  await test.step('a video whose copy stopped part-way is refused in words, not a dark box on the slide', async () => {
    const whole = readFileSync(join(dir, 'Placeholder film.mp4'));
    const cut = join(dir, 'Placeholder cut film.mp4');
    writeFileSync(cut, whole.subarray(0, Math.floor(whole.length / 2)));
    await chooses(app, cut);
    await editor.getByTestId('slide-new').click();
    await expect(thumbs(editor)).toHaveCount(4);
    await editor.getByTestId('quick-picture').click();
    await ed.getByRole('menuitem', { name: 'From this computer…' }).click();
    await expect(editor.getByTestId('editor-note')).toContainText('Copy it again', { timeout: 30_000 });
    await expect(slideOf(editor).locator('[data-still]')).toHaveCount(0);
  });

  await test.step('while a video comes in, closing asks; a save pressed meanwhile is done, though the video fails', async () => {
    const state = editor.getByTestId('editor-saved');
    await editor.getByTestId('save-stay').click();
    await expect(state).toHaveText('Saved');
    // A slow stick, stood in for: the answer comes when the test says so.
    await app.evaluate(({ ipcMain }) => {
      const wait = globalThis as unknown as { filmFails?: () => void };
      ipcMain.removeHandler('slideeditor:add-picture');
      ipcMain.handle(
        'slideeditor:add-picture',
        () =>
          new Promise((resolve) => {
            wait.filmFails = () => resolve({ ok: false, message: 'Placeholder: the stick was taken out.' });
          }),
      );
    });
    const film = async () => {
      await editor.getByTestId('quick-picture').click();
      await ed.getByRole('menuitem', { name: 'From this computer…' }).click();
      await expect(state).toHaveText('Not saved yet');
    };
    const fails = () =>
      app.evaluate(() => (globalThis as unknown as { filmFails?: () => void }).filmFails?.());
    await film();
    await editor.getByTestId('editor-close').click();
    const asks = ed.getByTestId('keep-changes');
    await expect(asks).toContainText('A picture or video is still coming in.');
    await asks.getByRole('button', { name: 'Keep editing' }).click();
    await fails();
    await expect(state).toHaveText('Saved');
    await editor.getByTestId('slide-new').click();
    await film();
    await ed.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');
    await fails();
    await expect(state).toHaveText('Saved');
    await expect(editor.getByTestId('editor-note')).toContainText('the stick was taken out');
  });
  await app.close();
});

test('Gujarati written with an input method loses no letter, and no way out loses the words or keeps them unasked', async () => {
  test.setTimeout(120_000);
  const { app, ed, editor } = await open(3);
  const cdp = await ed.context().newCDPSession(ed);
  /** What an input method shows underlined while a word is being made: it is not in the box for good yet. */
  const making = (text: string) =>
    cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  const word = async (steps: string[]) => {
    for (const step of steps) await making(step);
    await cdp.send('Input.insertText', { text: steps.at(-1) ?? '' });
  };
  const state = editor.getByTestId('editor-saved');
  const kept = ed.getByTestId('keep-changes');
  const shown = () => thumbs(editor).last().innerText();

  await thumbs(editor).last().click();
  await editor.getByTestId('slide-new').click();
  await editor.getByTestId('empty-slide-write').click();
  await word(['ક', 'કસ', 'કસો', 'કસોટી']);
  await ed.keyboard.type(' ');
  await word(['ન', 'નમ', 'નમૂ', 'નમૂનો']);
  await expect(editor.getByTestId('text-editing')).toHaveText('કસોટી નમૂનો');
  await expect(state).toHaveText('Not saved yet');
  // Escape while a word is being made is the input method's own: the box stays open.
  await ed.keyboard.type(' ');
  await making('શબ');
  await making('શબ્દ');
  await editor.getByTestId('text-editing').dispatchEvent('keydown', { key: 'Escape', isComposing: true });
  await expect(editor.getByTestId('text-editing')).toHaveText('કસોટી નમૂનો શબ્દ');
  // A press beside the box with that word still underlined: it stays too.
  const paper = await slideOf(editor).boundingBox();
  if (!paper) throw new Error('No slide');
  await ed.mouse.click(paper.x + paper.width - 6, paper.y + paper.height - 6);
  await expect(editor.getByTestId('text-editing')).toHaveCount(0);
  await expect.poll(shown).toContain('કસોટી નમૂનો શબ્દ');

  // Out by Escape, by the window's own close button, and by the button: each asks, and nothing is lost or saved yet.
  const ways = {
    Escape: async () => {
      await editor.getByTestId('editor-canvas').focus();
      await expect(editor.getByTestId('quick-tools')).toHaveAttribute('data-for', 'slide');
      await ed.keyboard.press('Escape');
    },
    'the window’s close button': () =>
      app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().includes('slide-editor.html'))
          ?.close();
      }),
    'Close without saving…': () => editor.getByTestId('editor-close').click(),
  };
  for (const [way, go] of Object.entries(ways)) {
    await go();
    await expect(kept, way).toBeVisible();
    await ed.getByRole('button', { name: 'Keep editing' }).click();
    await expect(kept).toHaveCount(0);
    expect(await shown(), way).toContain('કસોટી નમૂનો શબ્દ');
    await expect(state).toHaveText('Not saved yet');
  }
  // Asked and answered, they are saved.
  await editor.getByTestId('editor-close').click();
  await ed.getByRole('button', { name: 'Save changes' }).click();
  await slideEditorClosed(app);
  await app.close();
});

test('by the keys alone: slides deleted and moved one after another, and words begun but not written leave nothing', async () => {
  test.setTimeout(90_000);
  const { app, ed, editor } = await open(6);
  const state = editor.getByTestId('editor-saved');
  const shown = () => thumbs(editor).evaluateAll((all) => all.indexOf(document.activeElement as HTMLElement));
  const heading = async (at: number) => (await thumbs(editor).nth(at).innerText()).split('\n')[0];
  await thumbs(editor).nth(1).click();
  const third = await heading(2);
  // The keyboard stays in the list, on the slide shown.
  await ed.keyboard.press('Alt+ArrowDown');
  await expect.poll(shown).toBe(2);
  await ed.keyboard.press('Alt+ArrowDown');
  await expect.poll(shown).toBe(3);
  await expect.poll(() => heading(1)).toBe(third);
  await ed.keyboard.press('Delete');
  await expect(thumbs(editor)).toHaveCount(5);
  await ed.keyboard.press('Delete');
  await expect(thumbs(editor)).toHaveCount(4);
  await expect.poll(shown).toBeGreaterThanOrEqual(0);
  await expect(editor.locator('[data-testid="editor-slide-thumb"][aria-current="true"]')).toBeFocused();
  const undo = editor.getByRole('button', { name: 'Undo', exact: true });
  for (let i = 0; i < 4; i++) await undo.click();
  await expect(thumbs(editor)).toHaveCount(6);
  await expect(state).toHaveText('Saved');

  // Two that do not lie side by side, ticked: the arrows between them take no tick away.
  await editor.getByTestId('slides-choose').click();
  await thumbs(editor).nth(0).focus();
  await ed.keyboard.press('Space');
  await ed.keyboard.press('ArrowDown');
  await ed.keyboard.press('ArrowDown');
  await ed.keyboard.press('Space');
  await expect(editor.getByTestId('slides-chosen')).toHaveText('2 slides chosen');
  await editor.getByTestId('slides-choose').click();

  // Words begun and left: no empty box nobody sees, and nothing to save.
  await editor.getByTestId('quick-words').click();
  await expect(editor.getByTestId('text-editing')).toBeFocused();
  await ed.keyboard.press('Escape');
  await expect(state).toHaveText('Saved');
  await expect(undo).toBeDisabled();
  await app.close();
});

test('Save leaves the window as it stood: the caret, the slide and Undo; and it says first when it changes the screens', async () => {
  test.setTimeout(120_000);
  const { app, win, id, ed, editor } = await open(3);
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  const state = editor.getByTestId('editor-saved');
  const live = editor.getByTestId('editor-live');
  const typing = editor.getByTestId('text-editing');
  const onScreens = async () => (await engineState(win)).layers.slide?.slide;
  await goLive(win, id, 2);
  await expect.poll(async () => (await onScreens())?.id).toBeTruthy();
  const before = await onScreens();
  await expect(live).toHaveCount(0);
  await expect(editor.getByTestId('save-stay')).toBeDisabled();

  await test.step('in the middle of a word, by its key and by its button', async () => {
    await editor.getByTestId('slide-new').click();
    await editor.getByTestId('empty-slide-write').click();
    await ed.keyboard.type('Placeholder wrds');
    await ed.keyboard.press('ArrowLeft');
    await ed.keyboard.press('ArrowLeft');
    await ed.keyboard.press('ArrowLeft');
    await ed.keyboard.press(`${mod}+S`);
    await expect(state).toHaveText('Saved');
    await ed.keyboard.type('o');
    await expect(typing).toHaveText('Placeholder words');
    await expect(state).toHaveText('Not saved yet');
    await editor.getByTestId('save-stay').click();
    await expect(state).toHaveText('Saved');
    await expect(typing).toHaveText('Placeholder words');
    await ed.keyboard.press('Escape');
    // Kept as one new slide, however often it is saved.
    await expect(thumbs(editor)).toHaveCount(4);
    const kept = await win.evaluate(
      (id) => (globalThis as PageGlobals).drashti.library.getPresentation(id),
      id,
    );
    expect(kept?.groups.flatMap((group) => group.slides)).toHaveLength(4);
  });

  await test.step('an arrow and Save at once, as a slow computer hands them on: the caret is where the arrow put it', async () => {
    await slideOf(editor).getByText('Placeholder words').dblclick();
    await expect(typing).toBeFocused();
    await ed.keyboard.press('End');
    await ed.keyboard.type('!');
    await typing.evaluate((el, mac) => {
      getSelection()?.modify('move', 'backward', 'character');
      el.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 's',
          metaKey: mac,
          ctrlKey: !mac,
          bubbles: true,
          cancelable: true,
        }),
      );
    }, process.platform === 'darwin');
    await expect(state).toHaveText('Saved');
    await expect(typing).toBeFocused();
    await ed.keyboard.type('?');
    await expect(typing).toHaveText('Placeholder words?!');
    await ed.keyboard.press('Escape');
  });

  await test.step('the slide on the screens', async () => {
    await thumbs(editor).nth(3).click();
    await expect(live).toHaveText('This slide is on the screens: saving changes it there.');
    await slideOf(editor).locator('[data-element]').filter({ hasText: 'heading 3' }).click();
    await editor.getByTestId('quick-bigger').click();
    await thumbs(editor).first().click();
    await expect(live).toHaveText('Slide 4 is on the screens: saving changes it there.');
    expect(await onScreens(), 'nothing changes there before it is saved').toEqual(before);
    await ed.keyboard.press(`${mod}+S`);
    await expect(live).toHaveCount(0);
    await expect.poll(async () => JSON.stringify(await onScreens())).not.toBe(JSON.stringify(before));
    expect((await onScreens())?.id).toBe(before?.id);
  });

  await test.step('Undo goes back past a Save', async () => {
    const undo = editor.getByRole('button', { name: 'Undo', exact: true });
    const many = await thumbs(editor).count();
    await expect(undo).toBeEnabled();
    while (await undo.isEnabled()) await undo.click();
    await expect(thumbs(editor)).toHaveCount(many - 1);
    await expect(state).toHaveText('Not saved yet');
    const redo = editor.getByRole('button', { name: 'Redo', exact: true });
    while (await redo.isEnabled()) await redo.click();
    await expect(thumbs(editor)).toHaveCount(many);
    await expect(state).toHaveText('Saved');
  });

  await test.step('a page of the file deleted comes back two Saves later, and is saved again', async () => {
    const save = async () => {
      await ed.keyboard.press(`${mod}+S`);
      await expect(state).toHaveText('Saved');
    };
    // The file's second page: the slide made here stands before it.
    await thumbs(editor).nth(2).click();
    await editor.getByTestId('slide-delete').click();
    await save();
    await thumbs(editor).nth(1).click();
    await editor.getByTestId('slide-duplicate').click();
    await expect(thumbs(editor)).toHaveCount(4);
    await save();
    const undo = editor.getByRole('button', { name: 'Undo', exact: true });
    await undo.click();
    await undo.click();
    await expect(thumbs(editor)).toHaveCount(4);
    await expect(thumbs(editor).nth(2)).toHaveAttribute('aria-current', 'true');
    await expect(slideOf(editor)).toContainText('Placeholder heading 2');
    await expect(said(editor)).toHaveText('The last change is taken back.');
    await expect(state).toHaveText('Not saved yet');
    await save();
  });
  // The window may be gone before the key is let go.
  await ed.keyboard.press(`${mod}+Enter`).catch((error: unknown) => {
    if (!ed.isClosed()) throw error;
  });
  await slideEditorClosed(app);
  const pages = await win.evaluate(async (id) => {
    const kept = await (globalThis as PageGlobals).drashti.library.slidesForEdit(id);
    if (!kept.ok) throw new Error(kept.message);
    return kept.doc.groups.flatMap((g) =>
      g.slides.map(({ documentPage: p }) => p && [p.page, p.edited === true]),
    );
  }, id);
  // The file's pages nobody changed play as PowerPoint made them; the one made larger is Drashti's own.
  expect(pages).toEqual([[0, false], undefined, [1, false], [2, true]]);
  await app.close();
});

test('the few tools fit from 1024 to 1920 wide and nothing in them is cut off, whatever is chosen', async () => {
  test.setTimeout(150_000);
  const { app, ed, editor } = await open(3);
  const cut = (tools = 'editor-quick') =>
    ed.evaluate((tools) => {
      const row = document.querySelector(
        tools === 'ribbon' ? '[role="tablist"]' : `[data-testid="${tools}"]`,
      );
      const top = document.querySelector('[data-testid="slide-editor"] header');
      const line = document.querySelector('[data-testid="editor-line"]');
      if (!row || !top || !line) return ['a row is missing'];
      // No name or line cut short, and none under another.
      const words = [
        ...document.querySelectorAll('[data-testid="slide-editor"] h1 *, [data-testid="editor-line"] p'),
      ]
        .filter((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 1)
        .concat(
          [...line.querySelectorAll('p')].filter(
            (el) => el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 1,
          ),
        )
        .map((el) => `cut: ${el.textContent}`);
      const controls = [row, top, line].flatMap((part) => {
        const own = part.getBoundingClientRect();
        return [...part.querySelectorAll('button, select, input:not([aria-hidden])')]
          .filter((el) => el.getClientRects().length > 0)
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.right > own.right + 0.5 ||
              r.left < own.left - 0.5 ||
              r.bottom > own.bottom + 0.5 ||
              Math.min(r.width, r.height) < 28 ||
              (el instanceof HTMLButtonElement && el.scrollWidth > el.clientWidth + 1)
            );
          })
          .map((el) => el.getAttribute('data-testid') ?? el.textContent);
      });
      return [...words, ...controls];
    }, tools);
  for (const size of [
    { width: 1024, height: 645 },
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    await sizeSlideEditor(app, ed, size);
    const what = `${String(size.width)} × ${String(size.height)}`;
    await thumbs(editor).nth(2).click();
    expect.soft(await cut(), `nothing chosen, ${what}`).toEqual([]);
    for (const [kind, thing] of [
      ['text', slideOf(editor).locator('[data-element]').filter({ hasText: 'heading 3' })],
      ['image', slideOf(editor).locator('img[data-element]')],
    ] as const) {
      await thing.click();
      await expect(editor.getByTestId('quick-tools')).toHaveAttribute('data-for', kind);
      expect.soft(await cut(), `${kind}, ${what}`).toEqual([]);
      if (size.width === 1280) await expectNoSeriousA11yIssues(ed, `the tools for ${kind}`);
      await ed.keyboard.press('Escape');
    }
  }
  await test.step('All tools: every group and the settings, and back, with the keyboard', async () => {
    const more = editor.getByTestId('editor-more');
    await more.focus();
    await ed.keyboard.press('Enter');
    await expect(editor.getByRole('tab')).toHaveCount(6);
    await expect(editor.getByTestId('inspector')).toBeVisible();
    // The groups stand under the top, over their own tools: the slides' name is whole at 1024 too.
    await sizeSlideEditor(app, ed, { width: 1024, height: 645 });
    await expect.poll(() => cut('ribbon')).toEqual([]);
    await expect(more).toBeFocused();
    await expect(more).toHaveAttribute('aria-pressed', 'true');
    await ed.keyboard.press('Enter');
    await expect(editor.getByTestId('quick-tools')).toBeVisible();
    await expect(editor.getByRole('tab')).toHaveCount(0);
  });
  await app.close();
});
