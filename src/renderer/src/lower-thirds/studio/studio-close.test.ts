import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NEW_LOWER_THIRD } from '../../../../shared/lower-thirds/lower-thirds';
import {
  askedToClose,
  askWords,
  couldNotAsk,
  keepEditing,
  saveThenGo,
  tabNotOpened,
  throwAway,
  useStudio,
} from './studio-store';

/*
 * The studio's question as the operator window closes it (review 10, on 59501e227): for the practice show or Simple
 * Mode, a lower third typed and not saved is asked about first, in the app's own question (Keep your changes?): Save
 * changes, Throw them away, or keep it open (Stop practising; Stay in Pro Mode), which the main process hears of so
 * the operator window stops practising or stays in Pro Mode. Its own close asks as before. Placeholder words only.
 */

const calls: string[] = [];
let saves: 'ok' | 'refused' = 'ok';
const g = globalThis as { window?: unknown };
let before: unknown;

beforeEach(() => {
  calls.length = 0;
  saves = 'ok';
  before = g.window;
  g.window = {
    drashti: {
      lowerThirds: {
        close: () => {
          calls.push('close');
          return Promise.resolve(null);
        },
        keepOpen: () => {
          calls.push('keepOpen');
          return Promise.resolve(null);
        },
        dirty: (changes: boolean) => {
          calls.push(`dirty ${String(changes)}`);
          return Promise.resolve(null);
        },
        save: () => {
          calls.push('save');
          return Promise.resolve(
            saves === 'ok'
              ? { ok: true, id: 'placeholder-id' }
              : { ok: false, message: 'Placeholder problem.' },
          );
        },
      },
    },
  };
  useStudio.setState({
    id: null,
    saved: null,
    draft: { ...NEW_LOWER_THIRD, lines: ['Placeholder name', '', ''] },
    asking: null,
  });
});

afterEach(() => {
  g.window = before;
  useStudio.setState({ asking: null });
});

const settle = async () => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

describe('the studio asked to close by the operator window', () => {
  it('says why, and its keep button says what keeping it does', () => {
    expect(askWords('practice')).toEqual({
      keepLabel: 'Stop practising',
      note: 'The practice show is starting: the studio closes, as its Show and Hide work the hall’s screens.',
    });
    expect(askWords('simple')).toEqual({
      keepLabel: 'Stay in Pro Mode',
      note: 'Simple Mode is starting: the studio closes.',
    });
    expect(askWords(undefined)).toEqual({});
  });

  it('kept open (Stop practising): the main process hears of it, and nothing closes', () => {
    askedToClose('practice');
    expect(useStudio.getState().asking?.why).toBe('practice');
    keepEditing();
    expect(useStudio.getState().asking).toBeNull();
    expect(calls).toEqual(['keepOpen']);
  });

  it('Throw them away: closed', () => {
    askedToClose('simple');
    throwAway();
    expect(calls).toEqual(['close']);
  });

  it('Save changes: saved, then closed; not saved, kept open (the operator window hears so)', async () => {
    askedToClose('practice');
    saveThenGo();
    await settle();
    expect(calls).toEqual(['save', 'close']);
    calls.length = 0;
    saves = 'refused';
    askedToClose('practice');
    saveThenGo();
    await settle();
    expect(calls).toEqual(['save', 'keepOpen']);
    expect(useStudio.getState().problem).toBe('Placeholder problem.');
  });

  it('the question could not be loaded: kept open, said, and the operator window hears so; nothing closes', () => {
    const kept = useStudio.getState().draft;
    askedToClose('practice');
    couldNotAsk();
    expect(calls).toEqual(['keepOpen']);
    expect(useStudio.getState()).toMatchObject({
      asking: null,
      draft: kept,
      problem: 'Your changes are not saved yet. Save them, then try again.',
    });
  });

  it('a tab whose own code could not be loaded: back to Words, said, and the words typed are kept', () => {
    const kept = useStudio.getState().draft;
    useStudio.setState({ tab: 'animation' });
    tabNotOpened();
    expect(useStudio.getState()).toMatchObject({
      tab: 'words',
      draft: kept,
      problem: 'This tab could not be opened. Try again.',
    });
  });

  it('its own close (no reason): Keep editing says only that the changes are still there, so a quit that waited is over', () => {
    askedToClose(null);
    expect(useStudio.getState().asking?.why).toBeUndefined();
    keepEditing();
    throwAway();
    expect(calls).toEqual(['dirty true']);
  });
});
