import { afterEach, beforeEach, expect, it } from 'vitest';
import { NEW_LOWER_THIRD } from '../../../../shared/lower-thirds';
import { remove, undoDelete, useStudio } from './studio-store';

/*
 * The child at the keyboard (alpha.31): a double click on the studio's Delete asked twice before the first was
 * answered. The second found nothing left to delete, and Undo then stood for that nothing: the lower third stayed
 * gone, and for good at the next start. Placeholder words only.
 */

const g = globalThis as { window?: unknown };
let before: unknown;
let there: string[];
let brought: string[][];

beforeEach(() => {
  before = g.window;
  there = ['one', 'two'];
  brought = [];
  g.window = {
    drashti: {
      lowerThirds: {
        // As the main process answers: those of them that were still there.
        remove: (ids: string[]) => {
          const gone = ids.filter((id) => there.includes(id));
          there = there.filter((id) => !gone.includes(id));
          return Promise.resolve({ ok: true, ids: gone });
        },
        restore: (ids: string[]) => {
          brought.push(ids);
          there.push(...ids);
          return Promise.resolve({ ok: true, ids });
        },
      },
    },
  };
  const draft = { ...NEW_LOWER_THIRD, lines: ['Placeholder One', '', ''] };
  useStudio.setState({ id: 'one', saved: draft, draft, list: null, deleted: null, problem: null });
});

afterEach(() => {
  g.window = before;
  useStudio.setState({ id: null, saved: null, deleted: null });
});

it('a double click on Delete deletes one, and Undo brings that one back', async () => {
  await Promise.all([remove(), remove()]);
  expect(there).toEqual(['two']);
  expect(useStudio.getState().deleted).toEqual({ ids: ['one'], name: 'Placeholder One' });
  await undoDelete();
  expect(brought).toEqual([['one']]);
  expect(there).toEqual(['two', 'one']);
});
