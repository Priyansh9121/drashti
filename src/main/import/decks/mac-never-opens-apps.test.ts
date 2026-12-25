import type * as ChildProcess from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PicturesResult } from '../../../shared/slides/pictures';
import { openDatabase } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import type * as HelperPaths from '../../system/helper-paths';
import type * as Converters from './deck-converters';
import type * as Bake from '../deck/keynote/bake';
import { MediaStore } from '../media/media-store';
import { runImport } from '../work/pipeline';
import { compoundFile } from '../testing/compound-file';
import { makeTestPptx } from '../testing/make-pptx';
import { makeZip } from '../testing/zip-writer';

/*
 * alpha.28 (the owner: "Never open them"; the lead, 10 Dec ~21:30: the Mac's app routes are removed, with no fallback): on
 * a Mac no import ever starts PowerPoint or Keynote, for a deck's movie or for its pictures, even when macOS's Quick
 * Look cannot draw the file or is not offered. Every runner plays a Mac here, with both apps installed.
 */

/** Every system helper started, by path: none is on any computer here, so none runs. */
const spawned = vi.hoisted(() => [] as string[]);
vi.mock('node:child_process', async (original) => {
  const actual = await original<typeof ChildProcess>();
  return {
    ...actual,
    spawn: (command: string, args: readonly string[], options: ChildProcess.SpawnOptions) => {
      spawned.push(command);
      return actual.spawn(command, args, options);
    },
  };
});
vi.mock('../../system/helper-paths', async (original) => ({
  ...(await original<typeof HelperPaths>()),
  SYSTEM_HELPERS: new Proxy({}, { get: (_target, key) => `/drashti-placeholder-nowhere/${String(key)}` }),
}));
const asked = vi.hoisted(() => [] as string[]);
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
    convertToPdf: (app: Converters.Converter) => {
      asked.push(`${app}: pictures`);
      return Promise.resolve({ ok: false, message: 'Placeholder: asked', reason: 'asked' });
    },
  };
});
vi.mock('../deck/keynote/bake', async (original) => ({
  ...(await original<typeof Bake>()),
  bakeDeck: (baker: string) => {
    asked.push(`${baker}: movie`);
    return Promise.reject(new Error('Placeholder: asked for a movie'));
  },
}));

const roots: string[] = [];
afterEach(() => {
  spawned.length = 0;
  asked.length = 0;
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const quickLookFails = (): Promise<PicturesResult> =>
  Promise.resolve({ ok: false, message: 'macOS could not draw this file’s slides (placeholder).' });

async function importDeck(name: string, data: Buffer, quickLook: boolean) {
  const root = mkdtempSync(join(tmpdir(), 'drashti-mac-no-apps-'));
  roots.push(root);
  const db = openDatabase(join(root, 'drashti.sqlite'));
  try {
    const deck = join(root, name);
    writeFileSync(deck, data);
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
      ...(quickLook ? { quickLookPictures: quickLookFails } : {}),
    });
    return new ImportRepo(db).report(run.id)?.items[0];
  } finally {
    db.close();
  }
}

const decks: [string, () => Buffer][] = [
  ['Placeholder deck.ppt', () => compoundFile('PowerPoint Document')],
  ['Placeholder Keynote.key', () => makeZip([{ name: 'Index/Document.iwa', data: Buffer.alloc(16) }])],
  [
    'Placeholder moving deck.pptx',
    () =>
      makeTestPptx([{ color: '203040', text: 'Placeholder moving words', animated: true, wordByWord: true }]),
  ],
];

describe('on a Mac, no import starts PowerPoint or Keynote', () => {
  for (const quickLook of [true, false])
    for (const [name, data] of decks)
      it(`${name}, with Quick Look ${quickLook ? 'failing' : 'not offered'}`, async () => {
        const item = await importDeck(name, data(), quickLook);
        expect(asked).toEqual([]);
        expect(spawned.filter((command) => /\/(open|osascript)$|PowerPoint|Keynote/u.test(command))).toEqual(
          [],
        );
        expect(item?.outcome).toBeDefined();
      });

  it('says plainly what macOS could not draw, when Quick Look fails on a .ppt', async () => {
    const item = await importDeck('Placeholder deck.ppt', compoundFile('PowerPoint Document'), true);
    expect(item).toMatchObject({
      outcome: 'failed',
      message: 'macOS could not draw this file’s slides (placeholder).',
    });
  });
});
