import { nodePdfAssets } from '../import/testing/pdfjs-assets';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type * as PdfJs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { editablePdfPage } from '../../shared/pdf/pdf-edit-page';
import { PresentationRepo } from '../db/library/presentations';
import { originalWorld } from '../import/testing/original-fixture';
import { ImportedSlides } from '../library/slides/imported-slides';
import { editDocOf } from '../library/slides/slides';
import type { PreparedSourcePage } from '../../shared/decks/editable-source';
import { WORDS_AS_PRINTED } from '../../shared/pdf/pdf-word-font';
import type { SourceReader } from './source-reader';
import { sourceWrite } from './source-write';
import {
  clearedMaskWordsPdf,
  clippedDeckPdf,
  clippedGlyphsPdf,
  clippedWordsPdf,
  formWordsPdf,
  longTextEffectPdf,
  manyShapesPdf,
  rowInOneOrderPdf,
  tableInRowOrdersPdf,
  thickenedWordsPdf,
  maskedWordsPdf,
  nonIsolatedGroupPdf,
  paintedClipEffectPdf,
  rotatedCurveEffectPdf,
  rotatedGroupedEffectPdf,
  rotatedPictureEffectPdf,
  strokedEffectPdf,
  unusedBlendModePdf,
  PDF_EDITABLE_WORDS,
  PDF_GROUP_WORDS,
} from './testing/pdf-native-effects';

const require = createRequire(import.meta.url);
const pdfPackage = require.resolve('pdfjs-dist/package.json');
let pdfjs: typeof PdfJs;
let oldWorker: PropertyDescriptor | undefined;

beforeAll(async () => {
  pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const worker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  oldWorker = Object.getOwnPropertyDescriptor(globalThis, 'pdfjsWorker');
  Object.defineProperty(globalThis, 'pdfjsWorker', { configurable: true, writable: true, value: worker });
});

afterAll(() => {
  if (oldWorker) Object.defineProperty(globalThis, 'pdfjsWorker', oldWorker);
  else Reflect.deleteProperty(globalThis, 'pdfjsWorker');
});

async function withPdf<T>(bytes: Buffer, use: (doc: PDFDocumentProxy) => Promise<T>): Promise<T> {
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    useSystemFonts: false,
    disableFontFace: true,
    stopAtErrors: true,
    ...nodePdfAssets(dirname(pdfPackage)),
  });
  try {
    const doc = await task.promise;
    return await use(doc);
  } finally {
    await task.destroy();
  }
}

async function withPage(
  bytes: Buffer,
  use: (doc: PDFDocumentProxy, page: PDFPageProxy) => Promise<void>,
): Promise<void> {
  await withPdf(bytes, async (doc) => use(doc, await doc.getPage(1)));
}

// Use the same Node canvas package PDF.js uses, resolved from PDF.js itself.
const canvas = createRequire(pdfPackage)('@napi-rs/canvas') as {
  loadImage(bytes: Buffer): Promise<{ width: number; height: number }>;
  createCanvas(
    width: number,
    height: number,
  ): {
    getContext(type: '2d'): {
      drawImage(image: object, x: number, y: number): void;
      fillStyle: string;
      fillRect(x: number, y: number, width: number, height: number): void;
      getImageData(x: number, y: number, width: number, height: number): { data: Uint8ClampedArray };
    };
  };
};

async function centerPixel(png: Uint8Array): Promise<number[]> {
  const image = await canvas.loadImage(Buffer.from(png));
  const ctx = canvas.createCanvas(image.width, image.height).getContext('2d');
  ctx.drawImage(image, 0, 0);
  return [...ctx.getImageData(Math.floor(image.width / 2), Math.floor(image.height / 2), 1, 1).data];
}

