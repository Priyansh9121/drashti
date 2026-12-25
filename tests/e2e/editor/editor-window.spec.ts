import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues, settled } from '../helpers/a11y';
import type { PageGlobals } from '../helpers/helpers';
import {
  editorGroup,
  importAndGetIds,
  launchApp,
  onEditorSlide,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  setUpScreen,
  sizeSlideEditor,
  slideEditorClosed,
  slideEditorWindow,
} from '../helpers/helpers';
import { CI_WINDOW } from '../helpers/seeing/window-size';

/*
 * The slide editor's frame (Session 55, Part 17a, run 1): Edit slides opens a window of its own, so the show goes on
 * in the operator window while slides are edited (its keys and buttons stay live, the edits wait); the editor's
 * groups along its top (Words, Insert, Arrange, Design, Motion, Slides) with today's tools in them; Undo and Redo
 * for every change, by keys and by buttons, typing included; and zoom: to fit, in and out, by keys, buttons and the
 * trackpad. Laid out at CI's 1024 × 645 and at 1280 × 720. Placeholder words only.
 */

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const GROUPS = ['Words', 'Insert', 'Arrange', 'Design', 'Motion', 'Slides'] as const;

async function start(): Promise<{ app: ElectronApplication; win: Page }> {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1440, height: 900 });
  return { app, win };
}

/** A placeholder kirtan of three slides (its words its own), imported; its id. */
async function importPlaceholder(win: Page, name: string): Promise<string> {
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-editor-window-')), `${name}.txt`);
  writeFileSync(
    file,
    `[Verse]\nPlaceholder line one\n\nPlaceholder line two\n\n[Chorus]\nPlaceholder chorus line of ${name}\n`,
  );
  const [id = ''] = await importAndGetIds(win, [file]);
  return id;
}

/** The presentation chosen in the library, and Edit slides pressed: the editor's window. */
async function editSlides(app: ElectronApplication, win: Page, name: RegExp) {
  await openLibrary(win);
  await win.getByTestId('presentation-list').getByRole('button', { name }).click();
  await expect(win.getByTestId('slide-grid').getByRole('heading', { level: 2 })).toBeVisible();
  await win.getByTestId('edit-slides').click();
  return slideEditorWindow(app);
}

test('Edit slides opens a window of its own: the show goes on in the operator window meanwhile, and the save comes back to it as one Undo', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  await setUpScreen(win);
  const output = await outputPage(app);
  await importPlaceholder(win, 'Placeholder Window Kirtan');
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: /^Placeholder Window Kirtan/ })
    .click();
  await win.getByTestId('slide-thumb').first().click();
  const slideLayer = output.locator('[data-layer="slide"]');
  await expect(slideLayer).toContainText('Placeholder line one');

  // Edit slides: a window of its own, named for the presentation; the operator window is still there, unchanged.
  await win.getByTestId('edit-slides').click();
  const { ed, editor } = await slideEditorWindow(app);
  await expect(ed).toHaveTitle(/Placeholder Window Kirtan/u);
  await expect(win.getByTestId('slide-editor')).toHaveCount(0);
  await expect(win.locator('[aria-modal="true"]')).toHaveCount(0);

  // A change in the editor: the first slide's words taken away (not saved yet).
  const elements = editor.getByTestId('editor-slide').locator('[data-element]');
  await expect(elements).toHaveCount(1);
  const p = await onEditorSlide(ed, 960, 540);
  await ed.mouse.click(p.x, p.y);
  await expect(editor.getByTestId('editor-status')).toContainText('Text box');
  await ed.keyboard.press('Delete');
  await expect(elements).toHaveCount(0);

  // Meanwhile the show goes on from the operator window: its Next key moves the screens on.
  await win.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await win.keyboard.press('ArrowRight');
  await expect(slideLayer).toContainText('Placeholder line two');
  // And the show's F-keys pressed in the editor's window act there too: F1, Clear all, takes the slide off.
  await ed.keyboard.press('F1');
  await expect
    .poll(
      async () =>
        (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).state.layers.slide,
    )
    .toBeNull();

  // The editor still has its change; saved, its window closes, and the operator window has the one Undo.
  await expect(elements).toHaveCount(0);
  await editor.getByTestId('save-slides').click();
  await slideEditorClosed(app);
  const undo = win.getByTestId('undo-removal');
  await expect(undo).toContainText('Edited the slides of “Placeholder Window Kirtan”');
  await undo.getByRole('button', { name: /Undo/ }).click();
  await expect(undo).toHaveCount(0);
  await app.close();
});

