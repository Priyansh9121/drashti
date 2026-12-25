import { expect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  sizeSlideEditor,
  slideEditorClosed,
  slideEditorWindow,
} from '../helpers/helpers';

/*
 * Quick, Steady and Slow (alpha.29, scope row 6): the pace beside a transition's seconds in the slide editor and on a
 * Repeat playlist's line, in English and Gujarati, setting the length; saved with the presentation as that length and
 * read back as its pace when the editor opens again. Placeholder words only.
 */

test('a transition’s pace sets its seconds, saves with the presentation and comes back; Repeat Slides offers it too', async () => {
  test.setTimeout(180_000);
  const { app, userData } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.setViewportSize({ width: 1280, height: 720 });
    const file = join(userData, 'Placeholder Pace.txt');
    writeFileSync(file, '[Verse]\nPlaceholder pace words\n\nPlaceholder second words\n');
    const [id = ''] = await importAndGetIds(win, [file]);
    expect(id).not.toBe('');
    const open = async () => {
      const opened = await win.evaluate(
        (pid) => (globalThis as PageGlobals).drashti.slideEditor.open(pid, null),
        id,
      );
      expect(opened.ok).toBe(true);
      const shown = await slideEditorWindow(app);
      await sizeSlideEditor(app, shown.ed, { width: 1600, height: 1000 });
      await expect(shown.editor.getByTestId('slide-panel')).toBeVisible();
      return shown;
    };

    let { editor } = await open();
    // A kept alpha.28 kind has its seconds only.
    await editor.getByTestId('slide-transition').selectOption('dissolve');
    await expect(editor.getByTestId('slide-transition-seconds')).toBeVisible();
    await expect(editor.getByTestId('slide-transition-pace')).toHaveCount(0);

    // A new kind starts at Steady, its reviewed length; Slow sets 1.6 times it.
    await editor.getByTestId('slide-transition').selectOption('clock-wipe');
    const pace = editor.getByTestId('slide-transition-pace');
    await expect(pace).toHaveValue('steady');
    await expect(pace).toHaveAccessibleName('Pace (ગતિ)');
    await expect(pace.locator('option')).toHaveText(['Quick (ઝડપી)', 'Steady (મધ્યમ)', 'Slow (ધીમી)']);
    await expect(editor.getByTestId('slide-transition-seconds')).toHaveValue('0.9');
    await pace.selectOption('slow');
    await expect(editor.getByTestId('slide-transition-seconds')).toHaveValue('1.4');
    // Seconds typed between the three read as Other, which cannot be chosen; a pace sets them again.
    await editor.getByTestId('slide-transition-seconds').fill('1');
    await expect(pace).toHaveValue('other');
    await expect(pace.locator('option[value="other"]')).toBeDisabled();
    await pace.selectOption('slow');
    await expect(pace).toHaveValue('slow');
    await expect(pace.locator('option[value="other"]')).toHaveCount(0);

    // The presentation's own: a WebGL kind at Quick.
    await editor.getByTestId('presentation-transition').selectOption('gl-ripple');
    await editor.getByTestId('presentation-transition-pace').selectOption('quick');
    await expect(editor.getByTestId('presentation-transition-seconds')).toHaveValue('0.6');

    await editor.getByTestId('save-slides').click();
    await slideEditorClosed(app);
    const saved = await win.evaluate(async (pid) => {
      const doc = await (globalThis as PageGlobals).drashti.library.getPresentation(pid);
      return { presentation: doc?.transition, slide: doc?.groups[0]?.slides[0]?.transition };
    }, id);
    expect(saved).toEqual({
      presentation: { kind: 'gl-ripple', durationMs: 600 },
      slide: { kind: 'clock-wipe', durationMs: 1440 },
    });

    // Opened again, each reads back at its pace.
    ({ editor } = await open());
    await expect(editor.getByTestId('slide-transition')).toHaveValue('clock-wipe');
    await expect(editor.getByTestId('slide-transition-pace')).toHaveValue('slow');
    await expect(editor.getByTestId('presentation-transition-pace')).toHaveValue('quick');
    // Nothing changed: Close closes it.
    await expect(editor.getByTestId('save-slides')).toContainText('Close');
    await editor.getByTestId('save-slides').click();
    await slideEditorClosed(app);

    // A Repeat Slides playlist's line, in the operator window.
    await win.getByRole('button', { name: 'New playlist or folder' }).click();
    await win.getByRole('menuitem', { name: 'Repeat Slides' }).click();
    await win.getByRole('textbox', { name: 'Playlist name' }).fill('Placeholder Pace Lobby');
    await win.keyboard.press('Enter');
    // Made, named and opened at once.
    const node = win.getByTestId('playlist-node').filter({ hasText: 'Placeholder Pace Lobby' });
    await expect(node).toHaveAttribute('data-playlist-kind', 'repeat');
    await expect(node).toHaveAttribute('data-open', 'true');
    await expect(win.getByTestId('repeat-bar')).toBeVisible();
    await expect(win.getByTestId('repeat-transition-pace')).toHaveCount(0);
    await win.getByTestId('repeat-transition').selectOption('stack');
    const repeatPace = win.getByTestId('repeat-transition-pace');
    await expect(repeatPace).toHaveValue('steady');
    await expect(win.getByTestId('repeat-transition-seconds')).toHaveValue('0.7');
    await repeatPace.selectOption('quick');
    await expect(win.getByTestId('repeat-transition-seconds')).toHaveValue('0.42');
    await expect(repeatPace).toHaveValue('quick');
  } finally {
    await app.close();
  }
});
