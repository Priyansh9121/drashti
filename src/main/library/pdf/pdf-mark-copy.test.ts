import { degrees, PDFDocument, StandardFonts } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { expect, it } from 'vitest';
import { cropPdfCopy } from '../../../shared/pdf/pdf-crop-copy';
import { markPdfCopy } from '../../../shared/pdf/pdf-mark-copy';

async function pdf(width: number, height: number, words: string, x: number, y: number, more?: object) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([width, height]);
  page.drawText(words, { x, y, size: 10, font: await doc.embedFont(StandardFonts.Helvetica) });
  const { crop, turn } = { crop: undefined, turn: 0, ...more } as {
    crop?: [number, number, number, number];
    turn: number;
  };
  if (crop) page.setCropBox(...crop);
  page.setRotation(degrees(turn));
  return doc.save({ useObjectStreams: false });
}
/** Where words stand on the page as it is shown, from its top left. */
async function places(data: Uint8Array) {
  const loading = getDocument({ data: data.slice(), useSystemFonts: false });
  try {
    const page = await (await loading.promise).getPage(1);
    const view = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    return {
      width: view.width,
      height: view.height,
      words: Object.fromEntries(
        items.flatMap((item) => {
          if (!('str' in item) || !item.str.trim()) return [];
          const [a, b, , , x, y] = item.transform as number[];
          const [left, top] = view.convertToViewportPoint(x ?? 0, y ?? 0) as [number, number];
          const [toX, toY] = view.convertToViewportPoint((x ?? 0) + (a ?? 0), (y ?? 0) + (b ?? 0)) as [
            number,
            number,
          ];
          return [[item.str, [left, top, toX - left, toY - top].map((n) => Math.round(n * 100) / 100)]];
        }),
      ),
    };
  } finally {
    await loading.destroy();
  }
}

for (const turn of [0, 90, 180, 270])
  for (const turns of [0, 1, 2, 3])
    it(`lays the marks upright where they were made: a page of ${String(turn)} degrees with cut edges, turned ${String(turns)} times`, async () => {
      // 200 wide and 300 high is seen of the page.
      const page = await pdf(400, 500, 'Placeholder page', 120, 200, { crop: [100, 150, 200, 300], turn });
      const before = page.slice();
      const wide = (turn / 90 + turns) % 2 === 1;
      const [width, height] = wide ? [300, 200] : [200, 300];
      // Ten in from the left, twenty down from the top.
      const over = await pdf(width, height, 'Placeholder mark', 10, height - 20);
      const copy = await markPdfCopy(page, [{ turns, over }]);
      const shown = await places(copy);
      expect(shown).toMatchObject({ width, height });
      expect(shown.words['Placeholder mark']).toEqual([10, 20, 10, 0]);
      expect(shown.words['Placeholder page']).toBeDefined();
      expect(page).toEqual(before);
    });

it('cuts the edges of a marked page after the marks are on it', async () => {
  const over = await pdf(400, 500, 'Placeholder mark', 100, 400);
  const copy = await cropPdfCopy(
    await markPdfCopy(await pdf(400, 500, 'Placeholder page', 100, 300), [{ over }]),
    [{ x: 0.1, y: 0.1, w: 0.8, h: 0.8 }],
  );
  expect((await places(copy)).words['Placeholder mark']).toEqual([60, 50, 10, 0]);
});

it('leaves a PDF with nothing on its pages as it is, byte for byte', async () => {
  const page = await pdf(400, 500, 'Placeholder page', 100, 300);
  expect(await markPdfCopy(page, [undefined])).toBe(page);
});
