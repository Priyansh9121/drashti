import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ItemOrder } from '../../shared/playlists';
import { ownOrderId } from '../../shared/order';
import { openDatabase, type Db } from './database';
import { DbSlideSource, PresentationRepo } from './presentations';

let db: Db;
let repo: PresentationRepo;
let id: string;

beforeEach(() => {
  db = openDatabase(':memory:');
  repo = new PresentationRepo(db);
  id = repo.insert({
    libraryId: repo.ensureLibrary('Synthetic'),
    name: 'Two groups',
    groups: [
      { name: 'A', slides: [{ label: 'a', notes: 'first', elements: [] }] },
      { name: 'B', slides: [{ label: 'b', notes: 'second', elements: [] }] },
    ],
    arrangements: [{ name: 'B A B', groups: [1, 0, 1] }],
    selectedArrangement: 0,
  });
});
afterEach(() => db.close());

const notes = (source: DbSlideSource, arrangement?: string | null) =>
  source.order(id, arrangement)?.slides.map((slide) => slide.notes);

describe('cached playback orders', () => {
  it('reuses unchanged ordinary orders, keeping selected, all and unknown arrangements distinct', () => {
    const source = new DbSlideSource(repo);
    const selected = source.order(id);
    expect(selected?.slides.map((slide) => slide.notes)).toEqual(['second', 'first', 'second']);
    expect(source.order(id)).toBe(selected);
    expect(source.order(id, selected?.arrangementId)).toBe(selected);
    expect(notes(source, null)).toEqual(['first', 'second']);
    expect(notes(source, 'missing')).toEqual(['first', 'second']);
    expect(notes(source)).toEqual(['second', 'first', 'second']);
  });

  it('refreshes content and the selected arrangement after either targeted or full invalidation', () => {
    const source = new DbSlideSource(repo);
    const old = source.order(id);
    db.prepare('UPDATE slides SET notes = ? WHERE id = ?').run('edited', old?.slides[1]?.id);
    repo.setSelectedArrangement(id, null);
    source.invalidate(id);
    expect(notes(source)).toEqual(['edited', 'second']);
    expect(source.order(id)).not.toBe(old);
    repo.remove([id]);
    source.invalidate();
    expect(source.order(id)).toBeNull();
    repo.restore([id]);
    source.invalidate(id);
    expect(notes(source)).toEqual(['edited', 'second']);
  });

  it('reads a playlist own order every time, including edits, removal and an order belonging to another deck', () => {
    const plain = new DbSlideSource(repo).order(id, null);
    const first = plain?.slides[0]?.id;
    const second = plain?.slides[1]?.id;
    if (!first || !second) throw new Error('Synthetic slides missing');
    let own: { presentationId: string; order: Extract<ItemOrder, { mode: 'slides' }> } | null = {
      presentationId: id,
      order: { mode: 'slides', slideIds: [second, first, second] },
    };
    const source = new DbSlideSource(repo, () => own);
    const item = ownOrderId('synthetic-item');
    expect(notes(source, item)).toEqual(['second', 'first', 'second']);
    own = { presentationId: id, order: { mode: 'slides', slideIds: [first] } };
    expect(notes(source, item)).toEqual(['first']);
    own = null;
    expect(notes(source, item)).toEqual(['second', 'first', 'second']);
    own = { presentationId: 'another-deck', order: { mode: 'slides', slideIds: [first] } };
    expect(notes(source, item)).toEqual(['second', 'first', 'second']);
    own = { presentationId: id, order: { mode: 'slides', slideIds: [second] } };
    expect(notes(source, item)).toEqual(['second']);
  });
});
