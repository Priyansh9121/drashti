import { expect, test, type Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import type { PageGlobals } from '../helpers/helpers';
import { drawPicture, goLive, halves } from '../helpers/shows/placeholder-slides';
import { near, pixels } from '../helpers/seeing/pixels';
import { makeTestTone, makeTestVideo } from '../helpers/shows/test-media';
import {
  editorGroup,
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  setUpScreen,
  sizeSlideEditor,
  slideEditorClosed,
  slideEditorWindow,
} from '../helpers/helpers';

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
/** The crop's box, as the Picture editor names it. */
const CROP_BOX_NAME =
  'The part kept: drag it, or its sides and corners; the arrows move it, Shift and the arrows change its size';

/** Hold metadata until the test releases it, without a timing-dependent delay. */
async function holdPictureSize(ed: Page): Promise<void> {
  await ed.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'decode');
    if (!descriptor || typeof descriptor.value !== 'function') throw new Error('no image decoder');
    const decode = descriptor.value as (this: HTMLImageElement) => Promise<void>;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    (globalThis as unknown as { releasePictureSize: () => void }).releasePictureSize = () => {
      HTMLImageElement.prototype.decode = decode;
      release();
    };
    HTMLImageElement.prototype.decode = function (this: HTMLImageElement) {
      return gate.then(() => decode.call(this));
    };
  });
}

async function releasePictureSize(ed: Page): Promise<void> {
  await ed.evaluate(() => (globalThis as unknown as { releasePictureSize: () => void }).releasePictureSize());
}

async function start(chromiumArgs: string[] = []) {
  const { app } = await launchApp({}, undefined, {}, chromiumArgs);
  const win = await operatorPage(app);
  await operatorReady(win);
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-insert-arrange-')), 'Placeholder tools.txt');
  writeFileSync(file, 'Placeholder editable words\n');
  const [presentationId = ''] = await importAndGetIds(win, [file]);
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: /^Placeholder tools/ })
    .click();
  await win.getByTestId('edit-slides').click();
  const { ed, editor } = await slideEditorWindow(app);
  return { app, win, ed, editor, presentationId };
}

test('Insert makes a table of editable cells, an arrow and an icon, each with one Undo and Redo', async () => {
  const { app, ed, editor } = await start();
  try {
    await editorGroup(ed, 'Insert');
    await expect(editor.getByTestId('add-table')).toBeVisible();
    await editor.getByTestId('add-table').click();
    await ed.getByTestId('table-rows').fill('2');
    await ed.getByTestId('table-columns').fill('3');
    await ed.getByRole('button', { name: 'Add table', exact: true }).click();
    await expect(editor.getByTestId('editor-slide').locator('[data-element]')).toHaveCount(13);
    await ed.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(editor.getByTestId('editor-slide').locator('[data-element]')).toHaveCount(1);
    await ed.getByRole('button', { name: 'Redo', exact: true }).click();
    await expect(editor.getByTestId('editor-slide').locator('[data-element]')).toHaveCount(13);
    await editor.getByTestId('add-shape').click();
    await ed.getByRole('menuitem', { name: 'Arrow', exact: true }).click();
    await expect(editor.getByTestId('editor-slide').locator('[data-shape="arrow"]')).toHaveCount(1);
    await editor.getByTestId('add-icon').click();
    await ed.getByRole('menuitem', { name: 'Star', exact: true }).click();
    await expect(editor.getByTestId('editor-slide').locator('[data-shape="star"]')).toHaveCount(1);
    await expect(editor.getByTestId('add-sound')).toBeVisible();
    for (const size of [
      { width: 1024, height: 645 },
      { width: 1280, height: 720 },
    ]) {
      await sizeSlideEditor(app, ed, size);
      await expectNoSeriousA11yIssues(ed, `Insert at ${size.width} by ${size.height}`);
    }
  } finally {
    await app.close();
  }
});

