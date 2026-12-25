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
import { MediaStore } from '../media/media-store';
import { runImport } from '../work/pipeline';
import { writeMixedDeck } from '../testing/mixed-deck-fixture';

/*
 * alpha.28 (#9): on a Mac a .pptx comes in slide by slide: Drashti's own drawing with its motion wherever own reading
 * can draw, and Quick Look's picture only for a slide it cannot (and for the pictures it could not copy), never the
 * whole deck as pictures for one slide, and never PowerPoint or Keynote. Every runner plays a Mac here.
 */

const convert = vi.hoisted(() => vi.fn<typeof Converters.convertToPdf>());
const bake = vi.hoisted(() => vi.fn<typeof Bake.bakeDeck>());
vi.mock('./deck-converters', async (original) => {
  const actual = await original<typeof Converters>();
  return {
    ...actual,
    findConverters: () => Promise.resolve({ keynote: true, powerpoint: true }),
    convertersFor: (
      source: Parameters<typeof Converters.convertersFor>[0],
      _p: NodeJS.Platform,
      has: Converters.Converters,
    ) => actual.convertersFor(source, 'darwin', has),
    ownReadingOnly: (source: Parameters<typeof Converters.ownReadingOnly>[0]) =>
      actual.ownReadingOnly(source, 'darwin'),
    convertToPdf: convert,
  };
});
vi.mock('../deck/keynote/bake', async (original) => ({ ...(await original<typeof Bake>()), bakeDeck: bake }));

const roots: string[] = [];
afterEach(() => {
  convert.mockReset();
  bake.mockReset();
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
const QUICK_LOOK = [picture(10), picture(20), picture(30)];
const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');

/** Quick Look's stand-in: the shown slides' pictures, as Quick Look leaves hidden slides out (checked 11 Dec 2026). */
const quickLook = vi.fn((_file: string, outDir: string): Promise<PicturesResult> => {
  mkdirSync(outDir, { recursive: true });
  const pages = QUICK_LOOK.map((data, index) => {
    const file = join(outDir, `slide-${String(index + 1)}.png`);
    writeFileSync(file, data);
    return { index, file, notes: '' };
  });
  return Promise.resolve({ ok: true, width: 1920, height: 1080, pages, total: pages.length, failed: [] });
});
const noQuickLook = vi.fn((): Promise<PicturesResult> =>
  Promise.resolve({ ok: false, message: 'Placeholder: macOS drew nothing.' }),
);

async function importMixedDeck(look: typeof quickLook | typeof noQuickLook) {
  const root = mkdtempSync(join(tmpdir(), 'drashti-mixed-import-'));
  roots.push(root);
  const db = openDatabase(join(root, 'drashti.sqlite'));
  try {
    const deck = join(root, 'Placeholder mixed deck.pptx');
    await writeMixedDeck(deck, mkdtempSync(join(root, 'made-')));
    convert.mockRejectedValue(new Error('PowerPoint or Keynote was asked to save a PDF'));
    bake.mockRejectedValue(new Error('PowerPoint or Keynote was asked to make a movie'));
    const run = await runImport({
      db,
      media: new MediaStore(db, { dir: join(root, 'Media'), freeBytes: () => 1024 ** 4 }),
      runId: randomUUID(),
      paths: [deck],
      options: {},
      progressEveryMs: 0,
      converters: true,
      baker: true,
      ffmpeg: join(root, 'placeholder-ffmpeg'),
      drawPdf: () => Promise.resolve({ ok: false, message: 'Placeholder: no PDF drawn here' }),
      quickLookPictures: look,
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
    return { item, slides, media: (id: string) => rows.get(id) };
  } finally {
    db.close();
  }
}

describe('a .pptx on a Mac: own drawing per slide, Quick Look only where it cannot draw', () => {
  it('keeps each slide’s own motion, Quick Look’s picture only for the slide own reading cannot draw', async () => {
    quickLook.mockClear();
    const { item, slides, media } = await importMixedDeck(quickLook);
    expect(bake).not.toHaveBeenCalled();
    expect(convert).not.toHaveBeenCalled();
    expect(quickLook).toHaveBeenCalledTimes(1);
    expect(item).toMatchObject({ outcome: 'imported', counts: { slides: 3 } });
    const [own, withPicture, still] = slides;
    // Slide 1: drawn by Drashti, its box fading in on the click.
    expect(own?.deck?.motion?.effects).toHaveLength(1);
    // Slide 2: drawn by Drashti with its motion; the picture it could not copy is cut from Quick Look's slide 2.
    expect(withPicture?.deck?.motion?.effects).toHaveLength(1);
    const region = withPicture?.elements.find((el) => el.kind === 'image' && el.crop);
    expect(region?.kind === 'image' ? media(region.mediaId) : undefined).toEqual({
      name: 'Slide 2.png',
      sha256: sha(QUICK_LOOK[1] ?? Buffer.alloc(0)),
    });
    // Slide 4 (hidden slide 3 left out, as Quick Look leaves it out): Quick Look's third picture, still.
    expect(still?.deck?.motion).toBeUndefined();
    expect(still?.elements).toHaveLength(1);
    const whole = still?.elements[0];
    expect(whole?.kind === 'image' ? media(whole.mediaId) : undefined).toEqual({
      name: 'Slide 3.png',
      sha256: sha(QUICK_LOOK[2] ?? Buffer.alloc(0)),
    });
    // The report names the slide that came in as its picture, by its number in the deck.
    const gap = item?.issues.find((issue) => issue.code === 'deck-own-reading-gap');
    expect(gap?.message).toBe(
      'Drashti’s own reading could not draw slide 4 of this deck, so it came in as its picture, without its animations. Check that picture looks right.',
    );
  });

  // The lead (10 Dec ~21:30): if Quick Look cannot draw a file, what own reading can draw comes in, the rest named.
  it('brings in the slides own reading draws whole when Quick Look draws nothing, naming those left out', async () => {
    noQuickLook.mockClear();
    const { item, slides } = await importMixedDeck(noQuickLook);
    expect(bake).not.toHaveBeenCalled();
    expect(convert).not.toHaveBeenCalled();
    // Asked once: never a second time for the whole deck.
    expect(noQuickLook).toHaveBeenCalledTimes(1);
    expect(item).toMatchObject({ outcome: 'imported', counts: { slides: 1 } });
    expect(slides[0]?.deck?.motion?.effects).toHaveLength(1);
    const left = item?.issues.find((issue) => issue.code === 'deck-slides-left-out');
    expect(left?.message).toBe(
      'Drashti could not draw slides 2 and 4 of this deck, so they were left out. To bring them in, save the deck as PDF in PowerPoint or Keynote and import the PDF.',
    );
  });
});
