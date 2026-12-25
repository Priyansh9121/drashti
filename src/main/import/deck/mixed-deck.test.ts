import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { SlideElement } from '../../../shared/slides/model';
import type { PicturesResult } from '../../../shared/slides/pictures';
import { MEDIA_REF, type ParsedPresentation } from '../work/model';
import { type PptxDeck, readPptxDeck } from '../pictures/pictures';
import { writeMixedDeck } from '../testing/mixed-deck-fixture';
import { runDeck } from './deck-flow';
import { mixedPresentation, slideRoutes } from './mixed-deck';
import { type NativePptx, prepareNativePptx } from './powerpoint/native-deck-import';

/*
 * alpha.28 (#9): a .pptx no app makes the movie of comes in slide by slide. Each slide own reading draws whole is its
 * own drawing with its motion; a slide whose only gap is a picture own reading could not copy keeps its own drawing and
 * motion, that picture cut from the slide's picture; only a slide own reading has no page for comes in as its picture.
 */

let root = '';
let deckFile = '';
let read: PptxDeck;
let input: NativePptx;
const FILE = 'Placeholder mixed.pptx';
const SOURCE = '/placeholder/Placeholder mixed.pptx';

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'drashti-placeholder-mixed-'));
  const file = join(root, FILE);
  deckFile = file;
  await writeMixedDeck(file, root);
  read = await readPptxDeck(file);
  const prepared = await prepareNativePptx(read, file, root);
  if (!prepared) throw new Error('Own reading read nothing of the generated deck.');
  input = prepared;
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const slidesOf = (parsed: ParsedPresentation | undefined) =>
  parsed?.groups.flatMap((group) => group.slides) ?? [];
const mediaOf = (parsed: ParsedPresentation | undefined, element: SlideElement | undefined) =>
  element?.kind === 'image' ? parsed?.media[Number(element.mediaId.slice(MEDIA_REF.length))] : undefined;

describe('a .pptx no app makes the movie of, slide by slide', () => {
  it('routes each shown slide: own drawing, own drawing with its picture’s parts, or its picture', () => {
    expect([...slideRoutes(input)]).toEqual([
      [0, 'own'],
      [1, 'own-with-picture'],
      [3, 'picture'],
    ]);
  });

  it('draws the slides it can with their motion, and only the slide it cannot as its picture', () => {
    const pictures = new Map([
      [1, join(root, 'Slide 2.png')],
      [3, join(root, 'Slide 3.png')],
    ]);
    const mixed = mixedPresentation(FILE, SOURCE, read, input, slideRoutes(input), pictures);
    expect(mixed).toMatchObject({ indices: [0, 1, 3], pictured: [4], left: [] });
    const [own, withPicture, picture] = slidesOf(mixed?.parsed);
    // Slide 1: its own drawing, its box fading in on the click.
    expect(own?.deck?.motion?.effects).toHaveLength(1);
    expect(own?.notes).toBe('Placeholder own notes');
    // Slide 2: its own drawing and motion; the picture own reading could not copy, cut from the slide's picture.
    expect(withPicture?.deck?.motion?.effects).toHaveLength(1);
    const region = withPicture?.elements.find((el) => el.kind === 'image' && el.crop);
    expect(region).toBeDefined();
    expect(mediaOf(mixed?.parsed, region)).toEqual({
      originalPath: join(root, 'Slide 2.png'),
      kind: 'image',
      sourcePath: `${SOURCE}#slide=2&picture`,
    });
    // Slide 4 (the third shown): its picture, still, filling the slide.
    expect(picture?.deck).toBeUndefined();
    expect(picture?.notes).toBe('Placeholder fill notes');
    expect(picture?.elements).toEqual([
      {
        id: 'picture',
        kind: 'image',
        frame: { x: 0, y: 0, width: mixed?.parsed.width, height: mixed?.parsed.height },
        mediaId: expect.any(String) as string,
        fit: 'fit',
      },
    ]);
    expect(mediaOf(mixed?.parsed, picture?.elements[0])).toEqual({
      originalPath: join(root, 'Slide 3.png'),
      kind: 'image',
      sourcePath: `${SOURCE}#slide=4&picture`,
    });
  });

  it('with no pictures, brings in the slides it draws whole and names the ones left out', () => {
    const mixed = mixedPresentation(FILE, SOURCE, read, input, slideRoutes(input), new Map());
    expect(mixed).toMatchObject({ indices: [0], pictured: [], left: [2, 4] });
    expect(slidesOf(mixed?.parsed)).toHaveLength(1);
    expect(mixed?.parsed.media).toEqual([]);
  });

  // a28-import-win (11 Dec): the pictures are asked for by the slides needed, so Windows' PowerPoint draws only those.
  it('asks for the pictures of only the slides own reading cannot draw whole, by their places in the deck', async () => {
    const slidePictures = vi.fn((_need: readonly number[]): Promise<PicturesResult> =>
      Promise.resolve({ ok: false, message: 'Placeholder: nothing drawn here' }),
    );
    const flow = await runDeck(
      { source: 'pptx', file: deckFile, fileName: FILE, sourcePath: SOURCE, read, work: root, bakers: [] },
      {
        ffmpeg: '',
        onAir: () => Promise.resolve(false),
        noPictureConverter: () => Promise.resolve(true),
        slidePictures,
      },
    );
    expect(slidePictures.mock.calls).toEqual([[[1, 3]]]);
    expect(flow).toMatchObject({ kind: 'baked', sourceIndices: [0] });
  });
});
