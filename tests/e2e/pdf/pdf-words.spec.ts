import { expect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { thickenedWordsPdf } from '../../../src/main/documents/testing/pdf-native-effects';
import { generatedWordSubsetPdf } from '../../fixtures/pdf-word-subset';
import { inspectPdf, occurrences } from './pdf-export-oracle';
import { sizeSlideEditor } from '../helpers/helpers';
import { openGeneratedPdf, savePdfCopy, usePdfTools } from './pdf-tools-fixtures';

// Generated placeholder words only. First run after alpha.21 is published.
test('each printed line of a paragraph is a line of its own, and one made longer than the page has room for stays on it', async () => {
  const lines = ['Placeholder paragraph first line', 'Placeholder paragraph next line', 'Last words'];
  const s = await openGeneratedPdf([
    { width: 480, height: 320, marker: 'Placeholder footer', paragraphLines: lines },
  ]);
  try {
    const slide = s.editor.getByTestId('editor-slide');
    const line = (words: string) => slide.locator('[data-element]').filter({ hasText: words });
    for (const words of lines) await expect(line(words)).toHaveCount(1);
    await line('first line').dblclick();
    const typing = s.editor.getByTestId('text-editing');
    await expect(typing).toBeFocused();
    await typing.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    const revised =
      'Placeholder changed paragraph with enough extra words to reach past the right edge of the original page.';
    await s.ed.keyboard.insertText(revised);
    await typing.press('Escape');
    await expect(line(revised)).toHaveCount(1);
    const drawn = await line(revised).evaluate((el) => {
      const letters = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const rects: DOMRect[] = [];
      while (letters.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(letters.currentNode);
        rects.push(...range.getClientRects());
      }
      const page = el.closest('[data-testid="editor-slide"]')?.getBoundingClientRect().right ?? 0;
      return {
        tops: new Set(rects.map((rect) => Math.round(rect.top))).size,
        inside: rects.every((r) => r.right <= page),
      };
    });
    expect(drawn).toEqual({ tops: 1, inside: true });
    for (const words of lines.slice(1)) await expect(line(words)).toHaveCount(1);
    s.unchanged();
  } finally {
    await s.app.close();
  }
});

test('a newly typed Gujarati letter uses bundled Noto on the page and stays searchable in the PDF copy', async () => {
  const s = await openGeneratedPdf([], generatedWordSubsetPdf);
  try {
    // A sound PDF has nothing to be warned of; that new words are in Drashti's letters is said when they are typed.
    await expect(s.editor.getByRole('button', { name: 'About this file', exact: true })).toHaveCount(0);
    const box = s.editor
      .getByTestId('editor-slide')
      .locator('[data-element]')
      .filter({ hasText: 'Placeholder source letters' });
    await box.dblclick();
    const typing = s.editor.getByTestId('text-editing');
    await expect(typing).toBeFocused();
    await typing.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    const letters = 'કખગઘઙ ક્ષ';
    await s.ed.keyboard.insertText(letters);
    await expect(typing).toHaveText(letters);
    await typing.press('Escape');
    await expect(s.editor.getByTestId('editor-said')).toContainText('in Drashti’s own letters');
    const rendered = s.editor
      .getByTestId('editor-slide')
      .locator('[data-element]')
      .filter({ hasText: letters });
    await expect(rendered).toHaveCount(1);
    const fonts = await rendered.evaluate((node) =>
      [node, ...node.querySelectorAll('span')].map((part) => getComputedStyle(part).fontFamily),
    );
    expect(fonts.some((family) => family.includes('Noto Sans Gujarati'))).toBe(true);
    // Independent shaped-glyph reference from the bundled font, not the source subset or PDF text map.
    const fontSize = await rendered.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    // The line is as wide as the page shows it: narrower or wider letters than the font's own where the print was so.
    const drawnWide = await rendered.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const slide = el.closest('[data-testid="editor-slide"]');
      if (!(slide instanceof HTMLElement)) throw new Error('No page');
      return (range.getBoundingClientRect().width / slide.getBoundingClientRect().width) * slide.offsetWidth;
    });
    const reference = await s.ed.evaluate(
      ({ text, fontSize, drawnWide }) => {
        const canvas = document.createElement('canvas');
        canvas.width = 240;
        canvas.height = 60;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('No reference canvas');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#000000';
        ctx.font = `400 ${fontSize}px "Noto Sans Gujarati"`;
        ctx.translate(20, 30);
        ctx.scale(drawnWide / ctx.measureText(text).width, 1);
        ctx.fillText(text, 0, 0);
        return {
          pixels: [...ctx.getImageData(0, 0, canvas.width, canvas.height).data],
          width: canvas.width,
          height: canvas.height,
        };
      },
      { text: letters, fontSize, drawnWide },
    );
    await usePdfTools(s.ed);
    const output = join(s.folder, 'Placeholder Gujarati copy.pdf');
    await savePdfCopy(s.app, s.ed, output);
    const pages = await inspectPdf(output);
    expect(pages).toHaveLength(1);
    const printed = pages[0];
    if (!printed) throw new Error('Missing printed page');
    expect(occurrences(printed.words, letters)).toBe(1);
    const expectedInk = inkShape(reference.pixels, reference.width, reference.height);
    const printedInk = inkShape(printed.pixels, printed.rasterWidth, printed.rasterHeight);
    expect(expectedInk.points.length).toBeGreaterThan(30);
    expect(printedInk.width).toBeGreaterThan(0);
    expect(Math.abs(printedInk.width - expectedInk.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(printedInk.height - expectedInk.height)).toBeLessThanOrEqual(2);
    // Allow one raster pixel for PDF.js/Chromium antialiasing; tofu and missing conjuncts fail both directions.
    expect(inkCoverage(expectedInk, printedInk)).toBeGreaterThan(0.95);
    expect(inkCoverage(printedInk, expectedInk)).toBeGreaterThan(0.95);
    s.unchanged();
  } finally {
    await s.app.close();
  }
});

