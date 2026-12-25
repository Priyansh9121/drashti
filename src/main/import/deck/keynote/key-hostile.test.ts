import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PicturesResult } from '../../../../shared/slides/pictures';
import { picturesPresentation } from '../../pictures/pictures';
import {
  iwaObjectBytes,
  iwaPart,
  type KeyObject,
  makeTestKey,
  pb,
  type Pb,
  ref,
} from '../../testing/make-key';
import { withKeyBuilds } from './key-builds';
import { keyDeckOf, KeyReadError, readKeyDeck } from './key-deck';

/*
 * alpha.28 security review (a28-security): a Keynote file is read by Drashti itself in the import worker (#8), and a
 * paired phone may send one. The reader is one synchronous run there, which Cancel cannot stop, so what a hostile
 * document can make it do is bounded: a slide node or a video named many times is read once, a soundtrack plays 50
 * songs at most, a slide's notes are read to 32 KiB, and a document that holds more than any deck does is not read on
 * (it comes in as its pictures). Before: 6 KB of document (1,000 names of one node, 100 of one video and 100 builds)
 * took 7 s and gave 100,001 videos; it grows to days. The copies its builds are drawn from also keep the 2 GB the show
 * keeps free.
 */

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

function folder(): string {
  const root = mkdtempSync(join(tmpdir(), 'drashti-key-hostile-'));
  roots.push(root);
  return root;
}

/** A document's parts, as a .key's zip holds them, from its objects and its files' names. */
function parts(objects: KeyObject[], files: Record<number, string> = {}): Map<string, Buffer> {
  const metadata = iwaObjectBytes([
    {
      id: 900_000,
      type: 11006,
      message: pb(
        Object.entries(files).map(([id, name]): [number, Pb] => [
          4,
          pb([
            [1, Number(id)],
            [3, name],
          ]),
        ]),
      ),
    },
  ]);
  return new Map([
    ['Index/Document.iwa', iwaPart(iwaObjectBytes(objects))],
    ['Index/Metadata.iwa', iwaPart(metadata)],
  ]);
}

const ids = {
  show: 2,
  node: 3,
  slide: 4,
  note: 5,
  storage: 6,
  movie: 7,
  build: 8,
  track: 9,
  song: 100,
} as const;
const refs = (field: number, id: number, times: number): [number, Pb][] =>
  Array.from({ length: times }, (): [number, Pb] => [field, ref(id)]);

/** A one-slide document: its slide list, its slide's own fields, and the objects beside them. */
function document(options: {
  nodes?: number;
  slide?: [number, Pb][];
  more?: KeyObject[];
  track?: [number, Pb][];
}): Map<string, Buffer> {
  return parts(
    [
      { id: 1, type: 1, message: pb([[2, ref(ids.show)]]) },
      {
        id: ids.show,
        type: 2,
        message: pb([
          [3, pb(refs(2, ids.node, options.nodes ?? 1))],
          [17, options.track ? ref(ids.track) : undefined],
        ]),
      },
      { id: ids.node, type: 4, message: pb([[2, ref(ids.slide)]]) },
      { id: ids.slide, type: 5, message: pb(options.slide ?? []) },
      { id: ids.movie, type: 3007, message: pb([[14, ref(ids.song)]]) },
      ...(options.track ? [{ id: ids.track, type: 21, message: pb(options.track) }] : []),
      ...(options.more ?? []),
    ],
    { [ids.song]: 'song-100.m4a' },
  );
}

describe('a hostile Keynote document (alpha.28 security review)', () => {
  it('reads a slide its show names many times once', () => {
    const deck = keyDeckOf(document({ nodes: 1000 }));
    expect(deck.slides).toHaveLength(1);
    expect(deck.nodes).toEqual([ids.node]);
  });

  it('reads a video its slide names many times once', () => {
    const deck = keyDeckOf(document({ slide: refs(42, ids.movie, 500) }));
    expect(deck.slides[0]?.deck?.media.map((m) => m.part)).toEqual(['Data/song-100.m4a']);
  });

  it('plays 50 songs of a soundtrack at most', () => {
    const deck = keyDeckOf(document({ track: [[2, 1], ...refs(3, ids.song, 1000)] }));
    expect(deck.soundtrack?.parts).toHaveLength(50);
    expect(deck.soundtrack?.loop).toBe(true);
  });

  it('reads a slide’s notes to 32 KiB: words past it are not read', () => {
    const notes = (text: string): KeyObject[] => [
      { id: ids.note, type: 6, message: pb([[1, ref(ids.storage)]]) },
      { id: ids.storage, type: 7, message: pb([[3, text]]) },
    ];
    const read = (text: string) =>
      keyDeckOf(document({ slide: [[27, ref(ids.note)]], more: notes(text) })).slides[0]?.notes;
    // Keynote's own marks are left out of the words, as before.
    expect(read(`${'\u0001'.repeat(1000)}Placeholder notes`)).toBe('Placeholder notes');
    expect(read(`${'\u0001'.repeat(32 * 1024)}Placeholder notes`)).toBe('');
  });

  it('reads no further a document that holds more than any deck does: it comes in as its pictures', () => {
    const many = document({
      slide: refs(2, ids.build, 250_000),
      more: [{ id: ids.build, type: 8, message: pb([]) }],
    });
    const started = Date.now();
    expect(() => keyDeckOf(many)).toThrow(KeyReadError);
    expect(() => keyDeckOf(many)).toThrow(/more than a Keynote deck holds/u);
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it('still reads a large ordinary deck whole', async () => {
    const file = join(folder(), 'Placeholder deck.key');
    writeFileSync(
      file,
      makeTestKey({
        slides: Array.from({ length: 400 }, () => ({
          notes: 'Placeholder notes',
          shapes: 3,
          builds: [
            { shape: 0, type: 'BuildIn', effect: 'apple:dissolve', duration: 1 },
            { shape: 1, type: 'BuildIn', effect: 'apple:appear', duration: 0.5 },
            { shape: 2, type: 'BuildOut', effect: 'apple:dissolve', duration: 0.5 },
          ],
        })),
      }),
    );
    const deck = await readKeyDeck(file);
    expect(deck.slides).toHaveLength(400);
    expect(deck.slides.every((s) => s.notes === 'Placeholder notes')).toBe(true);
    expect(deck.builds.every((b) => b?.chunks.length === 3)).toBe(true);
  });
});

describe('the copies a Keynote slide’s builds are drawn from (alpha.28 security review)', () => {
  it('are not made when the disk has no room for one beside the 2 GB the show keeps free', async () => {
    const dir = folder();
    const file = join(dir, 'Placeholder deck.key');
    writeFileSync(
      file,
      makeTestKey({
        slides: [
          {
            shapes: 1,
            builds: [{ shape: 0, type: 'BuildIn', effect: 'apple:dissolve', duration: 1 }],
          },
        ],
      }),
    );
    const deck = await readKeyDeck(file);
    const parsed = picturesPresentation(
      'Placeholder deck.key',
      { width: 1920, height: 1080, pages: [{ index: 0, file: join(dir, 'page-1.png'), notes: '' }] },
      null,
    );
    const look = vi.fn((): Promise<PicturesResult> => Promise.resolve({ ok: false, message: 'Placeholder' }));
    const work = join(dir, 'key-builds');
    const issues = await withKeyBuilds(
      parsed,
      deck,
      file,
      (place) => place,
      look,
      work,
      undefined,
      () => 0,
    );
    expect(look).not.toHaveBeenCalled();
    expect(readdirSync(work)).toEqual([]);
    expect(issues.map((i) => i.code)).toEqual(['key-builds-not-drawn']);
  });
});
