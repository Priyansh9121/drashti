import { beforeEach, describe, expect, it } from 'vitest';
import { type Db, openDatabase } from '../base/database';
import { PlaylistRepo } from './playlists';

/*
 * Undo in a playlist after other changes (alpha.33): rows taken out come back where they were, also when the rows left
 * were numbered again meanwhile. Placeholder headers only.
 */

const EIGHT = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
let db: Db;
let playlists: PlaylistRepo;
let list: string;

beforeEach(() => {
  db = openDatabase(':memory:');
  playlists = new PlaylistRepo(db);
  list = playlists.create('Placeholder Sabha', null, false) ?? '';
});

const add = (names: readonly string[], at: number | null = null) =>
  playlists.addItems(
    list,
    at,
    names.map((label) => ({ kind: 'header', label })),
  );
const order = () => playlists.itemsOf(list).map((i) => i.id);
const names = () =>
  playlists
    .itemsOf(list)
    .map((i) => i.label)
    .join('');

describe('rows taken out, and Undo', () => {
  it('come back together after a row was added and that was undone', () => {
    const ids = add(EIGHT);
    const taken = ids.slice(0, 4);
    playlists.removeItems(taken);
    playlists.removeItems(add(['X']));
    playlists.restoreItems(taken);
    expect(names()).toBe('ABCDEFGH');
  });

  it('come back between the rows they stood between after another helper added one', () => {
    const ids = add(EIGHT);
    const taken = ids.slice(2, 5);
    playlists.removeItems(taken);
    playlists.addSlot(list, null, 'X', null);
    playlists.restoreItems(taken);
    expect(names()).toBe('ABCDEFGHX');
  });

  it('are where they were at each step back, whatever was done in between', () => {
    let seed = 33;
    const pick = (below: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % below;
    };
    add(Array.from({ length: 30 }, (_, n) => `R${String(n)}`));
    for (let round = 0; round < 20; round++) {
      const back: { was: string[]; undo: () => void }[] = [];
      for (let step = 0; step < 15; step++) {
        const was = order();
        const some = was.filter(() => pick(4) === 0);
        const kind = pick(3);
        if (kind === 0) {
          const made = add([`N${String(round)}.${String(step)}`, 'M'], pick(was.length + 1));
          back.push({ was, undo: () => playlists.removeItems(made) });
        } else if (some.length === 0) continue;
        else if (kind === 1) {
          playlists.removeItems(some);
          back.push({ was, undo: () => playlists.restoreItems(some) });
        } else {
          playlists.moveItems(list, some, pick(was.length));
          back.push({
            was,
            undo: () =>
              playlists.moveItems(
                list,
                some,
                some.map((id) => was.indexOf(id)),
              ),
          });
        }
      }
      for (const { was, undo } of back.reverse()) {
        undo();
        expect(order()).toEqual(was);
      }
    }
  });
});

describe('a move', () => {
  it('put back is each row to its own place, in one write, and none for a row not there', () => {
    const ids = add(EIGHT);
    const [, b = '', , d = '', , , , h = ''] = ids;
    playlists.moveItems(list, [h, b, d], 2);
    expect(names()).toBe('ACBDHEFG');
    expect(playlists.moveItems(list, [h, b, d], [7, 1, 3])).toBe(true);
    expect(names()).toBe('ABCDEFGH');
    expect(playlists.moveItems(list, [b, 'nowhere'], [0, 1])).toBe(false);
    // Rows gone meanwhile: the last places are at the end.
    playlists.removeItems(ids.slice(2, 7));
    expect(playlists.moveItems(list, [b], [7])).toBe(true);
    expect(names()).toBe('AHB');
  });

  it('writes only the rows whose place changed', () => {
    const ids = add(Array.from({ length: 2000 }, (_, n) => `R${String(n)}`));
    const writes = () => db.prepare('SELECT total_changes()').pluck().get() as number;
    const before = writes();
    playlists.moveItems(list, [ids[1999] ?? ''], 1998);
    // Two rows, each with the playlist's own time (migration 47's trigger).
    expect(writes() - before).toBe(4);
  });
});

it('a deleted playlist comes back where it was after another was duplicated', () => {
  const top = () => playlists.tree().map((n) => n.name);
  playlists.remove([list]);
  const [c, , a] = ['C', 'B', 'A'].map((name) => playlists.createAtTop(name));
  expect(top()).toEqual(['A', 'B', 'C']);
  playlists.remove([c ?? '']);
  const copy = playlists.duplicate(a ?? '');
  playlists.remove([copy ?? '']);
  playlists.restore([c ?? '']);
  expect(top()).toEqual(['A', 'B', 'C']);
});

it('a deleted playlist comes back in its folder, also when another helper has deleted the folder since', () => {
  const outer = playlists.create('Outer', null, true) ?? '';
  const inner = playlists.create('Inner', outer, true) ?? '';
  const one = playlists.create('One', inner, false) ?? '';
  const other = playlists.create('Other', inner, false) ?? '';
  playlists.remove([one]);
  const withFolder = playlists.remove([outer]);
  expect(playlists.restore([one])).toEqual([one]);
  const shown = () => playlists.tree().map((n) => n.name);
  expect(shown()).toEqual(['Placeholder Sabha', 'Outer', 'Inner', 'One']);
  // The other helper's own Undo brings back the rest.
  expect(playlists.restore(withFolder)).toEqual([other]);
  expect(shown()).toEqual(['Placeholder Sabha', 'Outer', 'Inner', 'One', 'Other']);
});
