import { describe, expect, it } from 'vitest';
import type { ArrangementId } from '../arrangements/arrangements';
import { readArrangementColourState } from './arrangement-colour-state';

describe('versioned per-arrangement choice memory', () => {
  it('reads what each arrangement was left on, through a JSON restart, before the old choice beside it', () => {
    const state = {
      version: 1,
      selections: {
        console: { mode: 'system' },
        night: { mode: 'chosen', id: 'white' },
        mirror: { mode: 'chosen', id: 'retired' },
      },
    };
    const read = readArrangementColourState(state, 'black', 'console');
    expect(read).toEqual(state);
    expect(readArrangementColourState(JSON.parse(JSON.stringify(read)), 'follow', 'console')).toEqual(state);
    // The one it opens in follows the computer where it was never remembered; the others stay absent.
    expect(readArrangementColourState(state, 'black', 'studio').selections).toEqual({
      ...state.selections,
      studio: { mode: 'system' },
    });
    expect(readArrangementColourState(undefined, 'white', 'console')).toEqual({
      version: 1,
      selections: { console: { mode: 'chosen', id: 'white' } },
    });
  });
  it('uses the model marker to distinguish new same-ID choices and rejects malformed data without losing other memories', () => {
    expect(readArrangementColourState(undefined, 'saffron', 'console').selections.console).toEqual({
      mode: 'system',
    });
    expect(
      readArrangementColourState(
        {
          version: 1,
          selections: {
            console: { mode: 'chosen', id: 'saffron' },
            night: { mode: 'chosen', id: '../black' },
            saral: { mode: 'chosen', id: 'white' },
          },
        },
        'white',
        'console',
      ),
    ).toEqual({ version: 1, selections: { console: { mode: 'chosen', id: 'saffron' } } });
    expect(() => readArrangementColourState(undefined, 'black', 'ek' as ArrangementId)).toThrow();
  });
});
