import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PicturesResult } from '../../../shared/slides/pictures';
import { autoAdvanceSchema } from '../../../shared/slides/model-schema';
import { openDatabase } from '../../db/base/database';
import { PresentationRepo } from '../../db/library/presentations';
import { ImportRepo } from '../../db/media/imports';
import { KEEP_FREE_BYTES } from '../deck/keynote/bake';
import { nativeDeckFixture } from '../deck/powerpoint/native-deck-fixture';
import { readZipEntries } from '../files/zip';
import { MediaStore } from '../media/media-store';
import { editablePicture, REL_NS } from '../testing/editable-pptx-fixture';
import { makeTestPptx } from '../testing/make-pptx';
import { makeZip } from '../testing/zip-writer';
import { runImport } from '../work/pipeline';
import type * as Converters from './deck-converters';

/*
 * alpha.33: one part of a deck gone wrong costs that part, never the deck: a damaged picture, a damaged or missing
 * video, a slide hidden as other programs than Office write it, a time no slide of Drashti's may have.
 */

// A disk with room for a deck's own copy and no more for what is taken out of it, where a test says.
const room = vi.hoisted(() => ({ forParts: null as number | null }));
vi.mock('../media/media-store', async (importOriginal) => {
  const real = await importOriginal<{ diskFreeBytes: (dir: string) => number }>();
  return {
    ...real,
    diskFreeBytes: (dir: string) =>
      room.forParts !== null && basename(dir) === 'native-media' ? room.forParts : real.diskFreeBytes(dir),
  };
});
vi.mock('./deck-converters', async (original) => {
  const actual = await original<typeof Converters>();
  return {
    ...actual,
    findConverters: () => Promise.resolve({ keynote: false, powerpoint: false }),
    ownReadingOnly: (source: Parameters<typeof Converters.ownReadingOnly>[0]) =>
      actual.ownReadingOnly(source, 'darwin'),
  };
});

const roots: string[] = [];
const folder = () => {
  const root = mkdtempSync(join(tmpdir(), 'drashti-damaged-parts-'));
  roots.push(root);
  return root;
};
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const PICTURE = 'ppt/media/image1.png';
const VIDEO = 'ppt/media/media1.mp4';
const BOX = '<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="914400"/></a:xfrm></p:spPr>';
const POSTER = '<p:blipFill><a:blip r:embed="rId7"/></p:blipFill>';
const picture = `<p:pic><p:nvPicPr><p:cNvPr id="9" name="Placeholder picture"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>${POSTER}${BOX}</p:pic>`;
const video = `<p:pic><p:nvPicPr><p:cNvPr id="9" name="Placeholder video"/><p:cNvPicPr/><p:nvPr><a:videoFile r:link="rId8"/></p:nvPr></p:nvPicPr>${POSTER}${BOX}</p:pic>`;

/** Two slides, the first moving click by click; `object` on the second, with its picture and its video. */
async function deck(object = '', attributes = ''): Promise<Map<string, Buffer>> {
  const file = join(folder(), 'made.pptx');
  writeFileSync(file, nativeDeckFixture());
  const parts = await readZipEntries(file, () => true);
  const change = (name: string, from: string, to: string) =>
    parts.set(name, Buffer.from((parts.get(name) ?? Buffer.alloc(0)).toString().replace(from, to)));
  change('ppt/slides/slide2.xml', '</p:spTree>', `${object}</p:spTree>`);
  change('ppt/slides/slide2.xml', '<p:sld ', `<p:sld ${attributes} `);
  change(
    'ppt/slides/_rels/slide2.xml.rels',
    '</Relationships>',
    `<Relationship Id="rId7" Type="${REL_NS}/image" Target="../media/image1.png"/><Relationship Id="rId8" Type="${REL_NS}/video" Target="../media/media1.mp4"/></Relationships>`,
  );
  if (object) parts.set(PICTURE, editablePicture());
  if (object.includes('a:videoFile')) parts.set(VIDEO, randomBytes(3000));
  return parts;
}

const zip = (parts: ReadonlyMap<string, Buffer>) =>
  makeZip([...parts].map(([name, data]) => ({ name, data, deflate: true })));

