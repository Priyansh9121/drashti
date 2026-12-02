import { beforeEach, describe, expect, it } from 'vitest';
import type { RenderSlide } from '../../../shared/model';
import { useCardSlides, wantSlides } from './card-slides';

/*
 * F5 (alpha.27): the cards' pictures, each presentation's first slide. A library change used to empty them all and ask
 * for none again, so every card showed its kind's icon until the playlist's items changed (each import tick, a rename,
 * words edited). Now a change asks again for the cards it names, or for every card when it names none. The picture
 * shown stays until its answer comes, and one that comes back the same stays the very same. Only the open playlist's
 * cards are kept. The main process is stood in for by a fake. Placeholder ids.
 */

type Heard = (what: string, ids?: readonly string[]) => void;
let heard: Heard | null = null;
let asks: string[][] = [];
/** Each presentation's first slide as it is now: a change to one is a new background. */
let version: Record<string, number> = {};
const first = (id: string): RenderSlide => ({
  id: `${id}-first`,
  width: 1920,
  height: 1080,
  background: `#0000${String(10 + (version[id] ?? 0))}`,
  elements: [],
});
const fake = {
  library: {
    onChanged: (listener: Heard) => {
      heard = listener;
      return () => undefined;
    },
  },
  playlists: {
    firstSlides: (ids: string[]) => {
      asks.push([...ids].sort());
      return Promise.resolve(Object.fromEntries(ids.map((id) => [id, first(id)])));
    },
  },
};

/** Every answer asked for taken in (each is its own IPC answer). */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const shown = () => useCardSlides.getState().slides;

beforeEach(async () => {
  (globalThis as { window?: unknown }).window = { drashti: fake };
  version = {};
  useCardSlides.setState({ slides: {} });
  wantSlides(['A', 'B', 'C']);
  await settle();
  asks = [];
});

describe('the cards’ pictures through a library change (F5)', () => {
  it('keeps every card’s picture, asking again only for those the change names', async () => {
    const before = shown();
    expect(Object.keys(before).sort()).toEqual(['A', 'B', 'C']);
    version = { B: 1 };
    heard?.('presentations', ['B', 'placeholder-elsewhere']);
    expect(shown()['B'], 'shown until its answer comes').toBe(before['B']);
    await settle();
    expect(asks).toEqual([['B']]);
    expect(shown()['A']).toBe(before['A']);
    expect(shown()['C']).toBe(before['C']);
    expect(shown()['B']).toEqual(first('B'));
    expect(shown()['B']).not.toEqual(before['B']);
  });

  it('asks again for every card at a change that names none, keeping each that came back the same', async () => {
    const before = shown();
    heard?.('presentations');
    expect(shown()).toBe(before);
    await settle();
    expect(asks).toEqual([['A', 'B', 'C']]);
    expect(shown()).toBe(before);
  });

  it('keeps only the open playlist’s cards, and asks nothing for a change naming none of them', async () => {
    wantSlides(['C', 'D']);
    await settle();
    expect(asks).toEqual([['D']]);
    expect(Object.keys(shown()).sort()).toEqual(['C', 'D']);
    asks = [];
    heard?.('presentations', ['A']);
    heard?.('playlists');
    await settle();
    expect(asks).toEqual([]);
  });
});
