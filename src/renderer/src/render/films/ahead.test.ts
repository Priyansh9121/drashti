import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { filmsAhead } from './ahead';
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
    expect(drawn).toEqual(ids);
    expect(taken()).toBe(0);
  });

  it('has none to draw where the graphics chip draws none', () => {
    expect(filmsAhead([], () => null).turn()).toBe('none');
  });
});
