import { describe, expect, it } from 'vitest';
import { placeBeside, placeNow, withGone } from './live-place';

/** Each letter a slide; the live one's place in the list as it was. */
const list = (letters: string) => letters.split('').map((id) => ({ id }));
const now = (was: string, at: number, is: string) => placeNow({ in: list(was), at }, list(is));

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
    expect(now('abCd', 2, 'abCdC')).toEqual({ at: 2 });
    expect(now('abCdC', 4, 'abCd')).toEqual({ at: 2 });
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
    // Left out of an arrangement chosen while it is up.
    expect(now('abCd', 3, 'C')).toEqual({ goneAt: 1 });
  });

  it('says nothing of a list with nothing of what it had: another version of it', () => {
    expect(now('ABC', 1, 'xyz')).toBeNull();
    expect(now('ABC', 1, '')).toBeNull();
  });

  it('is told from where it was, one change after another, and is back with its slide', () => {
    const gone = withGone({ in: list('ABCDE'), at: 1 }, list('ACDE'), 1);
    expect(gone.in.map((r) => r.id).join('')).toBe('ABCDE');
    const moved = placeNow(gone, list('CDEA'));
    expect(moved).toEqual({ goneAt: 0 });
    expect(placeNow(withGone(gone, list('CDEA'), 0), list('BCDEA'))).toEqual({ at: 0 });
  });

  it('gives Next what came after it and Back what came before', () => {
    expect([placeBeside(2, undefined, 1), placeBeside(2, undefined, -1)]).toEqual([3, 1]);
    expect([placeBeside(1, 1, 1), placeBeside(1, 1, -1)]).toEqual([1, 0]);
  });
});
