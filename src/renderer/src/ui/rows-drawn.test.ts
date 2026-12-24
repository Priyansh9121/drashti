import { describe, expect, it } from 'vitest';
import {
  A_TURN,
  AT_ONCE,
  nextTurn,
  NONE_COMING,
  placesFor,
  rowsComing,
  rowsDrawn,
  type RowsDrawn,
} from './rows-drawn';

/*
 * alpha.31: a long list draws more than a screenful at once and the rest a few rows a turn (useRowsDrawn). Placeholder
 * list names.
 */

const opened = (which: string): RowsDrawn => ({ which, drawn: AT_ONCE });
const drawnOf = (at: RowsDrawn, count: number) => Math.min(at.drawn, count);

describe('how many of a long list’s rows are drawn', () => {
  it('draws a short list whole, and a long one a screenful, then a few more each turn until all are', () => {
    expect(drawnOf(rowsDrawn(opened('a'), 'a', 10, -1), 10)).toBe(10);
    let at = rowsDrawn(opened('a'), 'a', 300, -1);
    const seen = [drawnOf(at, 300)];
    while (at.drawn < 300) {
      at = rowsDrawn({ which: 'a', drawn: at.drawn + A_TURN }, 'a', 300, -1);
      seen.push(drawnOf(at, 300));
    }
    expect(seen.slice(0, 3)).toEqual([30, 50, 70]);
    expect(seen.at(-1)).toBe(300);
  });

  it('draws a row put into a list all drawn in the same draw, however long the list was', () => {
    for (const count of [30, 31, 200]) {
      const all = rowsDrawn({ which: 'a', drawn: count }, 'a', count, -1);
      expect(drawnOf(rowsDrawn(all, 'a', count + 1, -1), count + 1)).toBe(count + 1);
    }
  });

  it('draws up to a row that has to be there now, and never takes a drawn row away', () => {
    const live = rowsDrawn(opened('a'), 'a', 300, 149);
    expect(drawnOf(live, 300)).toBe(150);
    expect(drawnOf(rowsDrawn(live, 'a', 300, -1), 300)).toBe(150);
  });

  it('starts again for another list, and draws in turns one whose rows come after it opened', () => {
    const all = rowsDrawn({ which: 'a', drawn: 300 }, 'a', 300, -1);
    expect(drawnOf(rowsDrawn(all, 'b', 300, -1), 300)).toBe(AT_ONCE);
    const waiting = rowsDrawn(opened('a'), 'a', 0, -1);
    expect(drawnOf(rowsDrawn(waiting, 'a', 300, -1), 300)).toBe(AT_ONCE);
  });

  it('counts the rows a row holds: a playlist of open presentations draws a screenful of slides, not thirty decks', () => {
    const fiveEach = () => 5;
    const atOnce = placesFor(AT_ONCE, 0, 36, fiveEach);
    expect(atOnce).toBe(6);
    expect(drawnOf(rowsDrawn({ which: 'a', drawn: 0 }, 'a', 36, -1, atOnce), 36)).toBe(6);
    expect(placesFor(A_TURN, 6, 36, fiveEach)).toBe(10);
    // One long deck, then songs: the songs still come so many a turn.
    expect(placesFor(A_TURN, 1, 100, (at) => (at === 0 ? AT_ONCE + 1 : 1))).toBe(1 + A_TURN);
    // What is live further down is there at once all the same.
    expect(drawnOf(rowsDrawn({ which: 'a', drawn: 0 }, 'a', 36, 20, atOnce), 36)).toBe(21);
  });

  it('changes nothing once settled, so the list is not drawn again for it', () => {
    const at = rowsDrawn(opened('a'), 'a', 300, -1);
    expect(rowsDrawn(at, 'a', 300, -1)).toBe(at);
    const all = rowsDrawn({ which: 'a', drawn: 300 }, 'a', 300, -1);
    expect(rowsDrawn(all, 'a', 300, -1)).toBe(all);
  });

  it('draws as many in a turn as 40 ms are enough for, by the turn before: twice as many at most, never fewer than 20', () => {
    /** The turns of a list of `count` rows, one taking `aTurn` ms and each of its rows `aRow` more. */
    const turns = (count: number, aTurn: number, aRow: number) => {
      const sizes = [A_TURN];
      for (let left = count - A_TURN; left > 0; left -= sizes.at(-1) ?? count) {
        const size = sizes.at(-1) ?? A_TURN;
        sizes.push(nextTurn(size, aTurn + size * aRow));
      }
      return sizes;
    };
    // Light rows: more and more, until a turn takes 40 ms.
    const light = turns(3000, 10, 0.5);
    expect(light.slice(0, 3)).toEqual([20, 40, 53]);
    expect(Math.max(...light) * 0.5 + 10).toBeLessThanOrEqual(40);
    expect(light.length).toBeLessThan(60);
    // Heavy ones, on an old computer: as before.
    expect(new Set(turns(300, 40, 8))).toEqual(new Set([A_TURN]));
    // No turn, however fast, is trusted with a whole library.
    expect(nextTurn(A_TURN, 0)).toBe(40);
    expect(nextTurn(160, 1)).toBe(160);
  });
});

describe('rows put into a list shown already', () => {
  const ids = (from: number, count: number) =>
    Array.from({ length: count }, (_, i) => `row-${String(from + i)}`);
  const shown = { which: 'a', ids: ids(0, 200), coming: NONE_COMING };

  it('a few come with the change that made them; of a hundred put back, the first, and the rest wait', () => {
    expect(rowsComing(shown, 'a', [...ids(0, 5), ...ids(500, AT_ONCE), ...ids(5, 195)]).coming.size).toBe(0);
    const back = rowsComing(shown, 'a', [...ids(0, 5), ...ids(500, 100), ...ids(5, 195)]);
    expect([...back.coming]).toEqual(ids(500 + AT_ONCE, 100 - AT_ONCE));
  });

  it('those that wait go on waiting for their turn as a row is moved, taken out or put in meanwhile', () => {
    const back = rowsComing(shown, 'a', [...ids(500, 100), ...shown.ids]);
    const then = rowsComing(back, 'a', [...ids(0, 1), ...ids(500, 100), ...ids(2, 198), 'row-900']);
    expect(then.coming).toBe(back.coming);
  });

  it('a list that opens, or another one, is not this one’s to hold back', () => {
    expect(rowsComing({ ...shown, ids: [] }, 'a', ids(0, 300)).coming.size).toBe(0);
    expect(rowsComing(shown, 'b', ids(500, 300)).coming.size).toBe(0);
    expect(rowsComing(shown, 'a', shown.ids)).toBe(shown);
  });
});
