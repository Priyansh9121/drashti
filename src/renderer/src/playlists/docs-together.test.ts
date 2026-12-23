import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PresentationDoc } from '../../../shared/library';
import { readDocAgain, useDocs, wantDocs } from './docs-store';

/*
 * alpha.31: a playlist's presentations come one by one from the main process, and are shown together, so a long
 * playlist's list is drawn a few times as it opens, not once for each. The main process is a fake whose answers come
 * when the test says. Placeholder ids.
 */

const deck = (id: string, slides: number): PresentationDoc =>
  ({
    id,
    name: `Placeholder ${id}`,
    width: 1920,
    height: 1080,
    groups: [{ id: `${id}-g`, name: '', color: null, slides: Array.from({ length: slides }, () => ({})) }],
    arrangements: [],
    selectedArrangementId: null,
    transition: null,
    loop: false,
    kirtan: null,
    source: null,
  }) as unknown as PresentationDoc;

const waiting = new Map<string, (doc: PresentationDoc) => void>();
let heard: ((what: string, ids?: readonly string[]) => void) | undefined;
const fake = {
  library: {
    onChanged: (then: typeof heard) => {
      heard = then;
      return () => undefined;
    },
    getPresentation: (id: string) =>
      new Promise<PresentationDoc>((resolve) => {
        waiting.set(id, resolve);
      }),
  },
  playlists: { onChanged: () => () => undefined },
};

const answer = async (id: string, slides = 5) => {
  waiting.get(id)?.(deck(id, slides));
  waiting.delete(id);
  await vi.advanceTimersByTimeAsync(0);
};
const shown = () => Object.keys(useDocs.getState().docs).sort();
let release: () => void = () => undefined;
let changes = 0;
let unsubscribe: () => void = () => undefined;

beforeEach(() => {
  vi.useFakeTimers();
  (globalThis as { window?: unknown }).window = { drashti: fake };
  useDocs.setState({ docs: {} });
  changes = 0;
  unsubscribe = useDocs.subscribe(() => {
    changes += 1;
  });
});
afterEach(async () => {
  unsubscribe();
  for (const id of [...waiting.keys()]) await answer(id);
  release();
  await vi.advanceTimersByTimeAsync(200);
  vi.useRealTimers();
});

describe('a playlist’s presentations, shown together as they come', () => {
  it('shows them in one change once the last has come, asked for in the list’s order', async () => {
    release = wantDocs(['C', 'A', 'B']);
    expect([...waiting.keys()]).toEqual(['C', 'A', 'B']);
    await answer('C');
    await answer('A');
    expect(shown()).toEqual([]);
    await answer('B');
    expect(shown()).toEqual(['A', 'B', 'C']);
    expect(changes).toBe(1);
  });

  it('shows a screenful as soon as it has come', async () => {
    release = wantDocs(['A', 'B', 'C']);
    await answer('A', 15);
    expect(shown()).toEqual([]);
    await answer('B', 25);
    expect(shown()).toEqual(['A', 'B']);
  });

  // Each change draws the whole list again, every number under the new slides changed with them. Forty slides at a time,
  // a hundred presentations put back into a playlist of three hundred drew it fifty times: seconds with no answer.
  const LONG = Array.from({ length: 300 }, (_, i) => `D${String(i)}`);
  const allCome = async () => {
    for (const id of [...waiting.keys()]) await answer(id, 20);
  };

  it('draws a long playlist a few times as it opens, not once a screenful', async () => {
    release = wantDocs(LONG);
    await allCome();
    expect(shown()).toHaveLength(300);
    expect(changes, 'the list drawn again as 300 presentations came').toBeLessThanOrEqual(9);
  });

  it('draws a long playlist a few times as a hundred of its rows are put back, not once a screenful', async () => {
    release = wantDocs(LONG);
    await allCome();
    const short = wantDocs(LONG.filter((_, i) => i < 50 || i >= 150));
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(shown()).toHaveLength(200);
    changes = 0;
    release = wantDocs(LONG);
    short();
    await allCome();
    expect(shown()).toHaveLength(300);
    expect(changes, 'the list drawn again as 100 presentations came back').toBeLessThanOrEqual(2);
  });

  it('never keeps one waiting longer than 100 ms for another', async () => {
    release = wantDocs(['A', 'B']);
    await answer('A');
    await vi.advanceTimersByTimeAsync(99);
    expect(shown()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(shown()).toEqual(['A']);
  });

  it('reads one again that a change names while it waits to be shown', async () => {
    release = wantDocs(['A', 'B']);
    await answer('A');
    heard?.('presentations', ['A']);
    expect([...waiting.keys()]).toEqual(['B', 'A']);
  });

  it('shows one read again (Try again) at once, whatever else is awaited', async () => {
    release = wantDocs(['A', 'B']);
    const again = readDocAgain('C');
    await answer('C');
    await again;
    expect(shown()).toEqual(['C']);
  });
});
