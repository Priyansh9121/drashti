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
/** How often the presentations known have changed: each time every slide after a new one has another number. */
let changes = 0;
/** How many slides' rows came to be drawn in each change of the store. */
let drawnAt: number[] = [];
const slidesDrawn = ({ docs, coming }: ReturnType<typeof useDocs.getState>) =>
  Object.entries(docs).reduce(
    (n, [id, doc]) =>
      coming.has(id) ? n : n + (doc?.groups.reduce((all, g) => all + g.slides.length, 0) ?? 0),
    0,
  );
/** The clock the store reads: drawing a change takes `aTurn` ms, and `aSlide` more for each slide it draws. */
let clock = 1;
let aTurn = 0;
let aSlide = 0;
let unsubscribe: () => void = () => undefined;

beforeEach(() => {
  vi.useFakeTimers();
  (globalThis as { window?: unknown }).window = { drashti: fake };
  useDocs.setState({ docs: {}, coming: new Set() });
  changes = 0;
  drawnAt = [];
  // As on the lead's Mac: about 10 ms a turn, whatever it draws, and 1.7 for each slide.
  [clock, aTurn, aSlide] = [1, 10, 1.7];
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  unsubscribe = useDocs.subscribe((now, was) => {
    if (now.docs !== was.docs) changes += 1;
    const drawn = slidesDrawn(now) - slidesDrawn(was);
    drawnAt.push(drawn);
    clock += aTurn + aSlide * Math.max(0, drawn);
  });
});
afterEach(async () => {
  unsubscribe();
  for (const id of [...waiting.keys()]) await answer(id);
  release();
  await vi.advanceTimersByTimeAsync(200);
  vi.restoreAllMocks();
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

  // A press waits for the news of the one before it, and that news stood behind these answers: drawn as the last of a
  // hundred came, 0.15 s of it, the press waited for all of that too (up to 0.33 s to the hall).
  it('draws them in a turn after the last answer’s, behind whatever this window was told meanwhile', async () => {
    release = wantDocs(['A', 'B']);
    const heardThen: string[][] = [];
    waiting.get('A')?.(deck('A', 5));
    waiting.get('B')?.(deck('B', 5));
    // Told after the answers came and before they were read: the news of a press.
    setTimeout(() => heardThen.push(shown()));
    await vi.advanceTimersByTimeAsync(0);
    expect(heardThen, 'the slides were drawn before the news was heard').toEqual([[]]);
    expect(shown()).toEqual(['A', 'B']);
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
    await vi.runAllTimersAsync();
    drawnAt = [];
    await allCome();
    expect(shown()).toHaveLength(300);
    expect(changes, 'the list drawn again as 100 presentations came back').toBeLessThanOrEqual(2);
    // Every number below them changes in that draw: their own slides come in the turns after it.
    expect(drawnAt[0], 'slides drawn with the numbers of 300 presentations').toBe(0);
    await vi.runAllTimersAsync();
    expect(slidesDrawn(useDocs.getState())).toBe(6000);
  });

  // Their 2,000 slides drawn in that one change held the window for 2.8 s: a press of Next waited for all of them.
  it('never draws more than about a screenful of slides in one change, however many come', async () => {
    release = wantDocs(LONG);
    await allCome();
    expect(shown()).toHaveLength(300);
    await vi.runAllTimersAsync();
    expect(slidesDrawn(useDocs.getState())).toBe(6000);
    expect(Math.max(...drawnAt), 'slides drawn at once').toBeLessThanOrEqual(40);
  });

  // Each turn costs the window the same again: a hundred small ones took 10 s where a few larger ones do.
  it('draws more in a turn where they are light, and never so many that one takes much longer than 40 ms', async () => {
    [aTurn, aSlide] = [10, 0.25];
    release = wantDocs(LONG);
    await allCome();
    await vi.runAllTimersAsync();
    expect(slidesDrawn(useDocs.getState())).toBe(6000);
    expect(drawnAt.length, 'turns for 6,000 light slides').toBeLessThan(90);
    expect(Math.max(...drawnAt), 'slides drawn at once').toBeLessThanOrEqual(160);
    expect(Math.max(...drawnAt) * aSlide + aTurn, 'ms of the longest turn').toBeLessThanOrEqual(50);
  });

  it('draws the first of them at once, in the list’s order, and one that goes meanwhile is no longer awaited', async () => {
    release = wantDocs(LONG);
    await allCome();
    const { docs, coming } = useDocs.getState();
    const drawn = Object.keys(docs).filter((id) => !coming.has(id));
    expect(drawn.slice(0, 3)).toEqual(['D0', 'D1', 'D2']);
    expect(Math.max(...drawn.map((id) => LONG.indexOf(id)))).toBe(drawn.length - 1);
    const fewer = wantDocs(LONG.slice(0, 10));
    release();
    release = fewer;
    await vi.runAllTimersAsync();
    expect(shown()).toHaveLength(10);
    expect(useDocs.getState().coming.size).toBe(0);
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
