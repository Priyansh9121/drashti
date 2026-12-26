import { afterEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../../shared/bridge/ipc';
import { DEFAULT_THEME } from '../../../shared/slides/themes';
import { openDatabase, type Db } from '../../db/base/database';
import { PresentationRepo } from '../../db/library/presentations';
import { textSlide } from '../../engine/show/testing';
import { Revisions } from '../slides/revisions';
import { themeLook } from '../slides/themes';
import { registerWordsIpc } from './words-ipc';

const handlers = new Map<string, (...args: unknown[]) => unknown>();
vi.mock('../../ipc/handle', () => ({
  handle: (channel: string, fn: (...args: unknown[]) => unknown) => handlers.set(channel, fn),
}));

let db: Db | undefined;
afterEach(() => {
  vi.restoreAllMocks();
  handlers.clear();
  db?.close();
});

function setup() {
  db = openDatabase(':memory:');
  const presentations = new PresentationRepo(db);
  const libraryId = presentations.ensureLibrary('Default');
  const id = presentations.insert({
    libraryId,
    name: 'Placeholder existing',
    groups: [{ name: 'Verse', slides: [{ elements: textSlide('s1', 'Placeholder kept').elements }] }],
  });
  const changed = vi.fn();
  const styleNew = vi.fn();
  const revisions = new Revisions();
  registerWordsIpc({
    db,
    presentations,
    revisions,
    fromOperator: () => true,
    lookFor: (_theme, size) => themeLook({ ...DEFAULT_THEME }, size.width, size.height),
    changed,
    styleNew,
  });
  const call = (channel: string, ...args: unknown[]) => handlers.get(channel)?.({}, ...args);
  return { db, presentations, libraryId, id, call, changed, styleNew, revisions };
}

/** A slide's words changed and the copy from before kept for Undo, as every save of a presentation does. */
function edit(presentations: PresentationRepo, revisions: Revisions, id: string, words: string): string {
  const before = presentations.content(id);
  if (!before) throw new Error('not in the library');
  presentations.setContent({
    ...before,
    elements: before.elements.map((row) => ({
      ...row,
      props: JSON.stringify({ ...(JSON.parse(row.props) as object), text: words, runs: undefined }),
    })),
  });
  return revisions.keep([before]);
}

describe('the name a new presentation is given', () => {
  it('is said to be too long when it is, not to be missing (alpha.31)', () => {
    const t = setup();
    const made = (name: string) => t.call(IPC.library.newFromWords, name, 'Placeholder words');
    expect(made('  ')).toEqual({ ok: false, message: 'Give the presentation a name.' });
    expect(made('ક'.repeat(201))).toEqual({
      ok: false,
      message: 'A presentation’s name has 200 letters at most.',
    });
    expect(made('ક'.repeat(200))).toMatchObject({ ok: true });
  });
});

describe('a new presentation from words when the drive fills', () => {
  it('returns a full-drive refusal for new words instead of rejecting the editor request', () => {
    const t = setup();
    vi.spyOn(t.presentations, 'insert').mockImplementation(() => {
      throw Object.assign(new Error('database or disk is full'), { code: 'SQLITE_FULL' });
    });
    expect(t.call(IPC.library.newFromWords, 'Placeholder new', 'Placeholder words')).toMatchObject({
      ok: false,
      message: expect.stringMatching(/drive.*full|space/iu) as unknown,
    });
    expect(t.changed).not.toHaveBeenCalled();
    expect(t.styleNew).not.toHaveBeenCalled();
  });

  it('rolls back a new presentation if the drive fills while its look is saved', () => {
    const t = setup();
    const count = () => (t.db.prepare('SELECT count(*) AS n FROM presentations').get() as { n: number }).n;
    const before = count();
    t.styleNew.mockImplementation(() => {
      throw Object.assign(new Error('database or disk is full'), { code: 'SQLITE_FULL' });
    });
    let result: unknown;
    try {
      result = t.call(IPC.library.newFromWords, 'Placeholder new', 'Placeholder words');
    } catch {
      // The old handler rejects too; the row count independently proves the partial save.
    }
    expect(count(), 'an unsuccessful save must not leave a second presentation to duplicate on retry').toBe(
      before,
    );
    expect(result).toMatchObject({ ok: false });
    expect(t.changed).not.toHaveBeenCalled();
    t.styleNew.mockReset();
    expect(t.call(IPC.library.newFromWords, 'Placeholder new', 'Placeholder words')).toMatchObject({
      ok: true,
    });
    expect(count()).toBe(before + 1);
    expect(t.changed).toHaveBeenCalledOnce();
  });
});

describe('Undo of a change when the library refuses its write (pairsafe27 PS7)', () => {
  /*
   * Undo puts back the copies kept from before a change. If the library refuses the write (a full drive), the copies
   * must still be there, and nothing half put back, so Undo again works once the drive has room.
   */
  const full = () => Object.assign(new Error('database or disk is full'), { code: 'SQLITE_FULL' });
  /** The answer, or 'threw': a refused Undo may answer either way, never ok. */
  const attempt = (run: () => unknown): unknown => {
    try {
      return run();
    } catch {
      return 'threw';
    }
  };

  it('keeps its copy when the write is refused, and Undo again puts the words back', () => {
    const t = setup();
    const before = t.presentations.content(t.id);
    const revisionId = edit(t.presentations, t.revisions, t.id, 'Placeholder replacement');
    const edited = t.presentations.content(t.id);
    expect(edited).not.toEqual(before);
    t.changed.mockClear();
    const refused = vi.spyOn(t.presentations, 'setContent').mockImplementationOnce(() => {
      throw full();
    });
    expect(attempt(() => t.call(IPC.library.restoreRevision, revisionId))).not.toMatchObject({
      ok: true,
    });
    refused.mockRestore();
    expect(t.presentations.content(t.id)).toEqual(edited);
    expect(t.changed).not.toHaveBeenCalled();
    expect(t.call(IPC.library.restoreRevision, revisionId)).toEqual({ ok: true, presentationId: t.id });
    expect(t.presentations.content(t.id)).toEqual(before);
    expect(t.changed).toHaveBeenCalledWith([t.id]);
    // Used up once undone.
    expect(t.call(IPC.library.restoreRevision, revisionId)).toMatchObject({ ok: false });
  });

  it('a change of several presentations comes back whole or not at all', () => {
    const t = setup();
    const second = t.presentations.insert({
      libraryId: t.libraryId,
      name: 'Placeholder second',
      groups: [
        { name: 'Verse', slides: [{ elements: textSlide('s2', 'Placeholder second kept').elements }] },
      ],
    });
    const ids = [t.id, second];
    const before = ids.map((id) => t.presentations.content(id));
    const kept = t.revisions.keep(before.flatMap((rows) => (rows ? [rows] : [])));
    for (const id of ids) edit(t.presentations, new Revisions(), id, 'Placeholder replacement');
    const edited = ids.map((id) => t.presentations.content(id));
    t.changed.mockClear();
    const real = t.presentations.setContent.bind(t.presentations);
    let writes = 0;
    const refused = vi.spyOn(t.presentations, 'setContent').mockImplementation((rows) => {
      writes += 1;
      if (writes === 2) throw full();
      real(rows);
    });
    expect(attempt(() => t.call(IPC.library.restoreRevision, kept))).not.toMatchObject({ ok: true });
    refused.mockRestore();
    expect(
      ids.map((id) => t.presentations.content(id)),
      'nothing half put back',
    ).toEqual(edited);
    expect(t.changed).not.toHaveBeenCalled();
    expect(t.call(IPC.library.restoreRevision, kept)).toEqual({ ok: true, presentationId: t.id });
    expect(ids.map((id) => t.presentations.content(id))).toEqual(before);
    expect(t.changed).toHaveBeenCalledWith(ids);
  });
});
