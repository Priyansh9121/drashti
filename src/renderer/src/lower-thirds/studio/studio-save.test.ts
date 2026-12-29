import { afterEach, beforeEach, expect, it } from 'vitest';
import { NEW_LOWER_THIRD, type LowerThird } from '../../../../shared/lower-thirds/lower-thirds';
import { change, choose, save, saveThenGo, showOrHide, throwAway, useStudio } from './studio-store';

/*
 * A save answered late (alpha.33: it waits while files come in). Another lower third opened meanwhile took the id of
 * the one saved: its next Save wrote its words over that one, and Show put it before the hall. Placeholder words only.
 */

const g = globalThis as { window?: unknown };
const words = (word: string) => ({ ...NEW_LOWER_THIRD, lines: [`Placeholder ${word}`, '', ''] });
const all: LowerThird[] = ['one', 'two'].map((id) => ({ ...words(id), id }));
let saved: (string | null)[];
let shown: string[];
let answer: () => void;

beforeEach(() => {
  saved = [];
  shown = [];
  g.window = {
    drashti: {
      lowerThirds: {
        save: (id: string | null) =>
          new Promise((done) => {
            saved.push(id);
            answer = () => done({ ok: true, id: id ?? 'made' });
          }),
        show: (id: string) => {
          shown.push(id);
          return Promise.resolve({ ok: true });
        },
      },
    },
  };
  useStudio.setState({ id: null, saved: null, draft: words('new'), list: all, asking: null, problem: null });
  choose('one');
  throwAway();
});
afterEach(() => {
  delete g.window;
  useStudio.setState({ id: null, saved: null, list: null });
});

/** Another one opened, the changes to this one thrown away. */
const openTwo = () => {
  choose('two');
  throwAway();
  change({ lines: ['Placeholder two, changed', '', ''] });
};

it('another opened meanwhile stays itself: its Save never goes over the one saved before', async () => {
  change({ lines: ['Placeholder one, changed', '', ''] });
  const saving = save();
  openTwo();
  answer();
  await saving;
  expect(useStudio.getState()).toMatchObject({ id: 'two', saved: { lines: ['Placeholder two', '', ''] } });
  void save();
  expect(saved).toEqual(['one', 'two']);
});

it('Show shows the one it was pressed on', async () => {
  change({ lines: ['Placeholder one, changed', '', ''] });
  const showing = showOrHide(false);
  openTwo();
  answer();
  await showing;
  expect(shown).toEqual(['one']);
});

it('what is typed as it saves stays, to be saved', async () => {
  change({ lines: ['Placeholder one, changed', '', ''] });
  const saving = save();
  change({ lines: ['Placeholder one, changed twice', '', ''] });
  answer();
  await saving;
  const s = useStudio.getState();
  expect([s.id, s.draft.lines[0], s.saved?.lines[0]]).toEqual([
    'one',
    'Placeholder one, changed twice',
    'Placeholder one, changed',
  ]);
});

it('what is typed after Save changes is asked about before the next one opens', async () => {
  change({ lines: ['Placeholder one, changed', '', ''] });
  choose('two');
  saveThenGo();
  change({ lines: ['Placeholder one, changed twice', '', ''] });
  answer();
  await new Promise((done) => setTimeout(done, 0));
  expect(useStudio.getState()).toMatchObject({
    id: 'one',
    draft: { lines: ['Placeholder one, changed twice', '', ''] },
  });
  expect(useStudio.getState().asking).not.toBeNull();
  saveThenGo();
  answer();
  await new Promise((done) => setTimeout(done, 0));
  expect(useStudio.getState()).toMatchObject({ id: 'two', asking: null });
});