test('Insert keeps a cropped picture, a video and a sound on this slide across saving and reopening', async () => {
  const { app, win, ed, editor, presentationId } = await start(['--force-color-profile=srgb']);
  // Literal PNG channel assertions use the same sRGB space as their authored fixture.
  expect(await app.evaluate(({ app }) => app.commandLine.getSwitchValue('force-color-profile'))).toBe('srgb');
  try {
    await setUpScreen(win);
    const output = await outputPage(app);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-insert-media-'));
    const picture = await drawPicture(
      win,
      join(dir, 'Placeholder crop.png'),
      halves('240,20,20', '20,220,20'),
    );
    const video = await makeTestVideo(win, join(dir, 'Placeholder insert.webm'), { seconds: 2, hue: 120 });
    const tone = makeTestTone(join(dir, 'Placeholder insert.wav'), { seconds: 2 });
    const [pictureId = '', videoId = '', soundId = ''] = await importAndGetIds(win, [picture, video, tone]);
    await editorGroup(ed, 'Insert');
    await editor.getByTestId('add-media').click();
    await ed
      .getByTestId('media-picker')
      .getByRole('button', { name: /^Picture: Placeholder crop/ })
      .click();
    await expect(editor.getByTestId('crop-picture')).toBeEnabled();
    await editor.getByTestId('crop-picture').click();
    // Cropped by dragging, as in the Picture editor (alpha.21, the owner's "physical way to crop"): no number asked.
    const cropping = ed.getByTestId('crop-slide-picture');
    const kept = cropping.getByRole('button', { name: CROP_BOX_NAME, exact: true });
    await expect(kept).toBeVisible();
    await expect(cropping.getByRole('spinbutton')).toHaveCount(0);
    await expectNoSeriousA11yIssues(ed, 'Crop this picture');
    // The right side dragged to the middle of the picture: half of it taken off on the right.
    const whole = await kept.boundingBox();
    const east = await kept.locator('[data-edge="e"]').boundingBox();
    if (!whole || !east) throw new Error('The crop has no box to drag.');
    // Moved from where it is held by half the picture's width (the handle's middle is on the inside of the
    // frame's line, not on its outside).
    const from = { x: east.x + east.width / 2, y: east.y + east.height / 2 };
    await ed.mouse.move(from.x, from.y);
    await ed.mouse.down();
    await ed.mouse.move(from.x - whole.width / 2, from.y, { steps: 8 });
    await ed.mouse.up();
    const readout = cropping.getByTestId('crop-readout');
    await expect(readout).toContainText('right 50%');
    await expect(readout).toContainText('left 0%');
    // The arrows move the part kept (a hundredth each), as far as the picture goes, and back.
    await kept.focus();
    await ed.keyboard.press('ArrowRight');
    await expect(readout).toContainText('left 1%');
    for (let i = 0; i < 60; i++) await ed.keyboard.press('ArrowRight');
    await expect(readout).toContainText('left 50%');
    await expect(readout).toContainText('right 0%');
    for (let i = 0; i < 60; i++) await ed.keyboard.press('ArrowLeft');
    await expect(readout).toContainText('left 0%');
    await expect(readout).toContainText('right 50%');
    await cropping.getByRole('button', { name: 'Keep crop', exact: true }).click();
    await expect(editor.getByTestId('editor-slide').locator('[data-slide-crop]')).toHaveCount(1);
    await ed.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(editor.getByTestId('editor-slide').locator('[data-slide-crop]')).toHaveCount(0);
    await ed.getByRole('button', { name: 'Redo', exact: true }).click();
    await expect(editor.getByTestId('editor-slide').locator('[data-slide-crop]')).toHaveCount(1);
    // Keep the cropped picture clear of the video that is added next.
    await editor.getByTestId('field-x').fill('0');
    await editor.getByTestId('field-y').fill('0');
    await editor.getByTestId('add-media').click();
    await ed
      .getByTestId('media-picker')
      .getByRole('button', { name: /^Video: Placeholder insert/ })
      .click();
    await expect(editor.getByTestId('editor-status')).toContainText('Video selected');
    await editor.getByTestId('add-sound').click();
    await ed
      .getByTestId('media-picker')
      .getByRole('button', { name: /^Sound: Placeholder insert/ })
      .click();
    await editor.getByTestId('save-slides').click();
    await slideEditorClosed(app);
    const saved = await win.evaluate(
      (id) => (globalThis as PageGlobals).drashti.library.slidesForEdit(id),
      presentationId,
    );
    expect(saved.ok).toBe(true);
    if (!saved.ok) throw new Error(saved.message);
    const slide = saved.doc.groups[0]?.slides[0];
    expect(slide?.elements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'image',
          mediaId: pictureId,
          // Dragged by hand: half, to within a few pixels of the dialog's picture.
          crop: { x: 0, y: 0, width: expect.closeTo(0.5, 2), height: 1 },
        }),
        expect.objectContaining({ kind: 'video', mediaId: videoId }),
      ]),
    );
    expect(slide?.cues).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'audio', mediaId: soundId })]),
    );
    await goLive(win, presentationId, 0);
    const crop = output.locator('[data-slide-crop]');
    await expect(crop).toHaveCount(1);
    // Both sides of the kept half are red: the green half is actually cropped on the audience output.
    await expect
      .poll(async () => {
        const box = await crop.boundingBox();
        if (!box) return false;
        const colours = await pixels(
          output,
          [0.25, 0.75].map((part) => ({ x: box.x + box.width * part, y: box.y + box.height / 2 })),
        );
        return colours.every((colour) => near(colour, [240, 20, 20], 15));
      })
      .toBe(true);
    await openLibrary(win);
    await win
      .getByTestId('presentation-list')
      .getByRole('button', { name: /^Placeholder tools/ })
      .click();
    await win.getByTestId('edit-slides').click();
    const reopened = await slideEditorWindow(app);
    await expect(reopened.editor.getByTestId('editor-slide').locator('[data-slide-crop]')).toHaveCount(1);
  } finally {
    await app.close();
  }
});