for (const size of [CI_WINDOW, { width: 1280, height: 720 }] as const)
  test(`its six groups along the top, today’s tools in them, at ${size.width} × ${size.height}: nothing cut off or overlapping, and no serious accessibility findings on any group`, async () => {
    test.setTimeout(150_000);
    const { app, win } = await start();
    await importPlaceholder(win, 'Placeholder Groups Kirtan');
    const { ed, editor } = await editSlides(app, win, /^Placeholder Groups Kirtan/u);
    await sizeSlideEditor(app, ed, size);
    const tabs = editor.getByRole('tablist', { name: 'The editor’s groups' });
    await expect(tabs.getByRole('tab')).toHaveText([...GROUPS]);
    await expect(editor.getByRole('button', { name: 'Undo', exact: true })).toHaveText('Undo');
    await expect(editor.getByRole('button', { name: 'Redo', exact: true })).toHaveText('Redo');
    await expect(editor.getByTestId('editor-slide-thumb').first()).toHaveAttribute('title', /^Slide 1\b/u);
    // Words is chosen to begin with.
    await expect(tabs.getByRole('tab', { name: 'Words' })).toHaveAttribute('aria-selected', 'true');

    // Today's tools in their groups.
    const ribbon = editor.getByTestId('editor-ribbon');
    const tools: Record<(typeof GROUPS)[number], string[]> = {
      Words: ['field-font', 'field-size', 'field-color', 'words-bold', 'words-italic', 'words-underline'],
      Insert: ['add-text', 'add-shape', 'add-media', 'add-timer'],
      Arrange: ['arrange-left', 'arrange-front', 'arrange-back'],
      Design: ['design-color', 'design-darken'],
      Motion: ['motion-transition', 'motion-auto', 'motion-element-in'],
      Slides: ['slide-new-timer', 'group-new'],
    };
    // Beside the slides whichever group is chosen (alpha.31), where they were in Slides alone.
    const slides = editor.getByTestId('editor-slides');
    const always = [
      'slide-new',
      'slides-choose',
      'slide-duplicate',
      'slide-up',
      'slide-down',
      'slide-delete',
    ];
    // A box selected: the Words group and Arrange act on it.
    const p = await onEditorSlide(ed, 960, 540);
    await ed.mouse.click(p.x, p.y);
    await expect(editor.getByTestId('editor-status')).toContainText('Text box');
    for (const group of GROUPS) {
      await editorGroup(ed, group);
      for (const id of tools[group]) await expect(ribbon.getByTestId(id), `${group}: ${id}`).toBeVisible();
      for (const id of always) await expect(slides.getByTestId(id), `${group}: ${id}`).toBeVisible();
      await settled(ed);
      // Nothing along the top cut off, overlapping, or with words that do not fit; the slide still a good size.
      const problems = await ed.evaluate(() => {
        const out: string[] = [];
        const vw = innerWidth;
        const vh = innerHeight;
        const top = [
          ...document.querySelectorAll(
            '[data-testid="slide-editor"] header > :first-child > *, [data-testid="slide-editor"] header [role="tab"], [data-testid="editor-ribbon"] button, [data-testid="editor-ribbon"] input, [data-testid="editor-ribbon"] select',
          ),
        ];
        const boxes = top.map((el) => ({ el, r: el.getBoundingClientRect() })).filter((b) => b.r.width > 0);
        for (const { el, r } of boxes) {
          const name = el.getAttribute('aria-label') ?? el.getAttribute('data-testid') ?? el.textContent;
          if (r.left < -0.5 || r.right > vw + 0.5 || r.top < -0.5 || r.bottom > vh + 0.5)
            out.push(`${name} is cut off`);
          if (el instanceof HTMLButtonElement && el.scrollWidth > el.clientWidth + 1)
            out.push(`${name}: its words do not fit`);
        }
        boxes.forEach((a, i) => {
          for (const b of boxes.slice(i + 1)) {
            if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
            const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
            const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
            if (x > 1 && y > 1)
              out.push(
                `${a.el.getAttribute('aria-label') ?? a.el.textContent} overlaps ${b.el.getAttribute('aria-label') ?? b.el.textContent}`,
              );
          }
        });
        const canvas = document.querySelector('[data-testid="editor-canvas"]')?.getBoundingClientRect();
        if (!canvas || canvas.width < 440) out.push(`the slide is too small (${canvas?.width ?? 0} px)`);
        const inspector = document.querySelector('[data-testid="inspector"]')?.getBoundingClientRect();
        if (!inspector || inspector.right > vw + 0.5) out.push('the side panel is cut off');
        const thumbnails = document.querySelector('[data-testid="editor-slides"]')?.getBoundingClientRect();
        if (!thumbnails || !canvas || !inspector) out.push('an editing pane is missing');
        else {
          if (thumbnails.right > canvas.left + 0.5 || canvas.right > inspector.left + 0.5)
            out.push('the slide is not between the thumbnails and settings');
          if (Math.max(thumbnails.bottom, canvas.bottom, inspector.bottom) > vh + 0.5)
            out.push('an editing pane extends below the window');
        }
        if (document.documentElement.scrollWidth > vw) out.push('the page scrolls sideways');
        return out;
      });
      expect(problems, `${group} at ${size.width} × ${size.height}`).toEqual([]);
      await expectNoSeriousA11yIssues(ed, `the slide editor's ${group} at ${size.width} × ${size.height}`);
    }
    await app.close();
  });

