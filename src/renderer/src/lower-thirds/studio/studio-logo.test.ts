import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  NEW_LOWER_THIRD,
  type LowerThird,
  type LowerThirdInput,
} from '../../../../shared/lower-thirds/lower-thirds';
import { change, choose, isDirty, leaveOut, save, useStudio } from './studio-store';

/*
 * A lower third's logo stays with it (alpha.31): one opened in the studio came without it, so any save took it off the
 * lower third, unseen until it was on the screens. Placeholder words only.
 */

const g = globalThis as { window?: unknown };
let before: unknown;
let saved: LowerThirdInput[];

const lowerThird: LowerThird = {
  ...NEW_LOWER_THIRD,
  id: 'one',
  lines: ['Placeholder One', '', ''],
  logo: { media: 'placeholder-logo' },
};

beforeEach(() => {
  before = g.window;
  saved = [];
  g.window = {
    drashti: {
      lowerThirds: {
        save: (id: string, input: LowerThirdInput) => {
          saved.push(input);
          return Promise.resolve({ ok: true, id });
        },
        list: () => Promise.resolve([lowerThird]),
      },
    },
  };
  useStudio.setState({ list: [lowerThird], id: null, saved: null });
});

afterEach(() => {
  g.window = before;
  useStudio.setState({ list: null, id: null, saved: null });
});

it('a word changed and saved keeps the logo; taken off, it goes', async () => {
  choose('one');
  expect(useStudio.getState().draft.logo).toEqual({ media: 'placeholder-logo' });
  expect(isDirty(useStudio.getState())).toBe(false);
  change({ lines: ['Placeholder Two', '', ''] });
  await save();
  expect(saved.at(-1)).toMatchObject({
    lines: ['Placeholder Two', '', ''],
    logo: { media: 'placeholder-logo' },
  });
  leaveOut('logo');
  await save();
  expect(saved.at(-1)?.logo).toBeUndefined();
});
