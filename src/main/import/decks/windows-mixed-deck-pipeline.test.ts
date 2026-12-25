import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PicturesResult } from '../../../shared/slides/pictures';
import { openDatabase } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import { PresentationRepo } from '../../db/library/presentations';
import type * as Converters from './deck-converters';
import type * as Bake from '../deck/keynote/bake';
import { copyZipReplacing } from '../deck/powerpoint/zip-copy';
import { MediaStore } from '../media/media-store';
import { runImport } from '../work/pipeline';
import { writeMixedDeck } from '../testing/mixed-deck-fixture';
import { readZipEntries } from '../files/zip';

/*
 * alpha.28 (#6, the owner: "any time ppt or pdf opens, no other apps should open"): on Windows a .pptx comes in slide
 * by slide as on a Mac, Drashti's own drawing with its motion wherever own reading can draw, and PowerPoint (with no
 * window: windows-stills.test.ts) asked once, for the slides own reading cannot draw alone. Every runner plays Windows
 * here. Decks With Their Animations off (Windows' default) uses the slide pictures; on still asks for the movie.
 */

// The wiring's expected seam, typed on the red tree before that export exists.
type PerSlideConverters = typeof Converters & {
  powerPointPerSlide: typeof Converters.ownReadingOnly;
};

const has = vi.hoisted(() => ({ powerpoint: true }));
const convert = vi.hoisted(() => vi.fn<typeof Converters.convertToPdf>());
const bake = vi.hoisted(() => vi.fn<typeof Bake.bakeDeck>());
vi.mock('./deck-converters', async (original) => {
  const actual = await original<PerSlideConverters>();
  return {
    ...actual,
    findConverters: () => Promise.resolve({ keynote: false, powerpoint: has.powerpoint }),
    convertersFor: (
      source: Parameters<typeof Converters.convertersFor>[0],
      _p: NodeJS.Platform,
      found: Converters.Converters,
    ) => actual.convertersFor(source, 'win32', found),
    ownReadingOnly: (source: Parameters<typeof Converters.ownReadingOnly>[0]) =>
      actual.ownReadingOnly(source, 'win32'),
    powerPointPerSlide: (source: Parameters<PerSlideConverters['powerPointPerSlide']>[0]) =>
      actual.powerPointPerSlide(source, 'win32'),
    convertToPdf: convert,
  };
});
vi.mock('../deck/keynote/bake', async (original) => ({ ...(await original<typeof Bake>()), bakeDeck: bake }));

