import { beforeEach, describe, expect, it } from 'vitest';
import type { PresentationDoc } from '../../../shared/library';
import { repeatPresentationId } from '../../../shared/repeat';
import { useDocs, wantDocs } from './docs-store';

/*
 * F1 (alpha.27): a library change that names its presentations (an import's write, a rename, words edited) reads again
 * only those of the open playlist's presentations, where every change read every one of them again (every 2 s during
 * an import: a long kirtan is tens of milliseconds of the main process each time). A change that names none (media, a
 * book, an import's write that changed media other presentations show) still reads every one, so none shows stale
 * media. The main process is stood in for by a fake. Placeholder ids.
 */

type Heard = (what: string, ids?: readonly string[]) => void;

const deck = (id: string): PresentationDoc => ({
  id,
  name: `Placeholder ${id}`,
  width: 1920,
  height: 1080,
  groups: [],
  arrangements: [],
  selectedArrangementId: null,
  transition: null,
  loop: false,
  kirtan: null,
  source: null,
});

const REPEAT = repeatPresentationId('placeholder-playlist');
let heard: Heard | null = null;
let readable = new Set<string>();
let reads: string[] = [];
const fake = {
  library: {
    onChanged: (listener: Heard) => {
      heard = listener;
      return () => undefined;
    },
    getPresentation: (id: string) => {
      reads.push(id);
      return Promise.resolve(readable.has(id) ? deck(id) : null);
    },
  },
  playlists: { onChanged: () => () => undefined },
};

/** Every read asked for answered (each is its own IPC answer). */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const change = async (ids?: readonly string[]) => {
  heard?.('presentations', ids);
  await settle();
};
const sortedReads = () => [...reads].sort();

beforeEach(async () => {
  (globalThis as { window?: unknown }).window = { drashti: fake };
  readable = new Set(['A', 'B', REPEAT]);
  useDocs.setState({ docs: {} });
  wantDocs(['A', 'B', REPEAT]);
  await settle();
  reads = [];
});

describe('the open playlist’s presentations, read again as a library change names them (F1)', () => {
  it('reads again only the presentations a change names, and the Repeat Slides steps made from others', async () => {
    await change(['B']);
    expect(sortedReads()).toEqual(['B', REPEAT]);
    await change([]);
    expect(sortedReads(), 'a change naming none of them').toEqual(['B', REPEAT, REPEAT]);
  });

  it('reads every one again when a change cannot name them (media, a book, an import’s write that changed media)', async () => {
    await change();
    expect(sortedReads()).toEqual(['A', 'B', REPEAT]);
  });

  it('tries again one that could not be read, whatever the change names', async () => {
    wantDocs(['gone']);
    await settle();
    expect(useDocs.getState().docs['gone']).toBeNull();
    reads = [];
    readable.add('gone');
    await change(['B']);
    expect(sortedReads()).toEqual(['B', 'gone', REPEAT]);
    expect(useDocs.getState().docs['gone']?.id).toBe('gone');
  });
});