test('Insert can make a timer and put it on the current slide, with Undo and Redo', async () => {
  const { app, ed, editor } = await start();
  try {
    await editorGroup(ed, 'Insert');
    await editor.getByTestId('add-timer').click();
    await expect(ed.getByRole('menuitem', { name: 'New timer…', exact: true })).toBeVisible();
    await ed.getByRole('menuitem', { name: 'New timer…', exact: true }).click();
    const form = ed.getByTestId('new-editor-timer').getByTestId('timer-form');
    await form.getByRole('textbox', { name: 'Timer name', exact: true }).fill('Placeholder Insert Timer');
    await form.getByRole('textbox', { name: 'Length', exact: true }).fill('0:45');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(editor.getByTestId('editor-slide').locator('[data-timer-element]')).toHaveAttribute(
      'data-time',
      '0:45',
    );
    await expect(editor.getByTestId('editor-slide-thumb')).toHaveCount(1);
    await ed.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(editor.getByTestId('editor-slide').locator('[data-timer-element]')).toHaveCount(0);
    await ed.getByRole('button', { name: 'Redo', exact: true }).click();
    await expect(editor.getByTestId('editor-slide').locator('[data-timer-element]')).toHaveAttribute(
      'data-time',
      '0:45',
    );
  } finally {
    await app.close();
  }
});

