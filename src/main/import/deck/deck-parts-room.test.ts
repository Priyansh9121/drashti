import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatBytes } from '../../../shared/words/format';
import type { ParsedPresentation } from '../work/model';
import type { PptxDeck } from '../pictures/pictures';
import { makeZip } from '../testing/zip-writer';
import { type BakedDeck, KEEP_FREE_BYTES } from './keynote/bake';
import {
  addDeckMedia,
  addNativeDeckMedia,
  bakedPresentation,
  deckMediaFiles,
  takeParts,
} from './deck-import';

// The disk as each import's own call sees it (media-store's diskFreeBytes), where a test says; the real one otherwise.
const room = vi.hoisted(() => ({ free: null as (() => number) | null }));
vi.mock('../media/media-store', async (importOriginal) => {
  const real = await importOriginal<{ diskFreeBytes: (dir: string) => number }>();
  return { ...real, diskFreeBytes: (dir: string) => (room.free ? room.free() : real.diskFreeBytes(dir)) };
});
// A file the system will not let go of yet (a Windows PC's antivirus holding a video just written): removing it fails.
const held = vi.hoisted(() => new Set<string>());
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<{ rm: (path: string, options?: object) => Promise<void> }>();
  return {
    ...real,
    rm: (path: string, options?: object) =>
      held.has(path)
        ? Promise.reject(Object.assign(new Error('resource busy or locked'), { code: 'EBUSY' }))
        : real.rm(path, options),
  };
});

/*
 * A deck's videos and sounds are taken out of it before they come in (deck-import.ts takeParts). A deck is a zip, so a
 * few MB of deck can say it holds many GB (the security audit's PATH-5, X06). Each part already stops at the size the
 * deck gives it; now the parts together must leave the 2 GB Drashti keeps free (bake.ts KEEP_FREE_BYTES) before a
 * byte is written, the disk is looked at again before each part, and whatever a failure left half done is removed.
 * The disk here is made up: what is free is what it holds, less what is already in the folder.
 */