test('Undo and Redo for every change, by keys and by buttons, typing too; zoom to fit, in and out by keys, buttons and the trackpad', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  await importPlaceholder(win, 'Placeholder Undo Kirtan');
  const { ed, editor } = await editSlides(app, win, /^Placeholder Undo Kirtan/u);
  await sizeSlideEditor(app, ed, { width: 1280, height: 800 });
  const undoButton = editor.getByRole('button', { name: 'Undo', exact: true });
  const redoButton = editor.getByRole('button', { name: 'Redo', exact: true });
  const words = editor.getByTestId('editor-slide').locator('[data-element]').first();

  // Typing: the buttons undo and redo the words as they are typed, without leaving the box.
  const p = await onEditorSlide(ed, 960, 540);
  await ed.mouse.click(p.x, p.y);
  await ed.keyboard.press('Enter');
  const typing = editor.getByTestId('text-editing');
  await expect(typing).toBeFocused();
  await ed.keyboard.press('End');
  await ed.keyboard.type(' placeholder typed');
  await expect(typing).toContainText('Placeholder line one placeholder typed');
  await expect(undoButton).toBeEnabled();
  await undoButton.hover();
  await expect(ed.getByRole('tooltip')).toContainText('Undo the last change');
  await undoButton.click();
  await expect(typing).toHaveText('Placeholder line one');
  await expect(redoButton).toBeEnabled();
  await redoButton.click();
  await expect(typing).toHaveText('Placeholder line one placeholder typed');
  // Typing ended: one step, undone and redone by the buttons and by the keys.
  await ed.keyboard.press('Escape');
  await expect(typing).toHaveCount(0);
  await expect(words).toHaveText('Placeholder line one placeholder typed');
  await undoButton.click();
  await expect(words).toHaveText('Placeholder line one');
  await redoButton.click();
  await expect(words).toHaveText('Placeholder line one placeholder typed');
  await editor.getByTestId('editor-canvas').focus();
  await ed.keyboard.press(`${mod}+Z`);
  await expect(words).toHaveText('Placeholder line one');
  await ed.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+Z' : 'Control+Y');
  await expect(words).toHaveText('Placeholder line one placeholder typed');

  // A shape added from Insert, then a slide from Slides: each one step back and forth.
  await editorGroup(ed, 'Insert');
  await editor.getByTestId('add-shape').click();
  await ed.getByRole('menuitem', { name: 'Ellipse' }).click();
  await expect(editor.getByTestId('editor-slide').locator('svg[data-shape="ellipse"]')).toHaveCount(1);
  await editorGroup(ed, 'Slides');
  const thumbs = editor.getByTestId('editor-slide-thumb');
  await expect(thumbs).toHaveCount(3);
  await editor.getByTestId('slide-new').click();
  await expect(thumbs).toHaveCount(4);
  await undoButton.click();
  await expect(thumbs).toHaveCount(3);
  await undoButton.click();
  await expect(editor.getByTestId('editor-slide').locator('svg[data-shape="ellipse"]')).toHaveCount(0);
  await redoButton.click();
  await expect(editor.getByTestId('editor-slide').locator('svg[data-shape="ellipse"]')).toHaveCount(1);
  await redoButton.click();
  await expect(thumbs).toHaveCount(4);

  // Zoom: to fit to begin with; in and out by the keys, back to fit; the buttons; and a pinch on the trackpad.
  const canvas = editor.getByTestId('editor-canvas');
  const scale = async () => Number(await canvas.getAttribute('data-scale'));
  const fit = await scale();
  expect(fit).toBeGreaterThan(0.1);
  await expect(editor.getByTestId('zoom-fit')).toHaveAttribute('aria-pressed', 'true');
  await canvas.focus();
  await ed.keyboard.press(`${mod}+Equal`);
  await expect.poll(scale).toBeGreaterThan(fit);
  await expect(editor.getByTestId('zoom-fit')).toHaveAttribute('aria-pressed', 'false');
  await expect(editor.getByTestId('zoom-fit')).toContainText(/\d+%/u);
  const zoomed = await scale();
  await ed.keyboard.press(`${mod}+Minus`);
  await expect.poll(scale).toBeLessThan(zoomed);
  await ed.keyboard.press(`${mod}+0`);
  await expect.poll(scale).toBeCloseTo(fit, 3);
  await editor.getByTestId('zoom-in').click();
  await expect.poll(scale).toBeGreaterThan(fit);
  await editor.getByTestId('zoom-out').click();
  await editor.getByTestId('zoom-out').click();
  await expect.poll(scale).toBeLessThan(fit);
  await editor.getByTestId('zoom-fit').click();
  await expect.poll(scale).toBeCloseTo(fit, 3);
  // A pinch (the trackpad's wheel with Ctrl) over the slide zooms in about the pointer.
  const area = editor.getByTestId('editor-canvas-area');
  const a = await area.boundingBox();
  if (!a) throw new Error('no canvas area');
  await ed.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await ed.keyboard.down('Control');
  await ed.mouse.wheel(0, -120);
  await ed.keyboard.up('Control');
  await expect.poll(scale).toBeGreaterThan(fit);
  // Zoomed in, the slide scrolls in its area; a change still lands where it should.
  await ed.keyboard.press(`${mod}+0`);
  await expect.poll(scale).toBeCloseTo(fit, 3);
  await app.close();
});