test('printed letters that Drashti cannot type over say so, and one press writes them anew in their place', async () => {
  test.setTimeout(180_000);
  const s = await openGeneratedPdf([], () => thickenedWordsPdf('1 0 0'));
  try {
    const page = s.editor.getByTestId('editor-slide');
    /** Where the page has its one printed line: 20 to 85 of 240 across, 48 to 63 of 160 down. */
    const printed = async () => {
      const box = await page.boundingBox();
      if (!box) throw new Error('no page');
      const [across, down] = [box.width / 240, box.height / 160];
      return { x: box.x + 20 * across, y: box.y + 48 * down, width: 65 * across, height: 15 * down };
    };
    const anew = s.editor.getByTestId('write-anew');
    await expect(anew).toHaveCount(0);
    const shots = process.env['A31_PDF_OUT'];
    for (const width of [1024, 1280, 1440, 1920]) {
      await sizeSlideEditor(s.app, s.ed, { width, height: Math.round(width * 0.63) });
      const at = await printed();
      // Beside it first: nothing is chosen.
      await s.ed.mouse.click(at.x + at.width * 2.5, at.y + at.height * 5);
      await expect(anew).toHaveCount(0);
      await s.ed.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
      await expect(s.editor.getByTestId('editor-line')).toContainText(
        'These letters cannot be changed, only written anew.',
      );
      await expect(anew).toBeInViewport({ ratio: 1 });
      const [key, bar] = [await anew.boundingBox(), await s.editor.getByTestId('editor-line').boundingBox()];
      expect(key?.height).toBeGreaterThanOrEqual(32);
      expect((key?.y ?? 0) + (key?.height ?? 0)).toBeLessThanOrEqual((bar?.y ?? 0) + (bar?.height ?? 0));
      if (shots) writeFileSync(join(shots, `anew-${width}.png`), await s.ed.screenshot());
    }
    await sizeSlideEditor(s.app, s.ed, { width: 1280, height: 720 });
    await anew.click();
    const typing = s.editor.getByTestId('text-editing');
    await expect(typing).toBeFocused();
    await s.ed.keyboard.insertText('Placeholder anew');
    if (shots) writeFileSync(join(shots, 'anew-typing.png'), await s.ed.screenshot());
    await typing.press('Escape');
    const written = page.locator('[data-element]').filter({ hasText: 'Placeholder anew' });
    await expect(written).toHaveCount(1);
    const [now, place] = [await written.boundingBox(), await printed()];
    expect(Math.abs((now?.x ?? 0) - place.x)).toBeLessThan(place.height / 2);
    expect(Math.abs((now?.y ?? 0) + (now?.height ?? 0) / 2 - place.y - place.height / 2)).toBeLessThan(
      place.height / 2,
    );
    // Longer than the printed line, it is still no box too small for its words.
    await expect(s.editor.getByTestId('thumb-overset')).toHaveCount(0);
    if (shots) writeFileSync(join(shots, 'anew-done.png'), await s.ed.screenshot());
    s.unchanged();
  } finally {
    await s.app.close();
  }
});

