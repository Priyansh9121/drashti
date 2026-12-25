import { expect, test } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  clippedWordsPdf,
  maskedWordsPdf,
  PDF_EDITABLE_WORDS,
} from '../../../src/main/documents/testing/pdf-native-effects';
import { publicSlides, sourceWord } from '../decks/deck-edit-fixtures';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  slideEditorClosed,
  slideEditorWindow,
} from '../helpers/helpers';

test('clipped and masked PDF drawings stay in place after editing their page words', async () => {
  test.setTimeout(180_000);
  const folder = mkdtempSync(join(tmpdir(), 'drashti-pdf-effects-'));
  try {
    const samples = [
      {
        name: 'Placeholder clipped page',
        bytes: clippedWordsPdf(),
      },
      {
        name: 'Placeholder masked page',
        bytes: maskedWordsPdf(),
      },
    ].map((sample) => {
      const file = join(folder, sample.name + '.pdf');
      writeFileSync(file, sample.bytes);
      return { ...sample, file };
    });

    const { app } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const ids = await importAndGetIds(
        win,
        samples.map((sample) => sample.file),
      );
      for (const [index, sample] of samples.entries()) {
        const id = ids[index];
        if (!id) throw new Error('The generated PDF was not imported.');
        const before = await publicSlides(win, id);
        await openLibrary(win);
        await win
          .getByTestId('presentation-list')
          .getByTestId('presentation-row')
          .filter({ hasText: sample.name })
          .click();
        await win.getByTestId('edit-slides').click();
        const { ed, editor } = await slideEditorWindow(app);
        const words = sourceWord(editor, PDF_EDITABLE_WORDS);
        await expect(words).toBeVisible();
        expect(await publicSlides(win, id)).toEqual(before);
        await words.dblclick({ position: { x: 5, y: 5 } });
        const typing = editor.getByTestId('text-editing');
        await expect(typing).toBeFocused();
        // Chosen with the keys, as a person does: fill()'s DOM range can lose to the box's own check just
        // after it takes the keyboard, which puts the double-click's caret back.
        await typing.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
        await ed.keyboard.insertText('Placeholder revised words');
        await expect(typing).toHaveText('Placeholder revised words');
        await editor.getByTestId('save-slides').click();
        await slideEditorClosed(app);

        const [saved] = await publicSlides(win, id);
        const elements = saved?.slide.elements ?? [];
        // The page keeps its picture, drawings and all; over it only a patch where the old words were, and the new ones.
        const [picture, paper, ...over] = elements;
        const revised = over.pop();
        // As large as its page already: "fit" and "stretch" are the same there.
        expect(picture).toEqual({ ...before[0]?.slide.elements[0], fit: 'stretch' });
        expect(revised?.kind === 'text' && revised.text).toBe('Placeholder revised words');
        if (paper?.kind !== 'shape') throw new Error('no patch');
        const { x, y, width, height } = paper.frame;
        for (const { frame } of over) {
          expect(frame.x).toBeGreaterThanOrEqual(x - height / 10);
          expect(frame.y).toBeGreaterThanOrEqual(y - height / 10);
          expect(frame.x + frame.width).toBeLessThanOrEqual(x + width + height / 10);
          expect(frame.y + frame.height).toBeLessThanOrEqual(y + height + height / 10);
        }
        expect(readFileSync(sample.file)).toEqual(sample.bytes);
      }
    } finally {
      await app.close();
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