/** The same file with a part's compressed bytes overwritten, as a failing stick leaves them. */
function spoilt(bytes: Buffer, part: string): Buffer {
  const at = bytes.indexOf(part) + part.length;
  return Buffer.from(bytes).fill(0xff, at, at + 20);
}

/** What comes of importing it: its report, its slides, and which slides Quick Look was asked for. */
async function importDeck(bytes: Buffer, look: PicturesResult = { ok: false, message: 'Placeholder' }) {
  const root = folder();
  const db = openDatabase(join(root, 'drashti.sqlite'));
  try {
    const file = join(root, 'Placeholder deck.pptx');
    writeFileSync(file, bytes);
    const run = await runImport({
      db,
      media: new MediaStore(db, { dir: join(root, 'Media'), freeBytes: () => 1024 ** 4 }),
      runId: randomUUID(),
      paths: [file],
      options: {},
      progressEveryMs: 0,
      converters: true,
      baker: true,
      ffmpeg: join(root, 'placeholder-ffmpeg'),
      drawPdf: () => Promise.resolve({ ok: false, message: 'Placeholder: nothing drawn here' }),
      quickLookPictures: () => Promise.resolve(look),
    });
    const item = new ImportRepo(db).report(run.id)?.items[0];
    const id = item?.target?.id;
    return {
      outcome: item?.outcome,
      message: item?.message ?? null,
      codes: item?.issues.map((issue) => issue.code) ?? [],
      issues: item?.issues ?? [],
      slides: id ? (new PresentationRepo(db).get(id)?.groups.flatMap((group) => group.slides) ?? []) : [],
    };
  } finally {
    db.close();
  }
}