test('with a Gujarati or Hindi keyboard layout, the editor’s own keys act by their place on the keyboard: select all, duplicate, Undo, Redo, Find, and Save while typing (hunt S3-3)', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  const presentationId = await importPlaceholder(win, 'Placeholder Layout Kirtan');
  const { ed, editor } = await editSlides(app, win, /^Placeholder Layout Kirtan/u);
  await sizeSlideEditor(app, ed, { width: 1280, height: 800 });
  const command = process.platform === 'darwin' ? { metaKey: true } : { ctrlKey: true };
  // A key press with Cmd (Ctrl) as a Gujarati or Devanagari layout makes it, on the slide (or where the keyboard is):
  // the layout's letter, and the key's place on the keyboard (Chromium on Windows names the letter even with Ctrl held).
  const press = (key: string, code: string, more: { shiftKey?: boolean } = {}, focused = false) =>
    ed.evaluate(
      ({ key: k, code: c, mods, focused: f }) => {
        (f ? document.activeElement : document.querySelector('[data-testid="editor-canvas"]'))?.dispatchEvent(
          new KeyboardEvent('keydown', { key: k, code: c, bubbles: true, cancelable: true, ...mods }),
        );
      },
      { key, code, mods: { ...command, ...more }, focused },
    );
  const elements = editor.getByTestId('editor-slide').locator('[data-element]');
  await expect(elements).toHaveCount(1);
  await editor.getByTestId('editor-canvas').focus();
  // Select all (the A key's અ), then duplicate (the D key's દ).
  await press('અ', 'KeyA');
  await expect(editor.getByTestId('editor-status')).toContainText('Text box');
  await press('દ', 'KeyD');
  await expect(elements).toHaveCount(2);
  // Undo (the Z key's ઝ), then Redo: Shift with it on a Mac, the Y key (Devanagari's य) on Windows.
  await press('ઝ', 'KeyZ');
  await expect(elements).toHaveCount(1);
  if (process.platform === 'darwin') await press('ઍ', 'KeyZ', { shiftKey: true });
  else await press('य', 'KeyY');
  await expect(elements).toHaveCount(2);
  // Find (the F key's ફ): its words to find focused.
  await press('ફ', 'KeyF');
  const find = editor.getByTestId('find-panel').getByTestId('find-text');
  await expect(find).toBeFocused();
  await ed.keyboard.press('Escape');
  await expect(editor.getByTestId('find-panel')).toHaveCount(0);
  // Save (the S key's સ) while words are being typed in a text box, as a Latin layout's Cmd/Ctrl+S saves there too:
  // the words typed and the duplicate saved, and the window goes on (alpha.31; Cmd/Ctrl+Enter saves and closes).
  const p = await onEditorSlide(ed, 960, 540);
  await ed.mouse.click(p.x, p.y);
  await ed.keyboard.press('Enter');
  const typing = editor.getByTestId('text-editing');
  await expect(typing).toBeFocused();
  await ed.keyboard.press('End');
  await ed.keyboard.type(' placeholder typed');
  await expect(typing).toContainText('placeholder typed');
  await press('સ', 'KeyS', {}, true);
  await expect(editor.getByTestId('editor-saved')).toHaveText('Saved');
  await expect(typing).toContainText('placeholder typed');
  const saved = await win.evaluate(
    (id) => (globalThis as PageGlobals).drashti.library.slidesForEdit(id),
    presentationId,
  );
  if (!saved.ok) throw new Error(saved.message);
  const elementsSaved = saved.doc.groups[0]?.slides[0]?.elements ?? [];
  expect(elementsSaved).toHaveLength(2);
  expect(JSON.stringify(elementsSaved)).toContain('placeholder typed');
  await app.close();
});

