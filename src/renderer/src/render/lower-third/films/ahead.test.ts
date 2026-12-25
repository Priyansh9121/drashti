import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { filmsAhead, holdFilm, SMALL_FIRST } from './ahead';
import type { Film } from './film';
import { FILMS } from './films';
import type { FilmDrawn, takeFilmStage } from './stage';

const ids = Object.keys(FILMS);

/** Stages that say 'waiting' so often for each film: what was drawn on them, and how many are taken now. */
function stages(waits: number) {
  const drawn: string[] = [];
  let taken = 0;
  const take: typeof takeFilmStage = () => {
    const asked = new Map<Film, number>();
    taken++;
    return {
      draw(film): FilmDrawn {
        const times = (asked.get(film) ?? 0) + 1;
        asked.set(film, times);
        if (times <= waits) return 'waiting';
        drawn.push(ids.find((id) => FILMS[id] === film) ?? '');
        return 'drawn';
      },
      leave() {
        taken--;
      },
    };
  };
  return { drawn, take, taken: () => taken };
}

describe('the films drawn once before one is wanted', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('draws each once, first those that a saved lower third has', () => {
    const { drawn, take } = stages(2);
    const ahead = filmsAhead(['band', 'lt30-LG-05'], take);
    expect(ahead.chip).toBe(true);
    let turns = 1;
    while (ahead.turn() === 'more') turns++;
    expect(drawn[0]).toBe('LG-05');
    expect([...drawn].sort()).toEqual([...ids].sort());
    // One thing a turn: two waits and a drawing each.
    expect(turns).toBe(ids.length * 3);
  });

  it('gives its stage back when the show moves, and goes on where it was', () => {
    const { drawn, take, taken } = stages(0);
    const ahead = filmsAhead([], take);
    ahead.turn();
    ahead.turn();
    expect(taken()).toBe(1);
    ahead.rest?.();
    expect(taken()).toBe(0);
    while (ahead.turn() === 'more');
    ahead.rest?.();
    expect(drawn).toEqual(SMALL_FIRST);
    expect(taken()).toBe(0);
  });

  it('has none to draw where the graphics chip draws none', () => {
    expect(filmsAhead([], () => null).turn()).toBe('none');
  });

  it('knows of each how long it takes, and draws the small ones first', () => {
    expect([...SMALL_FIRST].sort()).toEqual([...ids].sort());
    const { drawn, take } = stages(0);
    const ahead = filmsAhead(['lt30-CL-05', 'lt30-CL-03'], take);
    while (ahead.turn() === 'more');
    expect(drawn.slice(0, 3)).toEqual(['CL-03', 'CL-05', SMALL_FIRST[1]]);
  });
});

describe('the film that is about to be wanted', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', {
      documentElement: { dataset: {} },
      createElement: () => ({ getContext: () => null }),
      querySelector: () => null,
      // A video plays.
      querySelectorAll: () => [{ paused: false, ended: false }],
    });
    vi.stubGlobal('requestIdleCallback', (run: () => void) => setTimeout(run, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('is drawn at once beside a video, and its stage is held until it is let go', async () => {
    const { drawn, take, taken } = stages(2);
    const letGo = holdFilm('lt30-CL-05', take);
    await vi.advanceTimersByTimeAsync(200);
    expect(drawn).toEqual(['CL-05']);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(drawn).toEqual(['CL-05']);
    expect(taken()).toBe(1);
    letGo();
    expect(taken()).toBe(0);
  });

  it('takes no stage for a lower third that needs none', () => {
    const { take, taken } = stages(0);
    for (const style of [null, 'band', 'lt30-MX-01']) holdFilm(style, take)();
    holdFilm('lt30-MX-01', take);
    expect(taken()).toBe(0);
  });
});
