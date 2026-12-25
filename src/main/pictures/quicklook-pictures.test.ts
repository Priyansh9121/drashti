import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PicturesResult } from '../../shared/slides/pictures';
import type { QuickLookPreview } from '../import/deck/keynote/quicklook';
import { quickLookPictures } from './quicklook-pictures';

/*
 * alpha.28 (the owner, 10 Dec 2026: "any time ppt or pdf opens, no other apps should open"): a deck's slides as
 * pictures on a Mac by Quick Look, with no app opened. A .key's preview is one PDF per slide, in the page's order (the
 * 4-slide fixture of 10 Dec: 1, 4, 3, 5); a .ppt's is a page of slides, its vector pictures (PDFs) drawn first.
 */

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
const folder = () => {
  const root = mkdtempSync(join(tmpdir(), 'drashti-quicklook-pictures-'));
  roots.push(root);
  return root;
};

/** A stand-in for pdf.js's drawing: one picture of the PDF's first page, named after it. */
function drawing() {
  return vi.fn((pdf: string, outDir: string): Promise<PicturesResult> => {
    mkdirSync(outDir, { recursive: true });
    const file = join(outDir, 'page-1.png');
    writeFileSync(file, `picture of ${pdf}`);
    return Promise.resolve({
      ok: true,
      width: 1920,
      height: 1080,
      pages: [{ index: 0, file, notes: '' }],
      total: 1,
      failed: [],
    });
  });
}

describe('a deck’s slides as pictures by Quick Look', () => {
  it('draws a .key’s slides PDF by PDF, in the page’s order', async () => {
    const out = folder();
    const preview: QuickLookPreview = {
      ok: true,
      folder: join(out, 'ql', 'd.key.qlpreview'),
      page: join(out, 'ql', 'd.key.qlpreview', 'Preview.html'),
      slides: 0,
      vectors: ['Attachment1.pdf', 'Attachment4.pdf', 'Attachment3.pdf', 'Attachment5.pdf'],
    };
    const drawPdf = drawing();
    const drawSlides = vi.fn();
    const result = await quickLookPictures('/p/d.key', out, {
      preview: () => Promise.resolve(preview),
      drawPdf,
      drawSlides,
      canvas: { width: 1920, height: 1080 },
    });
    expect(drawPdf.mock.calls.map(([pdf]) => pdf)).toEqual(
      preview.vectors.map((v) => join(preview.folder, v)),
    );
    expect(drawSlides).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: true, width: 1920, height: 1080, total: 4, failed: [] });
    if (result.ok) {
      expect(result.pages.map((p) => p.index)).toEqual([0, 1, 2, 3]);
      expect(readFileSync(result.pages[1]?.file ?? '', 'utf8')).toBe(
        `picture of ${join(preview.folder, 'Attachment4.pdf')}`,
      );
    }
  });

  it('draws a .ppt’s page slide by slide, its vector pictures drawn first and named on the page', async () => {
    const out = folder();
    const qlFolder = join(out, 'ql', 'd.ppt.qlpreview');
    mkdirSync(qlFolder, { recursive: true });
    const html =
      '<html><head><style>div.slide { width: 960; height: 540;}</style></head><body><div class="slide"><img src="Attachment2.pdf"></div><div class="slide"><img src="Attachment1.png"></div></body></html>';
    writeFileSync(join(qlFolder, 'Preview.html'), html);
    const preview: QuickLookPreview = {
      ok: true,
      folder: qlFolder,
      page: join(qlFolder, 'Preview.html'),
      slides: 2,
      vectors: ['Attachment2.pdf'],
    };
    const drawPdf = drawing();
    const drawSlides = vi.fn(
      (_page: string, _folder: string, slides: number, _canvas: unknown, _zoom: number, outDir: string) => {
        const files = Array.from({ length: slides }, (_, i) => join(outDir, `slide-${String(i + 1)}.png`));
        for (const file of files) writeFileSync(file, 'slide');
        return Promise.resolve({ ok: true as const, files });
      },
    );
    const result = await quickLookPictures('/p/d.ppt', out, {
      preview: () => Promise.resolve(preview),
      drawPdf,
      drawSlides,
      canvas: { width: 1920, height: 1080 },
    });
    expect(drawPdf).toHaveBeenCalledTimes(1);
    expect(readFileSync(join(qlFolder, 'Attachment2.pdf.png'), 'utf8')).toBe(
      `picture of ${join(qlFolder, 'Attachment2.pdf')}`,
    );
    const page = readFileSync(join(qlFolder, 'Drashti.html'), 'utf8');
    expect(page).toContain('Content-Security-Policy');
    expect(page).toContain('src="Attachment2.pdf.png"');
    expect(drawSlides).toHaveBeenCalledWith(
      join(qlFolder, 'Drashti.html'),
      qlFolder,
      2,
      { width: 1920, height: 1080 },
      2,
      expect.any(String),
      expect.any(Object),
    );
    expect(result).toMatchObject({ ok: true, width: 1920, height: 1080, total: 2 });
  });

  it('says plainly when macOS gives no preview', async () => {
    const result = await quickLookPictures('/p/d.ppt', folder(), {
      preview: () => Promise.resolve({ ok: false, why: 'nothing', detail: 'qlmanage wrote 0 previews' }),
      drawPdf: drawing(),
      drawSlides: vi.fn(),
      canvas: { width: 1920, height: 1080 },
    });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.message).toMatch(/^macOS could not draw this file’s slides/u);
  });
});