describe('editing generated PDF pages with clipping and masks', () => {
  it('keeps clipped graphics as pictures on both sides of editable words in paint order', async () => {
    await withPage(clippedWordsPdf(), async (doc, page) => {
      const list = await page.getOperatorList({ annotationMode: 0 });
      expect(list.fnArray).toContain(pdfjs.OPS.clip);
      expect(list.fnArray).toContain(pdfjs.OPS.eoClip);

      const result = await editablePdfPage(doc, page, pdfjs.OPS);
      expect(result.elements).toMatchObject([
        { kind: 'image', frame: { x: 10, y: 118, width: 25, height: 30 } },
        { kind: 'text', text: PDF_EDITABLE_WORDS },
        { kind: 'image', frame: { x: 70, y: 116, width: 30, height: 20 } },
      ]);
      const [below, above] = result.assets;
      if (!below || !above) throw new Error('Clipped paint was not retained.');
      expect(await centerPixel(below.png)).toEqual([255, 0, 0, 255]);
      expect(await centerPixel(above.png)).toEqual([0, 255, 0, 255]);
    });
  });

  it('keeps alpha-masked paint as a translucent picture and the other words editable', async () => {
    await withPage(maskedWordsPdf(), async (doc, page) => {
      const list = await page.getOperatorList({ annotationMode: 0 });
      expect(list.fnArray).toContain(pdfjs.OPS.beginGroup);
      expect(
        list.fnArray.some((fn, index) => {
          const args: unknown = list.argsArray[index];
          return (
            fn === pdfjs.OPS.setGState &&
            Array.isArray(args) &&
            Array.isArray(args[0]) &&
            args[0].some(
              (entry: unknown) => Array.isArray(entry) && entry[0] === 'SMask' && entry[1] !== false,
            )
          );
        }),
      ).toBe(true);

      const result = await editablePdfPage(doc, page, pdfjs.OPS);
      expect(result.elements).toMatchObject([
        { kind: 'image', frame: { x: 30, y: 100, width: 60, height: 40 } },
        { kind: 'text', text: PDF_EDITABLE_WORDS },
      ]);
      expect(result.assets).toHaveLength(1);
      const asset = result.assets[0];
      if (!asset) throw new Error('Masked paint was not retained.');
      const pixel = await centerPixel(asset.png);
      expect(pixel.slice(0, 3)).toEqual([0, 0, 255]);
      expect(pixel[3]).toBeGreaterThanOrEqual(126);
      expect(pixel[3]).toBeLessThanOrEqual(129);
    });
  });

  it('keeps text whose glyphs are cut by a clip in a picture', async () => {
    await withPage(clippedGlyphsPdf(), async (doc, page) => {
      const result = await editablePdfPage(doc, page, pdfjs.OPS);
      expect(result.elements).toMatchObject([{ kind: 'image' }]);
      expect(result.elements[0]?.frame.width).toBeLessThanOrEqual(18);
      expect(result.assets).toHaveLength(1);
    });
  });
});

