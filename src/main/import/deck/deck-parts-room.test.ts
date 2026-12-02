import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { formatBytes } from '../../../shared/format';
import { makeZip } from '../testing/zip-writer';
import { KEEP_FREE_BYTES } from './bake';
import { takeParts } from './deck-import';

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
  rmSync(root, { recursive: true, force: true });
});

const KB = 1024;
const PART = 300 * KB;
const VIDEO = 'ppt/media/media1.mp4';
const SOUND = 'ppt/media/media2.m4a';
const WANTED = new Map([
  [VIDEO, 'Opening.mp4'],
  [SOUND, 'Welcome.m4a'],
]);

/** A deck made when the test runs: two parts of zeros (each deflates to almost nothing), and a slide. */
function deck(): string {
  const file = join(root, 'Placeholder deck.pptx');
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

const NO_ROOM = (bytes: number) =>
  `Not enough free disk space to copy Placeholder deck.pptx (${formatBytes(bytes)}). Drashti keeps ${formatBytes(KEEP_FREE_BYTES)} free for the show.`;

describe('a deck’s parts leave the 2 GB kept free (security PATH-5, X06)', () => {
  it('with room for them, every part is taken out whole, as before', async () => {
    const taken = await takeParts(deck(), WANTED, dir, { freeBytes: disk(10 * 1024 * KB) });
    expect([...taken.keys()].sort()).toEqual([VIDEO, SOUND]);
    expect(readdirSync(dir).sort()).toEqual(['Opening.mp4', 'Welcome.m4a']);
    expect(inFolder()).toBe(2 * PART);
  });

  it('without room for one part, it is refused in the import’s own words, and nothing is written', async () => {
    await expect(
      takeParts(deck(), new Map([[VIDEO, 'Opening.mp4']]), dir, { freeBytes: disk(100 * KB) }),
    ).rejects.toThrow(NO_ROOM(PART));
    expect(inFolder()).toBe(0);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('room for each part but not for both: refused before either is written', async () => {
    await expect(takeParts(deck(), WANTED, dir, { freeBytes: disk(500 * KB) })).rejects.toThrow(
      NO_ROOM(2 * PART),
    );
    expect(readdirSync(dir)).toEqual([]);
  });

  it('the disk filling while they are taken out: it stops before the next part, and the first is removed', async () => {
    // Room for both at the start; then something else writes 300 KB once the first part is out.
    const others = () => (inFolder() > 0 ? PART : 0);
    await expect(takeParts(deck(), WANTED, dir, { freeBytes: disk(700 * KB, others) })).rejects.toThrow(
      'Not enough free disk space to copy Placeholder deck.pptx',
    );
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
    await expect(takeParts(file, WANTED, dir, { freeBytes: disk(10 * 1024 * KB) })).rejects.toThrow(
      'An entry is bigger than the archive says.',
    );
    expect(readdirSync(dir)).toEqual([]);
  });
});