test('Find next and replacement span PDF pages, and Replace all undoes once', async () => {
  const s = await openGeneratedPdf([
    { width: 480, height: 320, marker: 'Placeholder alpha page one' },
    { width: 480, height: 320, marker: 'Placeholder alpha page two' },
  ]);
  try {
    await s.ed.keyboard.press(process.platform === 'darwin' ? 'Meta+f' : 'Control+f');
    await s.editor.getByTestId('find-text').fill('alpha');
    await expect(s.editor.getByTestId('find-count')).toHaveText('1 of 2');
    await s.editor.getByTestId('find-next').click();
    await expect(s.editor.getByTestId('find-count')).toHaveText('2 of 2');
    await expect(s.editor.getByTestId('find-where')).toContainText('Page 2');
    await s.editor.getByTestId('replace-text').fill('beta');
    await s.editor.getByTestId('replace-one').click();
    await expect(s.editor.getByTestId('editor-slide')).toContainText('Placeholder beta page two');
    await s.editor.getByTestId('find-text').fill('Placeholder');
    await s.editor.getByTestId('replace-text').fill('Generated');
    await s.editor.getByTestId('replace-all').click();
    await expect(s.editor.getByTestId('find-count')).toHaveText('None found');
    await s.editor.getByTestId('find-close').click();
    await s.ed.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
    await s.ed.keyboard.press(process.platform === 'darwin' ? 'Meta+f' : 'Control+f');
    await s.editor.getByTestId('find-text').fill('Placeholder');
    await expect(s.editor.getByTestId('find-count')).toHaveText('2 of 2');
    await expect(s.editor.getByTestId('editor-slide')).toContainText('Placeholder beta page two');
    s.unchanged();
  } finally {
    await s.app.close();
  }
});

interface InkShape {
  width: number;
  height: number;
  points: [number, number][];
}
function inkShape(pixels: ArrayLike<number>, width: number, height: number): InkShape {
  const points: [number, number][] = [];
  let left = width,
    top = height,
    right = -1,
    bottom = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      if ((pixels[at] ?? 255) > 180 || (pixels[at + 1] ?? 255) > 180 || (pixels[at + 2] ?? 255) > 180)
        continue;
      points.push([x, y]);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  return {
    width: Math.max(0, right - left + 1),
    height: Math.max(0, bottom - top + 1),
    points: points.map(([x, y]) => [x - left, y - top]),
  };
}
function inkCoverage(source: InkShape, target: InkShape): number {
  const ink = new Set(target.points.map(([x, y]) => `${x},${y}`));
  let found = 0;
  for (const [x, y] of source.points) {
    let near = false;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (ink.has(`${x + dx},${y + dy}`)) near = true;
    if (near) found++;
  }
  return source.points.length ? found / source.points.length : 0;
}