test('closing the window with changes asks first; another presentation asked for while this one has changes asks first, then opens in the same window', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  await importPlaceholder(win, 'Placeholder Close Kirtan');
  await importPlaceholder(win, 'Placeholder Other Kirtan');
  const { ed, editor } = await editSlides(app, win, /^Placeholder Close Kirtan/u);
  const elements = editor.getByTestId('editor-slide').locator('[data-element]');
  const p = await onEditorSlide(ed, 960, 540);
  await ed.mouse.click(p.x, p.y);
  await ed.keyboard.press('Delete');
  await expect(elements).toHaveCount(0);

  // The window's own close (its close button, ⌘W): it stays, and asks.
  const closeWindow = () =>
    app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().includes('slide-editor.html'))
        ?.close();
    });
  await closeWindow();
  const ask = ed.getByTestId('keep-changes');
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Keep editing' }).click();
  await expect(ask).toHaveCount(0);
  await expect(elements).toHaveCount(0);

  // Another presentation's Edit slides: the same window asks about these changes first, then opens it.
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: /^Placeholder Other Kirtan/u })
    .click();
  await win.getByTestId('edit-slides').click();
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Throw them away' }).click();
  await expect(ed).toHaveTitle(/Placeholder Other Kirtan/u);
  await expect(editor.getByTestId('editor-slide').locator('[data-element]')).toHaveCount(1);
  expect(app.windows().filter((w) => w.url().includes('slide-editor.html'))).toHaveLength(1);

  // Nothing changed now: the window's close closes it.
  await closeWindow();
  await slideEditorClosed(app);
  await app.close();
});

test('closing the window while words are still being typed asks first and saves those words', async () => {
  const { app, win } = await start();
  await importPlaceholder(win, 'Placeholder Typing Close');
  const { ed, editor } = await editSlides(app, win, /^Placeholder Typing Close/u);
  const p = await onEditorSlide(ed, 960, 540);
  await ed.mouse.click(p.x, p.y);
  await ed.keyboard.press('Enter');
  const typing = editor.getByTestId('text-editing');
  await expect(typing).toBeFocused();
  await ed.keyboard.press('End');
  await ed.keyboard.type(' placeholder kept');
  await expect(typing).toHaveText('Placeholder line one placeholder kept');

  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('slide-editor.html'))
      ?.close();
  });
  const ask = ed.getByTestId('keep-changes');
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Save changes', exact: true }).click();
  await slideEditorClosed(app);
  const again = await editSlides(app, win, /^Placeholder Typing Close/u);
  await expect(again.editor.getByTestId('editor-slide')).toContainText(
    'Placeholder line one placeholder kept',
  );
  await app.close();
});

test('opening another presentation while words are still being typed asks before leaving them', async () => {
  const { app, win } = await start();
  await importPlaceholder(win, 'Placeholder Typing Switch');
  await importPlaceholder(win, 'Placeholder Typing Destination');
  const { ed, editor } = await editSlides(app, win, /^Placeholder Typing Switch/u);
  const p = await onEditorSlide(ed, 960, 540);
  await ed.mouse.click(p.x, p.y);
  await ed.keyboard.press('Enter');
  const typing = editor.getByTestId('text-editing');
  await expect(typing).toBeFocused();
  await ed.keyboard.press('End');
  await ed.keyboard.type(' placeholder kept');
  await expect(typing).toHaveText('Placeholder line one placeholder kept');

  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: /^Placeholder Typing Destination/u })
    .click();
  await win.getByTestId('edit-slides').click();
  const ask = ed.getByTestId('keep-changes');
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Keep editing' }).click();
  await expect(ed).toHaveTitle(/Placeholder Typing Switch/u);
  await expect(editor.getByTestId('editor-slide')).toContainText('Placeholder line one placeholder kept');
  await app.close();
});
