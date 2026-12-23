import { describe, expect, it } from 'vitest';
import { broughtUp } from './row-keys';

/*
 * alpha.31: a row brought from the end of a long playlist to its start took every other row out of the page and put it
 * in again. Counted here as React does it: of a list in a new order it leaves alone each row that stood after all those
 * before it, and puts in each of the others. Placeholder ids.
 */

const rows = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => `row ${String(from + i)}`);
const TWENTY = () => 21;

/** How many rows React takes out and puts in again for `now` after `was`, and how many it makes anew. */
function putIn(was: readonly string[], now: readonly string[], size = TWENTY as (id: string) => number) {
  const anew = broughtUp(was, now, size);
  let last = -1;
  let again = 0;
  for (const id of now) {
    const at = anew.has(id) ? -1 : was.indexOf(id);
    if (at < 0) continue;
    if (at < last) again += 1;
    else last = at;
  }
  return { again, anew: [...anew] };
}

describe('a long playlist in a new order', () => {
  it('a row brought from the end to the start is made anew, and no other is touched', () => {
    expect(putIn(rows(0, 300), ['row 299', ...rows(0, 299)])).toEqual({ again: 0, anew: ['row 299'] });
  });

  it('so are a few brought up together, or to the middle, or as others go and come', () => {
    expect(putIn(rows(0, 300), [...rows(0, 50), ...rows(290, 300), ...rows(50, 290)])).toEqual({
      again: 0,
      anew: rows(290, 300),
    });
    expect(putIn(rows(0, 300), ['new one', 'row 200', ...rows(5, 200), ...rows(201, 300)])).toEqual({
      again: 0,
      anew: ['row 200'],
    });
  });

  it('a row taken from the start to the end is the one that is put in, as ever', () => {
    expect(putIn(rows(0, 300), [...rows(1, 300), 'row 0'])).toEqual({ again: 1, anew: [] });
  });

  it('nothing is made anew where that is no less work: a place up, a short list, half the list', () => {
    expect(putIn(rows(0, 300), [...rows(0, 150), 'row 151', 'row 150', ...rows(152, 300)]).anew).toEqual([]);
    expect(putIn(rows(0, 5), ['row 4', ...rows(0, 4)]).anew).toEqual([]);
    expect(putIn(rows(0, 300), [...rows(150, 300), ...rows(0, 150)]).anew).toEqual([]);
  });

  it('a row that holds more than those it goes past is left where it is', () => {
    const size = (id: string) => (id === 'row 29' ? 301 : 21);
    expect(putIn(rows(0, 30), ['row 29', ...rows(0, 29)], size).anew).toEqual([]);
    expect(putIn(rows(0, 30), ['row 29', ...rows(0, 29)]).anew).toEqual(['row 29']);
  });

  it('another folder’s rows, or the same again, are no new order', () => {
    expect(broughtUp(rows(0, 300), rows(300, 600), TWENTY).size).toBe(0);
    expect(broughtUp(rows(0, 300), rows(0, 300), TWENTY).size).toBe(0);
    expect(broughtUp([], rows(0, 300), TWENTY).size).toBe(0);
  });
});
