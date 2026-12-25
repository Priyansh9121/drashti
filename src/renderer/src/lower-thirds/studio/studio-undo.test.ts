import { afterEach, beforeEach, expect, it } from 'vitest';
import { NEW_LOWER_THIRD } from '../../../../shared/lower-thirds/lower-thirds';
import { change, changeLook, remove, undoDelete, useStudio } from './studio-store';

/*
 * The child at the keyboard (alpha.31): a double click on the studio's Delete asked twice before the first was
 * answered. The second found nothing left to delete, and Undo then stood for that nothing: the lower third stayed
 * gone, and for good at the next start. Placeholder words only.
 */

const g = globalThis as { window?: unknown };
let before: unknown;
let there: string[];
let brought: string[][];
let refused: string | null;

beforeEach(() => {
  before = g.window;
  there = ['one', 'two'];
  brought = [];
  refused = null;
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
          if (refused !== null) return Promise.resolve({ ok: false, message: refused });
          brought.push(ids);
          there.push(...ids);
          return Promise.resolve({ ok: true, ids });
        },
        list: () =>
          Promise.resolve(
            there.map((id) => ({ ...NEW_LOWER_THIRD, id, lines: [`Placeholder ${id}`, '', ''] })),
          ),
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

it('Undo brings the deleted one back beside words being written, and opens it only when nothing would be lost', async () => {
  await remove();
  change({ lines: ['Placeholder being written', '', ''] });
  await undoDelete();
  expect(there, 'it is back').toEqual(['two', 'one']);
  expect(useStudio.getState().draft.lines[0], 'and the new words stay').toBe('Placeholder being written');
  expect(useStudio.getState().id).toBeNull();

  // The window's own list hears of it only later (Main's answer came first).
  const one = { ...NEW_LOWER_THIRD, lines: useStudio.getState().draft.lines };
  useStudio.setState({ id: 'one', saved: one, draft: one, list: [], deleted: null });
  await remove();
  await undoDelete();
  expect(useStudio.getState().id, 'with nothing written it opens').toBe('one');
  expect(useStudio.getState().draft.lines[0]).toBe('Placeholder one');
});

it('a look chosen for a new one, before any word, is work too: Undo leaves it open', async () => {
  await remove();
  const size = useStudio.getState().draft.look.size;
  changeLook({ size: size + 1 });
  await undoDelete();
  expect(there).toEqual(['two', 'one']);
  expect(useStudio.getState().id).toBeNull();
  expect(useStudio.getState().draft.look.size).toBe(size + 1);
});

it('a restore refused is said, and Undo stays: pressed again, it brings the lower third back', async () => {
  await remove();
  refused = 'Placeholder: not now.';
  await undoDelete();
  expect(useStudio.getState().deleted, 'in the line that has the Undo').toMatchObject({
    ids: ['one'],
    why: refused,
  });
  refused = null;
  await undoDelete();
  expect(there).toEqual(['two', 'one']);
  expect(useStudio.getState()).toMatchObject({ id: 'one', deleted: null });
});