let root = '';
let dir = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'drashti-deck-parts-'));
  dir = join(root, 'media');
});
afterEach(() => {
  room.free = null;
  held.clear();
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const KB = 1024;
const PART = 300 * KB;
const VIDEO = 'ppt/media/media1.mp4';
const SOUND = 'ppt/media/media2.m4a';
const WANTED = new Map([
  [VIDEO, 'Opening.mp4'],
  [SOUND, 'Welcome.m4a'],
]);

/** The operator's own deck, as the sentence names it. */
const OPERATOR = 'Placeholder deck.pptx';
/**
 * Drashti's copy of it, which is what is read: the originals store's (named by its contents), Keynote's export
 * (keynote.pptx), a deck PowerPoint saved again (deck.pptx). Never a name the operator chose.
 */
const STORED = 'stored copy of the deck.pptx';

/** A deck made when the test runs, as Drashti keeps it: two parts of zeros (each deflates to almost nothing), and a slide. */
function deck(name = STORED): string {
  const file = join(root, name);
  writeFileSync(
    file,
    makeZip([
      { name: 'ppt/slides/slide1.xml', data: '<p:sld/>' },
      { name: VIDEO, data: Buffer.alloc(PART), deflate: true },
      { name: SOUND, data: Buffer.alloc(PART), deflate: true },
    ]),
  );
  return file;
}

/** What is in the folder now (bytes). */
const inFolder = () => {
  try {
    return readdirSync(dir).reduce((sum, name) => sum + statSync(join(dir, name)).size, 0);
  } catch {
    return 0;
  }
};

/** A disk that holds `room` beyond the 2 GB kept free, less what is in the folder and what others wrote. */
const disk =
  (room: number, others: () => number = () => 0) =>
  () =>
    KEEP_FREE_BYTES + room - inFolder() - others();

/** media-store's sentence for a file it has no room to copy, word for word. */
const sentence = (name: string, bytes: number) =>
  `Not enough free space on the drive to copy ${name} (${formatBytes(bytes)}). Drashti keeps 2 GB free for the show.`;
const NO_ROOM = (bytes: number) => sentence(OPERATOR, bytes);

describe('a deck’s parts leave the 2 GB kept free (security PATH-5, X06)', () => {
  it('with room for them, every part is taken out whole, as before', async () => {
    const taken = await takeParts(deck(), WANTED, dir, {
      fileName: OPERATOR,
      freeBytes: disk(10 * 1024 * KB),
    });
    expect([...taken.keys()].sort()).toEqual([VIDEO, SOUND]);
    expect(readdirSync(dir).sort()).toEqual(['Opening.mp4', 'Welcome.m4a']);
    expect(inFolder()).toBe(2 * PART);
  });

  it('without room for one part, it is refused in the import’s own words, and nothing is written', async () => {
    await expect(
      takeParts(deck(), new Map([[VIDEO, 'Opening.mp4']]), dir, {
        fileName: OPERATOR,
        freeBytes: disk(100 * KB),
      }),
    ).rejects.toThrow(NO_ROOM(PART));
    expect(inFolder()).toBe(0);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('room for each part but not for both: refused before either is written', async () => {
    await expect(
      takeParts(deck(), WANTED, dir, { fileName: OPERATOR, freeBytes: disk(500 * KB) }),
    ).rejects.toThrow(NO_ROOM(2 * PART));
    expect(readdirSync(dir)).toEqual([]);
  });

  it('the disk filling while they are taken out: it stops before the next part, and the first is removed', async () => {
    // Room for both at the start; then something else writes 300 KB once the first part is out.
    const others = () => (inFolder() > 0 ? PART : 0);
    await expect(
      takeParts(deck(), WANTED, dir, { fileName: OPERATOR, freeBytes: disk(700 * KB, others) }),
    ).rejects.toThrow('Not enough free space on the drive to copy Placeholder deck.pptx');
    expect(readdirSync(dir)).toEqual([]);
  });

  it('a part that inflates past the size the deck gives it is stopped, and what it wrote is removed', async () => {
    const file = deck();
    // The deck says the sound is 1 KB; it inflates to 300 KB.
    const bytes = readFileSync(file);
    const name = Buffer.from(SOUND, 'utf8');
    const central = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
    for (let at = bytes.indexOf(central); at >= 0; at = bytes.indexOf(central, at + 4))
      if (bytes.subarray(at + 46, at + 46 + name.length).equals(name)) bytes.writeUInt32LE(KB, at + 24);
    writeFileSync(file, bytes);
    await expect(
      takeParts(file, WANTED, dir, { fileName: OPERATOR, freeBytes: disk(10 * 1024 * KB) }),
    ).rejects.toThrow('An entry is bigger than the archive says.');
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe('the sentence names the operator’s own file, whichever import takes the parts out (X06 review3 S1, N1)', () => {
  /** A deck's one shown slide, with its video. */
  const read = {
    slides: [
      {
        hidden: false,
        deck: {
          media: [{ kind: 'video', name: 'Opening', part: VIDEO, link: null, poster: null }],
          steps: [],
          transition: null,
        },
      },
    ],
  } as unknown as PptxDeck;
  /** What the import made of it so far: that one slide, with no steps of its own. */
  const parsed = () => ({ groups: [{ slides: [{ deck: { steps: [] } }] }] }) as unknown as ParsedPresentation;
  const work = () => join(root, 'work');
  const noRoom = () => {
    room.free = () => KEEP_FREE_BYTES + 100 * KB;
  };

  it('a deck with its steps (bakedPresentation): Keynote’s copy is read, the operator’s file is named', async () => {
    noRoom();
    const baked = {
      deckFile: deck('keynote.pptx'),
      deck: read,
      plan: { slides: [{ index: 0 }] },
      cuts: {},
      files: [],
      movie: { width: 1920, height: 1080, fps: 30, durationMs: 0 },
      choice: null,
    } as unknown as BakedDeck;
    await expect(
      bakedPresentation('Sunday service.key', join(root, 'Sunday service.key'), baked, work(), null, root),
    ).rejects.toThrow(sentence('Sunday service.key', PART));
    expect(readdirSync(join(work(), 'media'))).toEqual([]);
  });

  it('a deck’s editable slides (addNativeDeckMedia): its stored copy is read, the operator’s file is named', async () => {
    noRoom();
    await expect(
      addNativeDeckMedia(
        parsed(),
        read,
        deck(),
        join(root, 'Decks', 'Sunday service.pptx'),
        join(work(), 'native-media'),
        null,
        root,
        [0],
      ),
    ).rejects.toThrow(sentence('Sunday service.pptx', PART));
    expect(readdirSync(join(work(), 'native-media'))).toEqual([]);
  });

  it('a deck come in as its pictures (addDeckMedia), from inside a bundle: the deck’s own name in it', async () => {
    noRoom();
    await expect(
      addDeckMedia(
        parsed(),
        read,
        deck('deck.pptx'),
        `${join(root, 'Sunday.pro6plx')}!/Media/Sunday service.pptx`,
        work(),
        null,
        root,
      ),
    ).rejects.toThrow(sentence('Sunday service.pptx', PART));
    expect(readdirSync(join(work(), 'media'))).toEqual([]);
  });

  it('a deck’s videos as media of their own (deckMediaFiles): its stored copy is read, the operator’s file is named', async () => {
    noRoom();
    const dir = join(work(), 'deck-media');
    await expect(deckMediaFiles(deck(), read, dir, 'Sunday service.pptx')).rejects.toThrow(
      sentence('Sunday service.pptx', PART),
    );
    expect(readdirSync(dir)).toEqual([]);
  });

  it('a part that cannot be removed after a refusal leaves the refusal’s words as they were', async () => {
    // Room for both at the start; then something else writes 300 KB once the first part is out, and the first part
    // is held, so removing it fails.
    const others = () => (inFolder() > 0 ? PART : 0);
    held.add(join(dir, 'Opening.mp4'));
    await expect(
      takeParts(deck(), WANTED, dir, { fileName: OPERATOR, freeBytes: disk(700 * KB, others) }),
    ).rejects.toThrow(NO_ROOM(PART));
    // Still there: the import's work folder takes it with the rest, as it always does.
    expect(readdirSync(dir)).toEqual(['Opening.mp4']);
  });
});

describe('a part with no name of its own is named after the operator’s file, never the copy read (X06 follow-up)', () => {
  const POSTER = 'ppt/media/image1.png';
  const CHIME = 'ppt/media/media3.wav';
  // Room enough on the made-up disk: these rows are about names, never the runner's own disk.
  beforeEach(() => {
    room.free = () => KEEP_FREE_BYTES + 10 * 1024 * KB;
  });
  /** The copy Drashti reads: a video and a sound with no name of their own, the video's poster, the slide's sound. */
  function unnamedDeck(name: string): string {
    const file = join(root, name);
    writeFileSync(
      file,
      makeZip([
        { name: 'ppt/slides/slide1.xml', data: '<p:sld/>' },
        { name: VIDEO, data: Buffer.alloc(KB), deflate: true },
        { name: SOUND, data: Buffer.alloc(KB), deflate: true },
        { name: POSTER, data: Buffer.alloc(KB), deflate: true },
        { name: CHIME, data: Buffer.alloc(KB), deflate: true },
      ]),
    );
    return file;
  }
  /** Its one shown slide: the video (its poster with it), the sound, and the sound its transition plays. */
  const unnamed = (videoName = '') =>
    ({
      slides: [
        {
          hidden: false,
          deck: {
            media: [
              { kind: 'video', name: videoName, part: VIDEO, link: null, poster: POSTER },
              { kind: 'audio', name: '', part: SOUND, link: null, poster: null },
            ],
            steps: [],
            transition: { sound: { part: CHIME } },
          },
        },
      ],
    }) as unknown as PptxDeck;

  it('taken out of the stored copy: each comes in under the operator’s deck’s name', async () => {
    const files = await deckMediaFiles(unnamedDeck(STORED), unnamed(), dir, 'Sunday service.pptx');
    expect(files.map((file) => file.slice(dir.length + 1)).sort()).toEqual([
      'Sunday service sound 2.m4a',
      'Sunday service video 1.mp4',
    ]);
    expect(readdirSync(dir).sort()).toEqual([
      'Sunday service poster.png',
      'Sunday service sound 2.m4a',
      'Sunday service transition sound.wav',
      'Sunday service video 1.mp4',
    ]);
  });

  it('taken out of Keynote’s copy (keynote.pptx): under the Keynote file’s own name', async () => {
    await deckMediaFiles(unnamedDeck('keynote.pptx'), unnamed(), dir, 'Sunday service.key');
    expect(readdirSync(dir).sort()).toEqual([
      'Sunday service poster.png',
      'Sunday service sound 2.m4a',
      'Sunday service transition sound.wav',
      'Sunday service video 1.mp4',
    ]);
  });

  it('a part whose name is only characters no disk takes: named after a long operator’s file, still a name a disk takes', async () => {
    // A Gujarati deck's name near the 255 bytes Linux's disks allow a name: 250 bytes, 94 UTF-16 units. Put whole
    // beside " video 1.mp4" it is 262 bytes and 106 units: ext4 refuses it (ENAMETOOLONG); a Mac's APFS and Windows'
    // NTFS take it, longer than a shape's own name is ever kept.
    const long = `${'સવારની સભા '.repeat(8)}સવારની`;
    expect(Buffer.byteLength(`${long}.pptx`)).toBe(255);
    const read = {
      slides: [
        {
          hidden: false,
          deck: {
            media: [{ kind: 'video', name: '?', part: VIDEO, link: null, poster: null }],
            steps: [],
            transition: null,
          },
        },
      ],
    } as unknown as PptxDeck;
    const files = await deckMediaFiles(unnamedDeck(STORED), read, dir, `${long}.pptx`);
    const names = readdirSync(dir);
    expect(names).toHaveLength(1);
    expect(files).toEqual([join(dir, names[0] ?? '')]);
    const name = names[0] ?? '';
    expect(name.startsWith('સવારની સભા')).toBe(true);
    expect(name.endsWith('.mp4')).toBe(true);
    // Cut as a shape's own name is (80 units), so it fits every disk's limit, with room for " 2" beside a twin.
    expect(name.length).toBeLessThanOrEqual(80 + '.mp4'.length);
    expect(Buffer.byteLength(name)).toBeLessThan(255);
    expect(name).not.toMatch(/[\\/:*?"<>|]/u);
  });

  it('a video with a name of its own keeps it, and its poster with it, as before', async () => {
    await deckMediaFiles(unnamedDeck(STORED), unnamed('Opening'), dir, 'Sunday service.pptx');
    expect(readdirSync(dir).sort()).toEqual([
      'Opening poster.png',
      'Opening.mp4',
      'Sunday service sound 2.m4a',
      'Sunday service transition sound.wav',
    ]);
  });

  // A long name is cut to leave room for the words after it, never through them (gatekeeper27 U17; hardening's
  // deckcap-long left 2): "video 1", "sound 2", "poster" and "transition sound" say which part a file is.
  /** The one file in `names` ending with `tail`, and the name before it: cut, never past 80 units with it. */
  const withTail = (names: string[], tail: string, whole: string) => {
    const found = names.filter((name) => name.endsWith(tail));
    expect(found, `one file ending "${tail}" in ${JSON.stringify(names)}`).toHaveLength(1);
    const name = found[0] ?? '';
    const head = name.slice(0, -tail.length);
    expect(whole.startsWith(head), `${name}: the name before "${tail}" is the start of "${whole}"`).toBe(
      true,
    );
    expect(head.length, name).toBeGreaterThan(40);
    expect(head.endsWith(' '), name).toBe(false);
    expect(name.length - extname(name).length, name).toBeLessThanOrEqual(80);
  };

  it('a deck whose name is long: its name is cut, never the words that say which part each file is (U17)', async () => {
    const long = `Placeholder morning assembly ${'and evening programme '.repeat(4)}`.trim();
    expect(long.length).toBeGreaterThan(100);
    await deckMediaFiles(unnamedDeck(STORED), unnamed(), dir, `${long}.pptx`);
    const names = readdirSync(dir);
    expect(names).toHaveLength(4);
    withTail(names, ' video 1.mp4', long);
    withTail(names, ' sound 2.m4a', long);
    withTail(names, ' poster.png', long);
    withTail(names, ' transition sound.wav', long);
  });

  it('a video whose own name is long: its poster still says poster (U17)', async () => {
    const shape = `Placeholder opening video of the morning assembly ${'in the hall '.repeat(4)}`.trim();
    expect(shape.length).toBeGreaterThan(80);
    await deckMediaFiles(unnamedDeck(STORED), unnamed(shape), dir, 'Sunday service.pptx');
    withTail(readdirSync(dir), ' poster.png', shape);
  });

  it('control: a video named only "?" keeps its poster named as before, "poster" (U17 changes only the cut)', async () => {
    await deckMediaFiles(unnamedDeck(STORED), unnamed('?'), dir, 'Sunday service.pptx');
    expect(readdirSync(dir).sort()).toEqual([
      'Sunday service sound 2.m4a',
      'Sunday service transition sound.wav',
      'Sunday service video 1.mp4',
      'poster.png',
    ]);
  });

  /** A slide whose one video is the zip's part `part`, its shape named `name`. */
  const onlyVideo = (name: string, part = VIDEO) =>
    ({
      slides: [
        {
          hidden: false,
          deck: {
            media: [{ kind: 'video', name, part, link: null, poster: null }],
            steps: [],
            transition: null,
          },
        },
      ],
    }) as unknown as PptxDeck;

  it('a shape named only "?" in a deck whose own name has one: the fallback is cleaned, not only cut (hardening)', async () => {
    await deckMediaFiles(unnamedDeck(STORED), onlyVideo('?'), dir, 'Sunday? service.pptx');
    expect(readdirSync(dir)).toEqual(['Sunday service video 1.mp4']);
  });

  // A part's name is whatever the deck's relationships and zip say (pictures.ts relationships(): the Target joined to
  // the slide's folder, nothing taken out). Its extension is kept as Drashti keeps one (MEDIA_EXT_PATTERN): letters
  // and digits, at most 8, up to the first other character; ".bin" when none.
  const BYTES = Buffer.from('the video’s own bytes, made when the test runs. '.repeat(32));
  it.each([
    // On Windows the file would be an empty "….mp4" with the video in a hidden stream named x beside it.
    ['":" and a stream’s name', 'ppt/media/media1.mp4:x', 'Sunday service video 1.mp4'],
    ['characters no Windows disk takes', 'ppt/media/media1.mp4?*<>|"', 'Sunday service video 1.mp4'],
    // Put whole beside the name it is 273 bytes: past every disk's limit for a name.
    ['250 letters', `ppt/media/media1.${'video'.repeat(50)}`, 'Sunday service video 1.videovid'],
    ['not one letter or digit', 'ppt/media/media1.:x', 'Sunday service video 1.bin'],
  ])(
    'a part whose own extension has %s: only its letters and digits are kept, short',
    async (_, part, name) => {
      const file = join(root, STORED);
      writeFileSync(
        file,
        makeZip([
          { name: 'ppt/slides/slide1.xml', data: '<p:sld/>' },
          { name: part, data: BYTES, deflate: true },
        ]),
      );
      const files = await deckMediaFiles(file, onlyVideo('', part), dir, 'Sunday service.pptx');
      expect(readdirSync(dir)).toEqual([name]);
      expect(files).toEqual([join(dir, name)]);
      expect(readFileSync(join(dir, name))).toEqual(BYTES);
    },
  );

  /** The stored copy with one video in it, `BYTES`, taken out for a slide whose video's shape is named `name`. */
  async function namedShape(name: string): Promise<string[]> {
    const file = join(root, STORED);
    writeFileSync(
      file,
      makeZip([
        { name: 'ppt/slides/slide1.xml', data: '<p:sld/>' },
        { name: VIDEO, data: BYTES, deflate: true },
      ]),
    );
    return deckMediaFiles(file, onlyVideo(name), dir, 'Sunday service.pptx');
  }

  // Windows' device names (CON, PRN, AUX, NUL, COM0-9, COM¹²³, LPT0-9, LPT¹²³, as links/names.ts RESERVED): no file may be
  // called one, in any case, whatever follows its first dot, spaces before that dot counting for nothing. A shape so
  // named had its video written to the device, not to a file (codex win27 WIN27-1): it now gets "_" before its name.
  it.each([
    ['CON', '_CON.mp4'],
    ['NUL', '_NUL.mp4'],
    ['PRN', '_PRN.mp4'],
    ['AUX', '_AUX.mp4'],
    ['COM1', '_COM1.mp4'],
    ['LPT1', '_LPT1.mp4'],
    ['COM0', '_COM0.mp4'],
    ['COM¹', '_COM¹.mp4'],
    ['nul', '_nul.mp4'],
    ['lpt³', '_lpt³.mp4'],
    ['CON.mp4', '_CON.mp4'],
    ['Aux.backup', '_Aux.backup.mp4'],
    ['CON .mp4', '_CON .mp4'],
  ])('a shape named "%s": its video is a file of its own, %s, never a device', async (name, leaf) => {
    const files = await namedShape(name);
    expect(readdirSync(dir)).toEqual([leaf]);
    expect(files).toEqual([join(dir, leaf)]);
    expect(readFileSync(join(dir, leaf))).toEqual(BYTES);
  });

  it.each(['CONSOLE', 'Concert', 'COM10', 'LPT', 'Nullify', 'Prnt', 'auxiliary.mp4'])(
    'a shape named "%s", only like a device name, keeps its name as it was',
    async (name) => {
      const leaf = name.endsWith('.mp4') ? name : `${name}.mp4`;
      const files = await namedShape(name);
      expect(readdirSync(dir)).toEqual([leaf]);
      expect(files).toEqual([join(dir, leaf)]);
    },
  );
});