const roots: string[] = [];
afterEach(() => {
  has.powerpoint = true;
  convert.mockReset();
  bake.mockReset();
  drawPdf.mockReset();
  drawPdf.mockImplementation((_pdf, outDir) => drawPictures(POWERPOINT, outDir));
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** A generated 1×1 picture of its own colour, nothing real. */
function picture(red: number): Buffer {
  const chunk = (type: string, bytes: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(bytes.length);
    head.write(type, 4);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), bytes])));
    return Buffer.concat([head, bytes, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.from([0, red, 90, 140]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const POWERPOINT = [picture(40), picture(50)];
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');

/** pdf.js's stand-in: PowerPoint's PDF of the slides asked for alone, one page each. */
function drawPictures(pictures: readonly Buffer[], outDir: string): Promise<PicturesResult> {
  mkdirSync(outDir, { recursive: true });
  const pages = pictures.map((data, index) => {
    const file = join(outDir, `page-${String(index + 1)}.png`);
    writeFileSync(file, data);
    return { index, file, notes: '' };
  });
  return Promise.resolve({ ok: true, width: 1920, height: 1080, pages, total: pages.length, failed: [] });
}
const drawPdf = vi.fn((_pdf: string, outDir: string) => drawPictures(POWERPOINT, outDir));

async function importOnWindows({ animations = false, singleGap = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'drashti-windows-mixed-'));
  roots.push(root);
  const db = openDatabase(join(root, 'drashti.sqlite'));
  try {
    let deck = join(root, 'Placeholder mixed deck.pptx');
    await writeMixedDeck(deck, mkdtempSync(join(root, 'made-')));
    if (singleGap) {
      // Slide 2's unsupported picture is absent in this generated variant: only slide 4 needs PowerPoint.
      const part = 'ppt/slides/slide2.xml';
      const entries = await readZipEntries(deck, (name) => name === part);
      const slide = entries.get(part)?.toString('utf8') ?? '';
      const single = join(root, 'Placeholder single gap deck.pptx');
      await copyZipReplacing(
        deck,
        single,
        new Map([[part, Buffer.from(slide.replace(/<p:pic>.*?<\/p:pic>/gu, ''))]]),
      );
      deck = single;
      drawPdf.mockImplementationOnce((_pdf, outDir) => drawPictures(POWERPOINT.slice(0, 1), outDir));
    }
    // PowerPoint's stand-in: a PDF of the slides asked for (CI has no Office; the real one is checked on the mandir PC).
    convert.mockImplementation((_app, _input, work) => {
      const pdf = join(work, 'Placeholder mixed deck.pdf');
      writeFileSync(pdf, '%PDF-1.4 placeholder');
      return Promise.resolve({ ok: true, pdf, slides: null, shownOnly: false });
    });
    if (animations)
      // Stop at the movie request: the real PowerPoint/FFmpeg backend is outside this routing test.
      bake.mockResolvedValue({
        ok: false,
        why: { kind: 'cancelled' },
        pdf: null,
        deck: null,
        deckFile: null,
        baker: 'powerpoint',
      });
    else bake.mockRejectedValue(new Error('PowerPoint was asked to make a movie'));
    const run = await runImport({
      db,
      media: new MediaStore(db, { dir: join(root, 'Media'), freeBytes: () => 1024 ** 4 }),
      runId: randomUUID(),
      paths: [deck],
      options: {},
      progressEveryMs: 0,
      converters: true,
      baker: animations,
      ffmpeg: join(root, 'placeholder-ffmpeg'),
      drawPdf,
    });
    const item = new ImportRepo(db).report(run.id)?.items[0];
    const doc = new PresentationRepo(db).get(item?.target?.id ?? '');
    const slides = doc?.groups.flatMap((group) => group.slides.map((s) => s.slide)) ?? [];
    const rows = new Map(
      slides
        .flatMap((slide) => slide.elements)
        .flatMap((el) => (el.kind === 'image' ? [el.mediaId] : []))
        .map((id) => [
          id,
          db.prepare('SELECT name, sha256 FROM media WHERE id = ?').get(id) as
            { name: string; sha256: string } | undefined,
        ]),
    );
    return { deck, item, slides, media: (id: string) => rows.get(id) };
  } finally {
    db.close();
  }
}

describe('a .pptx on Windows: own drawing per slide, PowerPoint only for the slides it cannot draw', () => {
  it('asks for only one unsupported slide and keeps the other shown slides as its own drawing', async () => {
    const { item, slides, media } = await importOnWindows({ singleGap: true });
    expect(bake).not.toHaveBeenCalled();
    expect(convert).toHaveBeenCalledTimes(1);
    expect(convert.mock.calls[0]?.[0]).toBe('powerpoint');
    expect(convert.mock.calls[0]?.[3]).toMatchObject({ only: [3], slideCount: 4 });
    expect(drawPdf).toHaveBeenCalledTimes(1);
    expect(item).toMatchObject({ outcome: 'imported', counts: { slides: 3 } });
    for (const own of slides.slice(0, 2)) expect(own.deck?.motion?.effects).toHaveLength(1);
    const still = slides[2];
    expect(still?.deck?.motion).toBeUndefined();
    expect(still?.elements).toHaveLength(1);
    const whole = still?.elements[0];
    expect(whole?.kind === 'image' ? media(whole.mediaId) : undefined).toEqual({
      name: 'Slide 3.png',
      sha256: sha(POWERPOINT[0] ?? Buffer.alloc(0)),
    });
  });

  it('asks PowerPoint for the moving deck’s movie when Decks With Their Animations is on', async () => {
    await importOnWindows({ animations: true });
    expect(bake).toHaveBeenCalledTimes(1);
    expect(bake.mock.calls[0]?.[0]).toBe('powerpoint');
    expect(bake.mock.calls[0]?.[1]).toMatchObject({ source: 'pptx' });
    expect(bake.mock.calls[0]?.[1].read?.slides).toHaveLength(4);
    expect(convert).not.toHaveBeenCalled();
    expect(drawPdf).not.toHaveBeenCalled();
  });

  it('asks PowerPoint once, for those slides alone, and keeps every other slide’s own motion', async () => {
    drawPdf.mockClear();
    const { item, slides, media } = await importOnWindows();
    expect(bake).not.toHaveBeenCalled();
    // Once, for slides 2 and 4 (the deck's own places 1 and 3): hidden slide 3 and drawn slide 1 never asked for.
    expect(convert).toHaveBeenCalledTimes(1);
    expect(convert.mock.calls[0]?.[0]).toBe('powerpoint');
    expect(convert.mock.calls[0]?.[3]).toMatchObject({ only: [1, 3], slideCount: 4 });
    expect(drawPdf).toHaveBeenCalledTimes(1);
    expect(item).toMatchObject({ outcome: 'imported', counts: { slides: 3 } });
    const [own, withPicture, still] = slides;
    expect(own?.deck?.motion?.effects).toHaveLength(1);
    // Slide 2: drawn by Drashti with its motion; the picture it could not copy cut from PowerPoint's picture of it.
    expect(withPicture?.deck?.motion?.effects).toHaveLength(1);
    const region = withPicture?.elements.find((el) => el.kind === 'image' && el.crop);
    expect(region?.kind === 'image' ? media(region.mediaId) : undefined).toEqual({
      name: 'Slide 2.png',
      sha256: sha(POWERPOINT[0] ?? Buffer.alloc(0)),
    });
    // Slide 4: PowerPoint's second picture, still.
    expect(still?.deck?.motion).toBeUndefined();
    expect(still?.elements).toHaveLength(1);
    const whole = still?.elements[0];
    expect(whole?.kind === 'image' ? media(whole.mediaId) : undefined).toEqual({
      name: 'Slide 3.png',
      sha256: sha(POWERPOINT[1] ?? Buffer.alloc(0)),
    });
    const gap = item?.issues.find((issue) => issue.code === 'deck-own-reading-gap');
    expect(gap?.message).toBe(
      'Drashti’s own reading could not draw slide 4 of this deck, so it came in as its picture, without its animations. Check that picture looks right.',
    );
  });

  // The lead (10 Dec ~21:30): what own reading can draw comes in, the rest named, when nothing here draws the others.
  it('brings in the slides own reading draws whole where PowerPoint is not installed, naming those left out', async () => {
    has.powerpoint = false;
    drawPdf.mockClear();
    const { item, slides } = await importOnWindows();
    expect(bake).not.toHaveBeenCalled();
    expect(convert).not.toHaveBeenCalled();
    expect(drawPdf).not.toHaveBeenCalled();
    expect(item).toMatchObject({ outcome: 'imported', counts: { slides: 1 } });
    expect(slides[0]?.deck?.motion?.effects).toHaveLength(1);
    const left = item?.issues.find((issue) => issue.code === 'deck-slides-left-out');
    expect(left?.message).toBe(
      'Drashti could not draw slides 2 and 4 of this deck, so they were left out. To bring them in, save the deck as PDF in PowerPoint or Keynote and import the PDF.',
    );
  });
});