test('Arrange groups elements, turns and flips them with Undo, and offers snapping, guides, rulers and a grid', async () => {
  const { app, ed, editor } = await start();
  try {
    await editorGroup(ed, 'Insert');
    await editor.getByTestId('add-shape').click();
    await ed.getByRole('menuitem', { name: 'Rectangle', exact: true }).click();
    await editor.getByTestId('editor-canvas').focus();
    await ed.keyboard.press(`${mod}+A`);
    await editorGroup(ed, 'Arrange');
    await expect(editor.getByTestId('arrange-group-elements')).toBeEnabled();
    await editor.getByTestId('arrange-group-elements').click();
    await expect(editor.getByTestId('arrange-ungroup')).toBeEnabled();
    const beforeAlign = await editor.getByTestId('group-box').boundingBox();
    const beforePlaces = await editor
      .getByTestId('editor-slide')
      .locator(':scope > [data-element]')
      .evaluateAll((elements) =>
        elements.map((el) => ({
          x: parseFloat((el as HTMLElement).style.left),
          y: parseFloat((el as HTMLElement).style.top),
        })),
      );
    await editor.getByTestId('arrange-left').click();
    const afterAlign = await editor.getByTestId('group-box').boundingBox();
    const canvasBox = await editor.getByTestId('editor-canvas').boundingBox();
    if (!beforeAlign || !afterAlign || !canvasBox) throw new Error('no group or canvas');
    // A group lines up as one object, preserving every member's relative position.
    expect(afterAlign.width).toBeCloseTo(beforeAlign.width, 0);
    expect(afterAlign.height).toBeCloseTo(beforeAlign.height, 0);
    expect(afterAlign.x).toBeCloseTo(canvasBox.x, 0);
    const afterPlaces = await editor
      .getByTestId('editor-slide')
      .locator(':scope > [data-element]')
      .evaluateAll((elements) =>
        elements.map((el) => ({
          x: parseFloat((el as HTMLElement).style.left),
          y: parseFloat((el as HTMLElement).style.top),
        })),
      );
    const movedBy = (afterPlaces[0]?.x ?? 0) - (beforePlaces[0]?.x ?? 0);
    for (const [i, place] of afterPlaces.entries()) {
      expect(place.x - (beforePlaces[i]?.x ?? 0)).toBeCloseTo(movedBy, 2);
      expect(place.y).toBeCloseTo(beforePlaces[i]?.y ?? 0, 2);
    }
    await ed.getByRole('button', { name: 'Undo', exact: true }).click();
    await editor.getByTestId('arrange-turn-right').click();
    await expect(editor.getByTestId('editor-slide').locator('[data-element]').first()).toHaveCSS(
      'transform',
      /matrix\(0, 1, -1, 0/,
    );
    await ed.getByRole('button', { name: 'Undo', exact: true }).click();
    await editor.getByTestId('arrange-flip-x').click();
    await expect(editor.getByTestId('editor-slide').locator('[data-element]').first()).toHaveCSS(
      'transform',
      /matrix\(-1, 0, 0, 1/,
    );
    await ed.getByRole('button', { name: 'Undo', exact: true }).click();
    await editor.getByTestId('arrange-rulers').check();
    await editor.getByTestId('arrange-grid').check();
    await expect(editor.getByTestId('editor-rulers')).toBeVisible();
    await expect(editor.getByTestId('editor-grid')).toBeVisible();
    await editor.getByTestId('arrange-snap').uncheck();
    await editor.getByTestId('arrange-snap').check();
    await editor.getByTestId('arrange-guides').check();
    await expect(editor.getByTestId('editor-guides')).toBeVisible();
    await editor.getByTestId('arrange-ungroup').click();
    await expect(editor.getByTestId('arrange-ungroup')).toBeDisabled();
    for (const width of [900, 1280]) {
      await sizeSlideEditor(app, ed, { width, height: width === 900 ? 560 : 720 });
      await expect
        .poll(
          () =>
            editor.getByTestId('editor-rulers').evaluate((rulers) => {
              const along = [...rulers.querySelectorAll('text:not([text-anchor])')].map((number) =>
                number.getBoundingClientRect(),
              );
              return Math.min(...along.slice(1).map((number, i) => number.left - (along[i]?.right ?? 0)));
            }),
          { message: `between the ruler’s numbers in a window ${String(width)} px wide` },
        )
        .toBeGreaterThanOrEqual(3);
    }
    for (const size of [
      { width: 1024, height: 645 },
      { width: 1280, height: 720 },
    ]) {
      await sizeSlideEditor(app, ed, size);
      await expectNoSeriousA11yIssues(ed, `Arrange at ${size.width} by ${size.height}`);
    }
  } finally {
    await app.close();
  }
});

test('a table cell stays editable inside its group; leaving typing selects the group, copies stay separate, and Shift-click lets it go', async () => {
  const { app, win, ed, editor, presentationId } = await start();
  try {
    await editorGroup(ed, 'Insert');
    await editor.getByTestId('add-table').click();
    await ed.getByTestId('table-rows').fill('2');
    await ed.getByTestId('table-columns').fill('2');
    await ed.getByRole('button', { name: 'Add table', exact: true }).click();
    const canvas = editor.getByTestId('editor-canvas');
    // Keep the exposed edge of an offset copy within the picker’s screen-pixel tolerance on every platform.
    await editor.getByTestId('zoom-out').click();
    await expect(editor.getByTestId('zoom-fit')).toHaveAttribute('aria-pressed', 'false');
    for (let step = 0; step < 14; step++) {
      const previousScale = await canvas.getAttribute('data-scale');
      const zoomScale = Number(previousScale);
      if (Math.abs(zoomScale - 0.25) < 0.0001) break;
      await editor.getByTestId(zoomScale > 0.25 ? 'zoom-out' : 'zoom-in').click();
      await expect(canvas).not.toHaveAttribute('data-scale', previousScale ?? '');
    }
    await expect(canvas).toHaveAttribute('data-scale', '0.2500');
    const box = await canvas.boundingBox();
    if (!box) throw new Error('no canvas');
    const selectionGeometry = () =>
      editor.locator('[data-selected]').evaluateAll((nodes) =>
        nodes.map((node) => {
          const rect = node.getBoundingClientRect();
          return {
            id: node.getAttribute('data-selected'),
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          };
        }),
      );
    await ed.mouse.dblclick(box.x + box.width * 0.3, box.y + box.height * 0.35);
    const typing = editor.locator('[data-editing="true"] .ProseMirror');
    await expect(typing).toBeVisible();
    await typing.fill('Placeholder table cell');
    await ed.keyboard.press('Escape');
    await expect(editor.getByTestId('editor-status')).toHaveText('8 elements selected');
    const originalSelection = await selectionGeometry();
    await canvas.focus();
    await ed.keyboard.press(`${mod}+D`);
    await expect(editor.getByTestId('editor-slide').locator('[data-element]')).toHaveCount(17);
    await expect(editor.getByTestId('editor-status')).toHaveText('8 elements selected');
    const copiedSelection = await selectionGeometry();
    const canvasAfterCopy = await canvas.boundingBox();
    const copyGroup = await editor.getByTestId('group-box').boundingBox();
    const scale = Number(await canvas.getAttribute('data-scale'));
    // Inside the cell's left border, away from the group's resize handles.
    const grab = { x: box.x + box.width * 0.1 + 4 * scale, y: box.y + box.height * 0.35 };
    await ed.mouse.click(grab.x, grab.y);
    await expect(editor.getByTestId('editor-status')).toHaveText('8 elements selected');
    const originalGroup = await editor.getByTestId('group-box').boundingBox();
    await test.info().attach('group-selection-geometry', {
      body: JSON.stringify(
        {
          cachedCanvas: box,
          canvasAfterCopy,
          canvasAfterClick: await canvas.boundingBox(),
          scaleAfterCopy: scale,
          scaleAfterClick: await canvas.getAttribute('data-scale'),
          fitAfterClick: await canvas.getAttribute('data-fit'),
          grab,
          originalSelection,
          copiedSelection,
          selectionAfterClick: await selectionGeometry(),
          copyGroup,
          groupAfterClick: originalGroup,
        },
        null,
        2,
      ),
      contentType: 'application/json',
    });
    expect(Math.abs((originalGroup?.x ?? -999) - (box.x + box.width * 0.1))).toBeLessThan(2);
    await ed.keyboard.down('Shift');
    await ed.mouse.click(grab.x, grab.y);
    await ed.keyboard.up('Shift');
    await expect(editor.getByTestId('editor-status')).toHaveText('Nothing selected');
    await editor.getByTestId('save-slides').click();
    await slideEditorClosed(app);
    const saved = await win.evaluate(
      (id) => (globalThis as PageGlobals).drashti.library.slidesForEdit(id),
      presentationId,
    );
    if (!saved.ok) throw new Error(saved.message);
    const cells = saved.doc.groups[0]?.slides[0]?.elements.filter((el) => el.groupId) ?? [];
    expect(cells).toHaveLength(16);
    expect(new Set(cells.map((el) => el.groupId)).size).toBe(2);
    expect(cells.filter((el) => el.kind === 'text' && el.text === 'Placeholder table cell')).toHaveLength(2);
  } finally {
    await app.close();
  }
});

test('a guide can be moved on the canvas with one Undo, and is saved with its slide', async () => {
  const { app, win, ed, editor, presentationId } = await start();
  try {
    await editorGroup(ed, 'Arrange');
    await editor.getByTestId('arrange-guides').check();
    await editor.getByRole('button', { name: 'Place guide lines…', exact: true }).click();
    await ed.getByRole('spinbutton', { name: 'Across guide 1', exact: true }).fill('400');
    await ed.getByTestId('editor-guide-settings').getByRole('button', { name: 'Done', exact: true }).click();
    const guides = editor.getByTestId('editor-guides');
    const before = await guides.locator('[data-x="400"]').boundingBox();
    const canvas = editor.getByTestId('editor-canvas');
    const box = await canvas.boundingBox();
    if (!before || !box) throw new Error('no guide or canvas');
    const scale = Number(await canvas.getAttribute('data-scale'));
    const x = before.x + before.width / 2;
    const y = box.y + box.height * 0.1;
    await ed.mouse.move(x, y);
    await ed.mouse.down();
    await ed.mouse.move(x + 100 * scale, y, { steps: 8 });
    await ed.mouse.up();
    await expect(guides.locator('[data-x="500"]')).toHaveCount(1);
    await ed.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(guides.locator('[data-x="400"]')).toHaveCount(1);
    await ed.getByRole('button', { name: 'Redo', exact: true }).click();
    await expect(guides.locator('[data-x="500"]')).toHaveCount(1);
    await editor.getByTestId('save-slides').click();
    await slideEditorClosed(app);
    const saved = await win.evaluate(
      (id) => (globalThis as PageGlobals).drashti.library.slidesForEdit(id),
      presentationId,
    );
    if (!saved.ok) throw new Error(saved.message);
    expect(saved.doc.groups[0]?.slides[0]?.guides?.x).toEqual([500]);
  } finally {
    await app.close();
  }
});

// Cmd/Ctrl+S saves and stays (alpha.31), Cmd/Ctrl+Enter saves and closes.
for (const key of ['S', 'Enter'])
  test(`Save while a picture’s size is being read waits for the picture and keeps it (${key})`, async () => {
    const { app, win, ed, editor, presentationId } = await start();
    try {
      const file = await drawPicture(
        win,
        join(mkdtempSync(join(tmpdir(), 'drashti-pending-picture-')), 'Placeholder pending.png'),
        halves('240,20,20', '20,220,20'),
      );
      const [mediaId = ''] = await importAndGetIds(win, [file]);
      await editorGroup(ed, 'Insert');
      await editor.getByTestId('add-media').click();
      await holdPictureSize(ed);
      await ed
        .getByTestId('media-picker')
        .getByRole('button', { name: /^Picture: Placeholder pending/ })
        .click();
      await ed.keyboard.press(`${mod}+${key}`);
      await expect(ed.getByTestId('media-picker-busy')).toBeVisible();
      await expect(editor.getByTestId('save-slides')).toBeDisabled();
      await releasePictureSize(ed);
      if (key === 'S') await expect(editor.getByTestId('editor-saved')).toHaveText('Saved');
      else await slideEditorClosed(app);
      const saved = await win.evaluate(
        (id) => (globalThis as PageGlobals).drashti.library.slidesForEdit(id),
        presentationId,
      );
      if (!saved.ok) throw new Error(saved.message);
      expect(saved.doc.groups[0]?.slides[0]?.elements).toEqual(
        expect.arrayContaining([expect.objectContaining({ mediaId, kind: 'image' })]),
      );
    } finally {
      await app.close();
    }
  });

test('a picture whose size is pending goes onto the slide it was chosen for when another slide is requested', async () => {
  const initial = await start();
  const { app, win, presentationId } = initial;
  try {
    await editorGroup(initial.ed, 'Slides');
    await initial.editor.getByTestId('slide-new').click();
    await initial.editor.getByTestId('save-slides').click();
    await slideEditorClosed(app);
    const before = await win.evaluate(
      (id) => (globalThis as PageGlobals).drashti.library.slidesForEdit(id),
      presentationId,
    );
    if (!before.ok) throw new Error(before.message);
    const secondId = before.doc.groups[0]?.slides[1]?.id;
    if (!secondId) throw new Error('no second slide');
    await win.getByTestId('edit-slides').click();
    const { ed, editor } = await slideEditorWindow(app);
    const file = await drawPicture(
      win,
      join(mkdtempSync(join(tmpdir(), 'drashti-picture-slide-')), 'Placeholder original slide.png'),
      halves('240,20,20', '20,220,20'),
    );
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    await editorGroup(ed, 'Insert');
    await editor.getByTestId('add-media').click();
    await holdPictureSize(ed);
    await ed
      .getByTestId('media-picker')
      .getByRole('button', { name: /^Picture: Placeholder original slide/ })
      .click();
    await win.evaluate(({ id, slide }) => (globalThis as PageGlobals).drashti.slideEditor.open(id, slide), {
      id: presentationId,
      slide: secondId,
    });
    await expect(editor.getByTestId('editor-slide').locator('[data-element]')).toHaveCount(0);
    await releasePictureSize(ed);
    await expect(editor.locator(`[data-element][data-media-id="${mediaId}"]`).first()).toBeAttached();
    await expect(editor.getByTestId('editor-slide').locator('[data-element]')).toHaveCount(0);
    await editor.getByTestId('editor-slide-thumb').first().click();
    await expect(editor.getByTestId('editor-slide').locator(`[data-media-id="${mediaId}"]`)).toHaveCount(1);
  } finally {
    await app.close();
  }
});

test('Arrange finishes cell typing before it turns or ungroups the complete table', async () => {
  const { app, ed, editor } = await start();
  try {
    await editorGroup(ed, 'Insert');
    await editor.getByTestId('add-table').click();
    await ed.getByTestId('table-rows').fill('2');
    await ed.getByTestId('table-columns').fill('2');
    await ed.getByRole('button', { name: 'Add table', exact: true }).click();
    await editorGroup(ed, 'Arrange');
    const box = await editor.getByTestId('editor-canvas').boundingBox();
    if (!box) throw new Error('no canvas');
    await ed.mouse.dblclick(box.x + box.width * 0.3, box.y + box.height * 0.35);
    await editor.locator('[data-editing="true"] .ProseMirror').fill('Placeholder toolbar cell');
    await editor.getByTestId('arrange-turn-right').click();
    await expect(editor.getByTestId('editor-status')).toHaveText('8 elements selected');
    await expect
      .poll(() =>
        editor
          .getByTestId('editor-slide')
          .locator('[data-element]')
          .evaluateAll(
            (elements) =>
              elements.filter((el) => (el as HTMLElement).style.transform.includes('rotate(90deg)')).length,
          ),
      )
      .toBe(8);
    await ed.getByRole('button', { name: 'Undo', exact: true }).click();
    await ed.mouse.dblclick(box.x + box.width * 0.3, box.y + box.height * 0.35);
    await editor.locator('[data-editing="true"] .ProseMirror').fill('Placeholder kept before ungroup');
    await editor.getByTestId('arrange-ungroup').click();
    await expect(editor.getByTestId('arrange-ungroup')).toBeDisabled();
    await expect(editor.getByTestId('editor-slide')).toContainText('Placeholder kept before ungroup');
  } finally {
    await app.close();
  }
});
