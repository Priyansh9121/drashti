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
const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  // And shown, in the turn after the last answer's.
  await new Promise((resolve) => setTimeout(resolve, 0));
};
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

/*
 * F2 (alpha.27): the docs a playlist's rows asked for are let go when it closes or another opens (useWantDocs lets go
 * of what it held), so the store keeps what is shown, never every presentation of every playlist opened since Drashti
 * started, and a change that names none reads again only those. A doc another list still holds, or one asked for again
 * in the same turn (a row added: the rows ask for the new set as they let go of the old), stays as it was, unread.
 */
describe('the docs of a playlist no longer open, let go (F2)', () => {
  const held = () => Object.keys(useDocs.getState().docs).sort();

  it('lets go of a closed playlist’s docs: a change that names none reads only those still shown', async () => {
    readable = new Set([...readable, 'C', 'D']);
    const first = wantDocs(['C']);
    await settle();
    expect(useDocs.getState().docs['C']?.id).toBe('C');
    // Another playlist opened: its rows let go of the first's and ask for its own.
    first();
    const second = wantDocs(['D']);
    await settle();
    expect(held()).toEqual(['A', 'B', 'D', REPEAT].sort());
    reads = [];
    await change();
    expect(sortedReads()).toEqual(['A', 'B', 'D', REPEAT].sort());
    // The first opened again: read again, as when it first opened.
    second();
    const again = wantDocs(['C']);
    await settle();
    expect(useDocs.getState().docs['C']?.id).toBe('C');
    expect(held()).toEqual(['A', 'B', 'C', REPEAT].sort());
    again();
  });

  it('keeps, unread, a doc asked for again in the same turn, and one another list still holds', async () => {
    readable = new Set([...readable, 'C', 'D', 'E']);
    const rows = wantDocs(['C', 'D']);
    const other = wantDocs(['D']);
    const also = wantDocs(['D']);
    await settle();
    const before = useDocs.getState().docs;
    reads = [];
    // A row added to the open playlist: the new set asked for as the old one is let go.
    rows();
    const more = wantDocs(['C', 'E']);
    await settle();
    expect(reads).toEqual(['E']);
    const after = useDocs.getState().docs;
    expect(after['C']).toBe(before['C']);
    expect(after['D'], 'other lists still hold it').toBe(before['D']);
    // Let go twice is let go once: the other holder keeps it.
    other();
    other();
    await settle();
    expect(useDocs.getState().docs['D']).toBe(before['D']);
    also();
    more();
    await settle();
    expect(held()).toEqual(['A', 'B', REPEAT].sort());
  });
});
