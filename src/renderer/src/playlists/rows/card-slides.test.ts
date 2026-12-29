import { beforeEach, describe, expect, it } from 'vitest';
import type { RenderSlide } from '../../../../shared/slides/model';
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
/** Answers held on their way until let go (F5's NIT 3); null: each answer comes at once. */
let held: (() => void)[] | null = null;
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
      // Main reads them as it is asked (pinned by main/playlists/first-slides-ipc.test.ts).
      const found = Object.fromEntries(ids.map((id) => [id, first(id)]));
      if (held === null) return Promise.resolve(found);
      const waiting = held;
      return new Promise<typeof found>((resolve) => {
        waiting.push(() => {
          resolve(found);
        });
      });
    },
  },
};

/** Every answer asked for taken in (each is its own IPC answer). */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
/** The answers held on their way, let go. */
async function letGo(): Promise<void> {
  const waiting = held ?? [];
  held = null;
  for (const go of waiting) go();
  await settle();
}
const shown = () => useCardSlides.getState().slides;

beforeEach(async () => {
  (globalThis as { window?: unknown }).window = { drashti: fake };
  version = {};
  held = null;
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

describe('an answer on its way (F5’s NIT 3)', () => {
  it('is not asked for again by a change that names its card, and is taken when it comes', async () => {
    held = [];
    wantSlides(['A', 'B', 'C', 'E']);
    expect(asks).toEqual([['E']]);
    heard?.('presentations', ['E']);
    heard?.('presentations');
    expect(asks, 'E not asked twice at once').toEqual([['E'], ['A', 'B', 'C']]);
    await letGo();
    expect(shown()['E']).toEqual(first('E'));
  });

  it('is dropped when it comes for a card no longer shown', async () => {
    held = [];
    wantSlides(['A', 'B', 'C', 'F']);
    expect(asks).toEqual([['F']]);
    wantSlides(['A']);
    await letGo();
    expect(Object.keys(shown())).toEqual(['A']);
  });

  it('is taken for a card shown again while it was on its way, asked for once', async () => {
    held = [];
    wantSlides(['A', 'F']);
    wantSlides(['A']);
    wantSlides(['A', 'F']);
    expect(asks).toEqual([['F']]);
    await letGo();
    expect(Object.keys(shown()).sort()).toEqual(['A', 'F']);
    expect(shown()['F']).toEqual(first('F'));
  });
});

describe('a long playlist (alpha.33)', () => {
  // More than 500 in one request are refused (main/playlists/playlist-ipc.ts), and every card had its icon alone.
  const LONG = Array.from({ length: 1200 }, (_, n) => `L${String(n)}`);

  it('has every card’s picture, main never asked to read more than a few in one request', async () => {
    wantSlides(LONG);
    for (let n = 0; n < 1200 && Object.keys(shown()).length < LONG.length; n++) await settle();
    expect(Object.keys(shown())).toHaveLength(1200);
    expect(shown()['L1199']).toEqual(first('L1199'));
    expect(Math.max(...asks.map((ids) => ids.length))).toBeLessThanOrEqual(10);
    expect(new Set(asks.flat()).size, 'each asked for once').toBe(asks.flat().length);
  });

  it('left for another playlist, asks for no more of its own, and for all that are left once it is open again', async () => {
    held = [];
    wantSlides(LONG);
    wantSlides(['A', 'Z']);
    await letGo();
    expect(asks.flat().filter((id) => id.startsWith('L')).length).toBe(10);
    expect(Object.keys(shown()).sort()).toEqual(['A', 'Z']);
    wantSlides(LONG.slice(0, 30));
    for (let n = 0; n < 10; n++) await settle();
    expect(Object.keys(shown())).toHaveLength(30);
  });
});