function effectDeckPdf(paint: readonly string[][]): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const kids: string[] = [];
  for (const commands of paint) {
    const body = [...commands, `0 0 0 rg BT /F1 24 Tf 1 0 0 1 36 1030 Tm (${PDF_EDITABLE_WORDS}) Tj ET`].join(
      '\n',
    );
    const contents = objects.push(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    const page = objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1920 1080] /Contents ${contents} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
    );
    kids.push(`${page} 0 R`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let pdf = '%PDF-1.4\n';
  const xref = ['0000000000 65535 f \n'];
  for (const [index, object] of objects.entries()) {
    xref.push(`${String(pdf.length).padStart(10, '0')} 00000 n \n`);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  return Buffer.from(
    `${pdf}xref\n0 ${xref.length}\n${xref.join('')}trailer\n<< /Root 1 0 R /Size ${xref.length} >>\nstartxref\n${pdf.length}\n%%EOF\n`,
  );
}

const smallPaint = (count: number) =>
  Array.from({ length: count }, (_, i) => {
    const x = 26 + (i % 10) * 176;
    const y = 50 + Math.floor(i / 10) * 180;
    return `q ${x} ${y} 24 18 re W n 1 0 0 rg ${x - 4} ${y - 4} 32 26 re f Q`;
  });

async function expectFullPaint(doc: PDFDocumentProxy, page: PDFPageProxy, count: number): Promise<void> {
  const result = await editablePdfPage(doc, page, pdfjs.OPS);
  expect(result.elements).toHaveLength(count);
  expect(result.assets).toHaveLength(count);
  const scale = Math.min(2, 2048 / Math.max(result.width, result.height));
  const viewport = page.getViewport({ scale });
  const width = Math.ceil(viewport.width),
    height = Math.ceil(viewport.height);
  const whole = canvas.createCanvas(width, height).getContext('2d');
  await page.render({ canvas: null, canvasContext: whole as never, viewport, annotationMode: 0 }).promise;
  const assembled = canvas.createCanvas(width, height).getContext('2d');
  assembled.fillStyle = '#ffffff';
  assembled.fillRect(0, 0, width, height);
  for (const element of result.elements) {
    const asset = result.assets.find(({ id }) => id === element.id);
    if (!asset) throw new Error('Missing generated PDF paint.');
    const image = await canvas.loadImage(Buffer.from(asset.png));
    assembled.drawImage(image, Math.round(element.frame.x * scale), Math.round(element.frame.y * scale));
  }
  const expected = whole.getImageData(0, 0, width, height).data;
  const actual = assembled.getImageData(0, 0, width, height).data;
  let differingPixels = 0;
  for (let offset = 0; offset < expected.length; offset += 4) {
    // Allow the rounding introduced by encoding a transparent crop as PNG.
    if (
      expected
        .subarray(offset, offset + 4)
        .some((value, channel) => Math.abs(value - (actual[offset + channel] ?? 0)) > 2)
    )
      differingPixels++;
  }
  expect(differingPixels).toBe(0);
}

describe('whole paint on PDF effect pages', () => {
  it.each([
    ['a filled border', '48 40 145 90 re B'],
    ['a closed filled border', '48 40 m 193 40 l 193 130 l 48 130 l b'],
    ['a closed stroke', '48 40 m 193 40 l 193 130 l 48 130 l s'],
    ['an acute miter', '0 j 10 M 35 60 m 130 72 l 35 84 l S'],
    ['a diagonal square cap', '2 J 55 35 m 135 115 l S'],
    ['a transformed hairline', 'q 3 0.5 1 0.75 40 25 cm 0 w 2 J 5 15 m 35 55 l S Q'],
  ])('matches the full page for %s', async (_, paint) => {
    await withPage(strokedEffectPdf(paint), (doc, page) => expectFullPaint(doc, page, 1));
  });

  it.each(['f', 'B'])('keeps a path that paints (%s) and establishes a clip', async (paint) => {
    await withPage(paintedClipEffectPdf(paint), (doc, page) => expectFullPaint(doc, page, 2));
  });

  it.each([
    ['a rotated curve', rotatedCurveEffectPdf],
    ['a rotated picture', rotatedPictureEffectPdf],
  ])('matches the full page for %s', async (_, fixture) => {
    await withPage(fixture(), (doc, page) => expectFullPaint(doc, page, 2));
  });

  it('keeps words editable after a soft mask is cleared inside the same graphics scope', async () => {
    await withPage(clearedMaskWordsPdf(), async (doc, page) => {
      const result = await editablePdfPage(doc, page, pdfjs.OPS);
      expect(result.elements).toMatchObject([
        { kind: 'image' },
        { kind: 'text', text: PDF_EDITABLE_WORDS },
        { kind: 'text', text: 'More placeholders' },
      ]);
    });
  });

  it('keeps a clipping path added during a soft mask after the mask is cleared', async () => {
    await withPage(clearedMaskWordsPdf(true), async (doc, page) => {
      const result = await editablePdfPage(doc, page, pdfjs.OPS);
      expect(result.elements).toMatchObject([
        { kind: 'image' },
        { kind: 'image' },
        { kind: 'text', text: 'More placeholders' },
      ]);
      expect(result.elements[1]?.frame.width).toBeLessThanOrEqual(18);
    });
  });

  it('keeps a non-isolated PDF group as one picture, separate from outside paint, matching the full page', async () => {
    await withPage(nonIsolatedGroupPdf(), async (doc, page) => {
      const list = await page.getOperatorList({ annotationMode: 0 });
      const groups = list.fnArray.flatMap((fn, index) =>
        fn === pdfjs.OPS.beginGroup ? [list.argsArray[index] as unknown] : [],
      );
      // Prove this exercises PDF.js's non-isolated fast path, rather than an ordinary form or isolated group.
      expect(groups).toMatchObject([[{ isolated: false, knockout: false }]]);
      // Two drawings inside the group become one picture; the outside drawing stays independently movable.
      // This also compares every assembled pixel against a direct PDF.js page render (tolerance 2 per channel).
      await expectFullPaint(doc, page, 2);
    });
  });

  it('keeps all paint in a rotated transparency group followed by an empty path', async () => {
    await withPage(rotatedGroupedEffectPdf(), (doc, page) => expectFullPaint(doc, page, 1));
  });

  it('keeps the whole-page composite when a blend resource is unused', async () => {
    await withPage(unusedBlendModePdf(), (doc, page) => expectFullPaint(doc, page, 1));
  });

  it('offers both places of a row painted by one order, or keeps both as they are printed', async () => {
    await withPage(rowInOneOrderPdf('Placeholder hall'), async (doc, page) => {
      const { elements } = await editablePdfPage(doc, page, pdfjs.OPS);
      expect(elements).toMatchObject([{ text: '9:00 am' }, { text: 'Placeholder hall' }]);
      expect(new Set(elements.map((element) => element.id)).size).toBe(2);
    });
    await withPage(rowInOneOrderPdf('Pl?ce'), async (doc, page) => {
      const { elements } = await editablePdfPage(doc, page, pdfjs.OPS);
      expect(elements).toMatchObject([{ kind: 'image', name: WORDS_AS_PRINTED }]);
      expect(elements[0]?.frame.width).toBeGreaterThan(90);
    });
  });

  it('has hundreds of small drawings as one picture between two lines, and the lines to change', async () => {
    await withPage(manyShapesPdf(600), async (doc, page) => {
      const { elements } = await editablePdfPage(doc, page, pdfjs.OPS);
      expect(elements).toMatchObject([{ kind: 'image' }, { text: 'Placeholder' }, { kind: 'image' }]);
    });
    // A colour laid over the first ones is under the last ones.
    const cover = 'q 40 0 0 40 0 0 cm BI /IM true /W 1 /H 1 /BPC 1 ID \0 EI Q';
    await withPage(manyShapesPdf(600, cover), async (doc, page) => {
      const { elements } = await editablePdfPage(doc, page, pdfjs.OPS);
      expect(elements).toHaveLength(3);
    });
  });

  it('has letters made bold by their own outline as bold ones, and others with an outline as printed', async () => {
    await withPage(thickenedWordsPdf('0 0 0'), async (doc, page) => {
      const { elements } = await editablePdfPage(doc, page, pdfjs.OPS);
      expect(elements).toMatchObject([{ text: 'Placeholder', style: { fontWeight: 700 } }]);
    });
    await withPage(thickenedWordsPdf('1 0 0'), async (doc, page) => {
      const { elements } = await editablePdfPage(doc, page, pdfjs.OPS);
      expect(elements).toMatchObject([{ kind: 'image', name: WORDS_AS_PRINTED }]);
    });
  });

  it('leaves a page of more than 500 lines as its picture', async () => {
    await withPage(tableInRowOrdersPdf(80), async (doc, page) => {
      await expect(editablePdfPage(doc, page, pdfjs.OPS)).rejects.toThrow('too many separately painted');
    });
  });

  it('reads thousands of text glyphs as their lines, without dependency recording', async () => {
    await withPage(longTextEffectPdf(1100), async (doc, page) => {
      const render = vi.spyOn(page, 'render');
      try {
        const { elements } = await editablePdfPage(doc, page, pdfjs.OPS);
        // One line; it runs over the page's edge, so it stays as it is printed.
        expect(elements.map((element) => element.kind)).toEqual(['image']);
        expect(render).toHaveBeenCalledTimes(2);
        expect(render.mock.calls[0]?.[0].recordOperations).not.toBe(true);
      } finally {
        render.mockRestore();
      }
    });
  });

  it('stops an active render at a chunk checkpoint and leaves the page reusable', async () => {
    await withPage(effectDeckPdf([smallPaint(40)]), async (doc, page) => {
      const total = (await page.getOperatorList({ annotationMode: 0 })).fnArray.length;
      const realRender = page.render.bind(page);
      let rendered = 0;
      const render = vi.spyOn(page, 'render').mockImplementation((options) =>
        realRender({
          ...options,
          operationsFilter(index, list) {
            rendered = index + 1;
            return options.operationsFilter?.(index, list) ?? true;
          },
        }),
      );
      // PDF.js's 15 ms slices must split even on a fast machine.
      let time = Date.now();
      const clock = vi.spyOn(Date, 'now').mockImplementation(() => (time += 20));
      const stopped = new Error('Stop the generated page.');
      try {
        await expect(
          editablePdfPage(doc, page, pdfjs.OPS, {
            checkpoint: () =>
              rendered > 0 && rendered < total ? Promise.reject(stopped) : Promise.resolve(),
          }),
        ).rejects.toBe(stopped);
        expect(rendered).toBeGreaterThan(0);
        expect(rendered).toBeLessThan(total);
        expect(render).toHaveBeenCalledTimes(1);
      } finally {
        clock.mockRestore();
        render.mockRestore();
      }
      expect((await editablePdfPage(doc, page, pdfjs.OPS)).assets).toHaveLength(40);
    });
  });

  it('settles with the checkpoint error if PDF.js cancellation throws before settling', async () => {
    await withPage(clippedWordsPdf(), async (doc, page) => {
      const stopped = new Error('Stop the generated page.');
      const pending = Symbol('render did not stop');
      let finish: (() => void) | undefined;
      let afterCancel: (() => void) | undefined;
      const missedStop = new Promise<typeof pending>((resolve) => {
        afterCancel = () => {
          setImmediate(() => resolve(pending));
        };
      });
      const realRender = page.render.bind(page);
      const render = vi.spyOn(page, 'render').mockImplementation((options) => {
        const task = realRender(options);
        void task.promise.catch(() => undefined);
        const promise = new Promise<void>((resolve) => {
          finish = resolve;
        });
        Object.defineProperty(task, 'promise', { value: promise });
        const cancel = task.cancel.bind(task);
        vi.spyOn(task, 'cancel').mockImplementation(() => {
          cancel(); // Release the real task while simulating the unresolved outward promise.
          afterCancel?.();
          throw new Error('PDF.js could not unwind the generated render.');
        });
        return task;
      });
      const preparation = editablePdfPage(doc, page, pdfjs.OPS, {
        checkpoint: () => (render.mock.calls.length ? Promise.reject(stopped) : Promise.resolve()),
      });
      try {
        await expect(Promise.race([preparation, missedStop])).rejects.toBe(stopped);
      } finally {
        finish?.();
        await preparation.catch(() => undefined);
        render.mockRestore();
      }
    });
  });
});

describe('long and complex generated PDFs', () => {
  it('keeps forty small effects editable on a generated 1920 by 1080 page', async () => {
    await withPage(effectDeckPdf([smallPaint(40)]), async (doc, page) => {
      const render = vi.spyOn(page, 'render');
      const result = await editablePdfPage(doc, page, pdfjs.OPS);
      // One reference and one replay for the disjoint rectangles.
      expect(render).toHaveBeenCalledTimes(2);
      render.mockRestore();
      expect(result).toMatchObject({ width: 1920, height: 1080 });
      const images = result.elements.filter((element) => element.kind === 'image');
      expect(images).toHaveLength(40);
      expect(result.assets).toHaveLength(40);
      expect(result.elements).toContainEqual(
        expect.objectContaining({ kind: 'text', text: PDF_EDITABLE_WORDS }),
      );
      for (const [index, { frame }] of images.entries()) {
        const x = 26 + (index % 10) * 176;
        const y = 1080 - 50 - Math.floor(index / 10) * 180 - 18;
        expect(Math.abs(frame.x - x)).toBeLessThanOrEqual(1);
        expect(Math.abs(frame.y - y)).toBeLessThanOrEqual(1);
        expect(frame.width).toBeGreaterThanOrEqual(24);
        expect(frame.height).toBeGreaterThanOrEqual(18);
        expect(frame.width).toBeLessThanOrEqual(26);
        expect(frame.height).toBeLessThanOrEqual(20);
      }
      const last = result.assets.at(-1);
      if (!last) throw new Error('The generated clipped paint is missing.');
      expect(await centerPixel(last.png)).toEqual([255, 0, 0, 255]);
    });
  });

  it('measures preparation of a generated 100-page clipped document', async () => {
    const count = 100;
    const source = clippedDeckPdf(count);
    const from = performance.now();
    const measured = await withPdf(source, async (doc) => {
      expect(doc.numPages).toBe(count);
      let bytes = 0;
      let assets = 0;
      let slowest = 0;
      for (let number = 1; number <= count; number++) {
        const start = performance.now();
        const page = await doc.getPage(number);
        try {
          const result = await editablePdfPage(doc, page, pdfjs.OPS);
          expect(result.elements.some((element) => element.kind === 'text')).toBe(true);
          assets += result.assets.length;
          bytes += result.assets.reduce((sum, asset) => sum + asset.png.byteLength, 0);
        } finally {
          page.cleanup();
        }
        slowest = Math.max(slowest, performance.now() - start);
      }
      return { bytes, assets, slowest };
    });
    process.stdout.write(
      '[Editable PDF timing] ' +
        JSON.stringify({
          platform: process.platform,
          arch: process.arch,
          pages: count,
          widthPt: 480,
          heightPt: 270,
          inputBytes: source.length,
          assets: measured.assets,
          assetBytes: measured.bytes,
          elapsedMs: Math.round(performance.now() - from),
          slowestPageMs: Math.round(measured.slowest),
        }) +
        '\n',
    );
    expect(measured.assets).toBe(count * 4);
  });

  it('keeps the saved middle picture when that page exceeds its paint budget', async () => {
    const world = originalWorld();
    const fullPaint = Array.from(
      { length: 40 },
      () => 'q 0 0 1920 1080 re W n 0 0 1 rg 0 0 1920 1080 re f Q',
    );
    const source = effectDeckPdf([smallPaint(3), fullPaint, smallPaint(3)]);
    try {
      writeFileSync(world.source, source);
      const { id } = await world.importPdf({
        drawPdf: async (file, outDir) => {
          const drawn = await world.drawPdf(file, outDir);
          const page = drawn.pages[0];
          if (!page) throw new Error('Missing generated preview.');
          return { ...drawn, total: 3, pages: [0, 1, 2].map((index) => ({ ...page, index })) };
        },
      });
      const repo = new PresentationRepo(world.db);
      const rows = repo.content(id);
      if (!rows) throw new Error('Missing generated presentation.');
      const before = editDocOf(rows, 'Placeholder clipped deck').doc;
      const saved = before.groups.flatMap((group) => group.slides);
      expect(saved).toHaveLength(3);
      expect(saved[1]?.elements.map((element) => element.kind)).toEqual(['image']);

      // Feed the editor the real core’s per-page results as its private PDF worker does.
      const sourceReader: SourceReader = (request) =>
        withPdf(readFileSync(request.file), async (doc) => {
          const pages: PreparedSourcePage[] = [];
          const failed: number[] = [];
          for (const sourceIndex of request.sourcePages) {
            const page = await doc.getPage(sourceIndex + 1);
            try {
              const result = await editablePdfPage(doc, page, pdfjs.OPS);
              const assets = result.assets.map((asset) => {
                const file = join(request.outDir, String(sourceIndex) + '-' + asset.id + '.png');
                writeFileSync(file, asset.png);
                return { token: asset.id, file, kind: 'image' as const };
              });
              pages.push({ ...result, sourceIndex, assets, background: '#ffffff', issues: [] });
            } catch {
              failed.push(sourceIndex);
            } finally {
              page.cleanup();
            }
          }
          return { ok: true, pages, total: doc.numPages, failed };
        });
      const reader = new ImportedSlides(world.db, world.mediaDir, {
        sourceReader,
        sourceWrite: sourceWrite(world.db),
      });
      const prepared = await reader.prepare(rows, before, 'placeholder-budget', {
        signal: new AbortController().signal,
        allowed: () => true,
      });
      const after = prepared.doc.groups.flatMap((group) => group.slides);
      for (const index of [0, 2]) {
        const words = after[index]?.elements.find((element) => element.kind === 'text');
        expect(words?.text).toBe(PDF_EDITABLE_WORDS);
      }
      expect(after[1]?.elements).toEqual(saved[1]?.elements);
      expect(after[1]?.background).toBe(saved[1]?.background);
      expect(prepared.issues).toContain(
        'Some pages could not be opened for editing. They stay pictures, and show as before.',
      );
      expect(repo.content(id)).toEqual(rows);
      expect(readFileSync(world.source)).toEqual(source);
    } finally {
      world.clean();
    }
  });

  it.each([false, true])(
    'keeps form text and describes a transparency group (grouped %s)',
    async (grouped) => {
      await withPage(formWordsPdf(grouped), async (doc, page) => {
        const result = await editablePdfPage(doc, page, pdfjs.OPS);
        const words = result.elements.flatMap((element) => (element.kind === 'text' ? [element.text] : []));
        expect(words).toContain(PDF_EDITABLE_WORDS);
        if (grouped) {
          expect(words).not.toContain(PDF_GROUP_WORDS);
          expect(result.assets).toHaveLength(1);
          expect(result.elements).toContainEqual(
            expect.objectContaining({ kind: 'image', name: WORDS_AS_PRINTED }),
          );
        } else {
          expect(words).toContain(PDF_GROUP_WORDS);
          expect(result.elements.filter((element) => element.name)).toEqual([]);
        }
      });
    },
  );

  it.each([
    ['Noto Sans', '/BaseFont /Helvetica >>', 907.2],
    ['Noto Serif', '/BaseFont/Times-Roman>>', 912.2],
  ] as const)(
    'keeps a title in the middle of its page, in letters with feet where the PDF has them: %s',
    async (family, named, x) => {
      const pdf = effectDeckPdf([
        [
          `BT /F1 20 Tf ${x} 100 Td (Placeholder) Tj ET`,
          'BT /F1 10 Tf 20 60 Td (First line) Tj ET',
          'BT /F1 10 Tf 20 40 Td (Next line that is long) Tj ET',
        ],
      ]);
      const bytes = Buffer.from(pdf.toString('latin1').replace('/BaseFont /Helvetica >>', named), 'latin1');
      await withPage(bytes, async (doc, page) => {
        const { elements } = await editablePdfPage(doc, page, pdfjs.OPS);
        const styles = elements.flatMap((element) => (element.kind === 'text' ? [element.style] : []));
        expect(styles.map(({ fontFamily }) => fontFamily)).toEqual([family, family, family, family]);
        expect(styles.map(({ align }) => align)).toEqual(['center', 'left', 'left', 'left']);
      });
    },
  );
});
