import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../../../tests/e2e/helpers/shows/crowd-model';
import { placeBeside, placeNow, withGone } from './live-place';

/** Each letter a slide; the live one's place in the list as it was. */
const list = (letters: string) => letters.split('').map((id) => ({ id }));
const now = (was: string, at: number, is: string, anew = false) =>
  placeNow({ in: list(was), at }, list(is), anew);

describe('where the show is once its list has changed', () => {
  it('stays with its slide wherever that is now', () => {
    expect(now('ABCDE', 2, 'ABCDE')).toEqual({ at: 2 });
    expect(now('ABCDE', 2, 'NABCDE')).toEqual({ at: 3 });
    expect(now('ABCDE', 2, 'ABDEC')).toEqual({ at: 4 });
  });

  it('stays at its own chorus, not the nearest by number (verses 1a 1b, chorus, 2a 2b, chorus, 3a 3b, chorus)', () => {
    // The first verse taken out: the second chorus is now the fourth row, and the third one is nearer to the old number.
    expect(now('abCdeCfgC', 5, 'CdeCfgC')).toEqual({ at: 3 });
    expect(now('abCdeCfgC', 5, 'NNabCdeCfgC')).toEqual({ at: 7 });
    // An arrangement chosen, and left again (Session 7's cases): the chorus where it was, or the nearest one.
    expect(now('abCd', 2, 'abCdC', true)).toEqual({ at: 2 });
    expect(now('abCdC', 4, 'abCd', true)).toEqual({ at: 2 });
    expect(now('abCdC', 4, 'abCdC')).toEqual({ at: 4 });
  });

  it('is between the slides it was between once it is taken out', () => {
    expect(now('ABCDE', 1, 'ACDE')).toEqual({ goneAt: 1 });
    expect(now('ABCDE', 0, 'BCDE')).toEqual({ goneAt: 0 });
    expect(now('ABCDE', 4, 'ABCD')).toEqual({ goneAt: 4 });
    // Its neighbours taken out with it.
    expect(now('ABCDE', 2, 'AE')).toEqual({ goneAt: 1 });
    expect(now('ABCDE', 1, 'DE')).toEqual({ goneAt: 0 });
    // Another put in its place comes next; its neighbour moved away takes nothing with it.
    expect(now('ABCDE', 1, 'ANCDE')).toEqual({ goneAt: 1 });
    expect(now('ABCDE', 2, 'ADEB')).toEqual({ goneAt: 1 });
    // The second verse of verse, chorus, verse, chorus, verse, chorus.
    expect(now('aCbCdC', 2, 'aCCdC')).toEqual({ goneAt: 2 });
    // Its chorus taken out there, between two verses: that verse is next, not the one after the next chorus.
    expect(now('aCbCdC', 3, 'aCbdC')).toEqual({ goneAt: 3 });
    // The last one, in the same order still: nothing after it. A verse gone, and then a chorus before it.
    expect(now('abCdC', 4, 'abCd')).toEqual({ goneAt: 4 });
    expect(now('aCbdC', 3, 'abC')).toEqual({ goneAt: 2 });
    // Left out of an arrangement chosen while it is up.
    expect(now('abCd', 3, 'C')).toEqual({ goneAt: 1 });
  });

  it('says nothing of a list with nothing of what it had: another version of it', () => {
    expect(now('ABC', 1, 'xyz')).toBeNull();
  });

  it('emptied, and its slides back again: with its slide, as before', () => {
    expect(now('ABCDE', 2, '')).toEqual({ goneAt: 0 });
    const emptied = withGone({ in: list('ABCDE'), at: 2 }, [], 0);
    expect(placeNow(emptied, list('ABCDE'))).toEqual({ at: 2 });
    expect(placeNow(emptied, list('ABDE'))).toEqual({ goneAt: 2 });
    // A chorus gone, and then the verse after it: gone still, never taken for the next chorus.
    const chorus = withGone({ in: list('aCbCd'), at: 1 }, list('abCd'), 1);
    expect(placeNow(chorus, list('aCd'))).toEqual({ goneAt: 1 });
    expect(placeNow(chorus, list('aCbCd'))).toEqual({ at: 1 });
    // Two beside each other gone, and the other one back: before it, as it was; one new there comes after it.
    const two = withGone({ in: list('ABCD'), at: 2 }, list('AD'), 1);
    expect(placeNow(two, list('ABD'))).toEqual({ goneAt: 2 });
    expect(placeNow(two, list('AND'))).toEqual({ goneAt: 1 });
  });

  it('is told from where it was, one change after another, and is back with its slide', () => {
    const gone = withGone({ in: list('ABCDE'), at: 1 }, list('ACDE'), 1);
    expect(gone.in.map((r) => r.id).join('')).toBe('ABCDE');
    const moved = placeNow(gone, list('CDEA'));
    expect(moved).toEqual({ goneAt: 0 });
    expect(placeNow(withGone(gone, list('CDEA'), 0), list('BCDEA'))).toEqual({ at: 0 });
  });

  it('is told at once in the longest playlist or book, a row gone or put in', () => {
    const long = Array.from({ length: 4000 }, (_, i) => ({ id: `row ${String(i)}` }));
    const began = performance.now();
    for (let i = 0; i < 20; i += 1)
      expect(placeNow({ in: long, at: 2000 }, [...long.slice(0, 2000), ...long.slice(2001)])).toEqual({
        goneAt: 2000,
      });
    expect(performance.now() - began, 'ms for 20 of them').toBeLessThan(500);
    // Nothing of it in the order it was (thousands of pictures shuffled): its own place there, or gone.
    const pictures = Array.from({ length: 8000 }, (_, i) => ({ id: `picture ${String(i)}` }));
    const turned = [...pictures].reverse();
    const from = performance.now();
    expect(placeNow({ in: pictures, at: 10 }, turned)).toEqual({ at: 7989 });
    expect(placeNow({ in: pictures, at: 7989 }, turned)).toEqual({ at: 10 });
    expect(placeNow({ in: pictures, at: 10 }, turned.toSpliced(7989, 1))).toHaveProperty('goneAt');
    expect(performance.now() - from, 'ms for the three').toBeLessThan(500);
    // One new near the start, the one up out, and one near the end: on from where it was, never from the start.
    const few = pictures.slice(0, 1200);
    const now = [...few.slice(0, 1), { id: 'new' }, ...few.slice(1, 900), ...few.slice(901, 1198), few[1199]];
    expect(
      placeNow(
        { in: few, at: 900 },
        now.flatMap((r) => r ?? []),
      ),
    ).toEqual({ goneAt: 901 });
  });

  it('of 300 slides, some of them choruses, one dragged from anywhere to anywhere: Next passes none over and shows none twice', () => {
    const random = mulberry32(300);
    const upTo = (n: number) => Math.floor(random() * n);
    const rows = Array.from({ length: 300 }, (_, i) => ({
      id: i % 4 === 1 ? `chorus ${String(Math.floor(i / 12))}` : `verse ${String(i)}`,
    }));
    for (let i = 0; i < 2000; i += 1) {
      const at = 1 + upTo(298);
      const [before, up, after] = rows.slice(at - 1, at + 2);
      // Up still, or deleted before the drag.
      const gone = i % 2 === 1;
      const had = gone ? rows.toSpliced(at, 1) : rows;
      const was = gone ? withGone({ in: rows, at }, had, at) : { in: rows, at };
      // From end to end as often as not. Never one of the three themselves, nor in between them.
      const end = upTo(3);
      const [from, to] = end === 0 ? [0, 299] : end === 1 ? [299, 0] : [upTo(300), upTo(300)];
      const one = had[from] ?? had[0];
      if (!one || one === before || one === up || one === after) continue;
      const now = had.filter((row) => row !== one).toSpliced(to, 0, one);
      const next = now.findIndex((row) => row === after);
      if (now[next - 1] !== (gone ? before : up)) continue;
      const place = placeNow(was, now);
      const got =
        place && ('at' in place ? placeBeside(place.at, undefined, 1) : placeBeside(0, place.goneAt, 1));
      expect(
        now[got ?? -1]?.id,
        `${gone ? 'gone, ' : ''}${String(at)} up, ${String(from)} to ${String(to)}`,
      ).toBe(after?.id);
    }
  });

  it('of 300 slides and their choruses, eight put in near the start and eight taken out near the end at one save: Next is still the one after it', () => {
    const rows = Array.from({ length: 300 }, (_, i) => ({
      id: i % 4 === 1 ? `chorus ${String(Math.floor(i / 24))}` : `verse ${String(i)}`,
    }));
    const now = rows.filter((_, i) => i < 280 || i % 2 === 0 || i > 295);
    for (let i = 0; i < 8; i += 1) now.splice(i * 2, 0, { id: `new ${String(i)}` });
    expect(now).toHaveLength(300);
    for (let at = 20; at < 270; at += 1) {
      const place = placeNow({ in: rows, at }, now);
      expect(place && 'at' in place && now[place.at + 1], `${String(at)} up`).toBe(rows[at + 1]);
    }
  });

  it('gives Next what came after it and Back what came before', () => {
    expect([placeBeside(2, undefined, 1), placeBeside(2, undefined, -1)]).toEqual([3, 1]);
    expect([placeBeside(1, 1, 1), placeBeside(1, 1, -1)]).toEqual([1, 0]);
  });
});