describe('one part of a deck gone wrong costs that part, never the deck', () => {
  it('a damaged picture: the other slides are drawn with their clicks, as with a missing one', async () => {
    const whole = zip(await deck(picture));
    expect((await importDeck(whole)).slides).toHaveLength(2);
    const made = await importDeck(spoilt(whole, PICTURE));
    expect(made).toMatchObject({ outcome: 'imported', codes: ['deck-slides-left-out'] });
    expect(made.slides).toHaveLength(1);
    expect(made.slides[0]?.slide.deck?.motion?.stepsMs).toHaveLength(4);
  });

  it('a deck with more pictures than the editor holds: every slide comes in, drawn by Drashti', async () => {
    // Five generated pictures of 30 MB each (nearly all of it room after their end): 150 MB, in a file of 0.2 MB.
    const parts = await deck(picture);
    const [slide, rels] = ['ppt/slides/slide2.xml', 'ppt/slides/_rels/slide2.xml.rels'].map((name) =>
      (parts.get(name) ?? Buffer.alloc(0)).toString(),
    );
    const pres = ['ppt/presentation.xml', 'ppt/_rels/presentation.xml.rels'].map((name) =>
      (parts.get(name) ?? Buffer.alloc(0)).toString(),
    );
    const more = [3, 4, 5, 6];
    for (const n of [2, ...more]) {
      const png = editablePicture();
      parts.set(`ppt/media/image${String(n)}.png`, Buffer.concat([png, Buffer.alloc(30 * 1024 ** 2, n)]));
      parts.set(`ppt/slides/slide${String(n)}.xml`, Buffer.from(slide ?? ''));
      parts.set(
        `ppt/slides/_rels/slide${String(n)}.xml.rels`,
        Buffer.from((rels ?? '').replace('image1.png', `image${String(n)}.png`)),
      );
    }
    parts.set(
      'ppt/presentation.xml',
      Buffer.from(
        (pres[0] ?? '').replace(
          '</p:sldIdLst>',
          `${more.map((n) => `<p:sldId id="${String(300 + n)}" r:id="rMore${String(n)}"/>`).join('')}</p:sldIdLst>`,
        ),
      ),
    );
    parts.set(
      'ppt/_rels/presentation.xml.rels',
      Buffer.from(
        (pres[1] ?? '').replace(
          '</Relationships>',
          `${more.map((n) => `<Relationship Id="rMore${String(n)}" Type="${REL_NS}/slide" Target="slides/slide${String(n)}.xml"/>`).join('')}</Relationships>`,
        ),
      ),
    );
    const made = await importDeck(zip(parts));
    expect(made).toMatchObject({ outcome: 'imported', codes: [] });
    expect(made.slides).toHaveLength(6);
  });

  it('a damaged video: the deck comes in with its slide and poster, and the report says what is left out', async () => {
    const whole = zip(await deck(video));
    const before = await importDeck(whole);
    expect(before).toMatchObject({ outcome: 'imported', codes: [] });
    expect(before.slides[1]?.slide.deck?.media).toHaveLength(1);
    const made = await importDeck(spoilt(whole, VIDEO));
    expect(made.outcome).toBe('imported');
    expect(made.slides).toHaveLength(2);
    expect(made.slides[1]?.slide.deck?.media).toEqual([]);
    expect(made.slides[1]?.slide.elements.map((el) => el.kind)).toContain('image');
    expect(made.issues).toEqual([
      {
        severity: 'warning',
        code: 'deck-media-damaged',
        message:
          '1 video or sound of this deck is damaged or missing in the file, so it was left out. If it plays where the deck was made, save it again there and import that.',
        fix: null,
      },
    ]);
  });

  it('a video the file names and does not hold, or holds in a way Drashti does not read: said, never silent', async () => {
    const parts = await deck(video);
    const whole = zip(parts);
    const at = whole.lastIndexOf(VIDEO) - 46;
    const deflate64 = Buffer.from(whole);
    deflate64.writeUInt16LE(9, at + 10);
    parts.delete(VIDEO);
    for (const bytes of [zip(parts), deflate64])
      expect(await importDeck(bytes)).toMatchObject({
        outcome: 'imported',
        codes: ['deck-media-damaged'],
        slides: [{}, {}],
      });
  });

  it('a slide the file names and does not hold: it is said, and the slides after it keep their own clicks', async () => {
    const parts = await deck();
    const name = 'ppt/presentation.xml';
    const listed = (parts.get(name) ?? Buffer.alloc(0)).toString();
    parts.set(
      name,
      Buffer.from(listed.replace('<p:sldIdLst>', '<p:sldIdLst><p:sldId id="900" r:id="rGone"/>')),
    );
    const made = await importDeck(zip(parts));
    expect(made).toMatchObject({ outcome: 'imported', codes: ['deck-slides-left-out'] });
    expect(made.slides.map((s) => s.slide.deck?.motion?.stepsMs.length)).toEqual([4, 1]);
  });

  it('a video parked far off its slide never costs the slide its clicks', async () => {
    const far = video.replace('<a:off x="0" y="0"/>', '<a:off x="1000000000" y="-1000000000"/>');
    const made = await importDeck(zip(await deck(far)));
    expect(made.slides[1]?.slide.deck).toMatchObject({ media: [{ box: { x: 10, y: -10 } }] });
  });

  it('no room on the drive for its video: said so, never that the file may be damaged', async () => {
    room.forParts = KEEP_FREE_BYTES;
    try {
      const made = await importDeck(zip(await deck(video)));
      expect(made.outcome).toBe('failed');
      expect(made.message).toContain('Not enough free space on the drive to copy Placeholder deck.pptx');
      expect(made.message).not.toContain('damaged');
    } finally {
      room.forParts = null;
    }
  });

  it('a slide hidden with show="false", as other programs write it, is never shown', async () => {
    for (const hidden of ['show="0"', 'show="false"']) {
      const made = await importDeck(zip(await deck('', hidden)));
      expect(made).toMatchObject({ outcome: 'imported', codes: [] });
      expect(made.slides).toHaveLength(1);
    }
    expect((await importDeck(zip(await deck('', 'show="true"')))).slides).toHaveLength(2);
  });

  it('a slide’s own time shorter or longer than Drashti’s: the nearest it takes, so the editor can save the slide', async () => {
    const times = async (advanceMs: number) => {
      const slide = { color: '203040', text: 'Placeholder', animated: true, advanceMs };
      const made = await importDeck(makeTestPptx([slide, slide]));
      expect(made.outcome).toBe('imported');
      return made.slides.map((s) => s.autoAdvanceMs);
    };
    for (const [asked, kept] of [
      [50, 100],
      [1500.5, 1501],
      [4_000_000_000, 86_400_000],
    ] as const) {
      expect(await times(asked)).toEqual([kept, kept]);
      expect(autoAdvanceSchema.safeParse(kept).success).toBe(true);
    }
  });
});
