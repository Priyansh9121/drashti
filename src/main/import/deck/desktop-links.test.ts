import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import { MediaStore } from '../media/media-store';
import { runImport } from '../work/pipeline';
import type * as StandIn from '../work/stand-in-converter';
import { makeTestPptx } from '../testing/make-pptx';
import { makeZip } from '../testing/zip-writer';
import { readZipEntries } from '../files/zip';
import { NO_FILE } from './links';

/*
 * A deck imported on this computer (security PATH-4): PowerPoint and Keynote open a copy whose links to another
 * computer or the web (a linked picture on \\host\share, a tracking picture on http://) are dead ends, so opening
 * it never signs in to a share or calls out. Its links to this computer's files stay (a hyperlink to one too), and
 * an ordinary deck (no such link) is handed over exactly as it is.
 */

const SLIDE_RELS = 'ppt/slides/_rels/slide1.xml.rels';

/** What the stand-in for PowerPoint was given: the deck's bytes and its first slide's links. */
const handed = vi.hoisted(() => [] as { sha256: string; rels: string }[]);
vi.mock('../work/stand-in-converter', async (original) => {
  const actual = await original<typeof StandIn>();
  return {
    ...actual,
    standInPdf: async (...args: Parameters<typeof StandIn.standInPdf>) => {
      const [deck] = args;
      const parts = await readZipEntries(deck, (name) => name === SLIDE_RELS);
      handed.push({
        sha256: createHash('sha256').update(readFileSync(deck)).digest('hex'),
        rels: parts.get(SLIDE_RELS)?.toString('utf8') ?? '',
      });
      return actual.standInPdf(...args);
    },
  } satisfies typeof StandIn;
});

const root = mkdtempSync(join(tmpdir(), 'drashti-desktop-links-'));
afterAll(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
beforeEach(() => {
  handed.length = 0;
});

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const external = (id: string, type: string, target: string) =>
  `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}" TargetMode="External"/>`;

/** A one-slide deck whose first slide also has these links. */
async function deckWith(links: string[]): Promise<Buffer> {
  const plain = join(root, `plain-${randomUUID()}.pptx`);
  writeFileSync(plain, makeTestPptx([{ color: '204060', text: 'Placeholder slide', notes: '' }]));
  const parts = await readZipEntries(plain, () => true);
  return makeZip(
    [...parts].map(([name, data]) => ({
      name,
      data:
        name === SLIDE_RELS
          ? data.toString('utf8').replace('</Relationships>', `${links.join('')}</Relationships>`)
          : data,
    })),
  );
}

async function importDeck(bytes: Buffer) {
  const dir = mkdtempSync(join(root, 'library-'));
  const mediaDir = join(dir, 'Media');
  mkdirSync(mediaDir);
  const db = openDatabase(join(dir, 'drashti.sqlite'));
  try {
    const file = join(dir, 'Placeholder deck.pptx');
    writeFileSync(file, bytes);
    const run = await runImport({
      db,
      media: new MediaStore(db, { dir: mediaDir, freeBytes: () => 1024 ** 4 }),
      runId: randomUUID(),
      paths: [file],
      options: {},
      baker: false,
      converters: 'stand-in',
      tempDir: dir,
      drawPdf: () => Promise.resolve({ ok: false, message: 'Placeholder: no pages drawn here.' }),
    });
    return new ImportRepo(db).report(run.id)?.items[0];
  } finally {
    db.close();
  }
}

describe('a deck imported on this computer', () => {
  it('is opened by PowerPoint or Keynote with its links to another computer or the web made dead ends', async () => {
    const bytes = await deckWith([
      external('rIdShare', 'image', '\\\\placeholder-host\\share\\Beacon.png'),
      external('rIdShareUrl', 'image', 'file://placeholder-host/share/Other.png'),
      external('rIdWeb', 'image', 'http://placeholder.invalid/beacon.png'),
      external('rIdLocal', 'image', 'file:///Users/placeholder/Pictures/Logo.png'),
      external('rIdBeside', 'video', 'Beside%20clip.mp4'),
      external('rIdClick', 'hyperlink', 'https://example.com/placeholder'),
    ]);
    await importDeck(bytes);
    expect(handed).toHaveLength(1);
    const rels = handed[0]?.rels ?? '';
    expect(rels).not.toContain('placeholder-host');
    expect(rels).not.toContain('placeholder.invalid');
    expect(rels.match(new RegExp(`Target="${NO_FILE}"`, 'gu'))).toHaveLength(4);
    expect(rels).toContain('Target="file:///Users/placeholder/Pictures/Logo.png"');
    expect(rels).toContain('Target="Beside%20clip.mp4"');
    expect(rels).not.toContain('example.com');
  });

  it('is handed over exactly as it is when it has no such link', async () => {
    const bytes = await deckWith([
      external('rIdLocal', 'image', 'file:///Users/placeholder/Pictures/Logo.png'),
      external('rIdClick', 'hyperlink', 'file:///Users/placeholder/Notes.html'),
    ]);
    await importDeck(bytes);
    expect(handed).toEqual([
      expect.objectContaining({ sha256: createHash('sha256').update(bytes).digest('hex') }),
    ]);
  });
});
