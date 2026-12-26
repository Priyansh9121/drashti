import { afterEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../../shared/bridge/ipc';
import { DEFAULT_THEME } from '../../../shared/slides/themes';
import { openDatabase, type Db } from '../../db/base/database';
import { PresentationRepo } from '../../db/library/presentations';
import { textSlide } from '../../engine/show/testing';
import { Revisions } from './revisions';
import { themeLook } from './themes';
import { registerWordsIpc } from '../words/words-ipc';

/*
 * What Drashti says when Undo of a kept change is refused (gatekeeper27 P5, the owner's O6 A): the library refusing
 * its write answers why, in the owner's words, and that the step stays for Undo again; the copies stay, so Undo again
 * works once the write can be made. The error's own words are never shown. Placeholder names only.
 */

const FULL = 'Could not undo: this computer’s drive is full. Free some space on it, then Undo again.';
const NOT_SAVED = 'Could not undo: the change couldn’t be saved. Undo again to try once more.';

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

/** A presentation whose words were edited, kept for Undo. */
function edited() {
  db = openDatabase(':memory:');
  const presentations = new PresentationRepo(db);
  const id = presentations.insert({
    libraryId: presentations.ensureLibrary('Default'),
    name: 'Placeholder kept',
    groups: [{ name: 'Verse', slides: [{ elements: textSlide('s1', 'Placeholder before').elements }] }],
  });
  const changed = vi.fn();
  const revisions = new Revisions();
  registerWordsIpc({
    db,
    presentations,
    revisions,
    fromOperator: () => true,
    lookFor: (_theme, size) => themeLook({ ...DEFAULT_THEME }, size.width, size.height),
    changed,
    styleNew: vi.fn(),
  });
  const call = (channel: string, ...args: unknown[]) => handlers.get(channel)?.({}, ...args);
  const before = presentations.content(id);
  if (!before) throw new Error('not in the library');
  // Its words changed and the copy from before kept, as every save of a presentation does.
  presentations.setContent({
    ...before,
    elements: before.elements.map((row) => ({
      ...row,
      props: row.props.replaceAll('Placeholder before', 'Placeholder after'),
    })),
  });
  expect(presentations.content(id)).not.toEqual(before);
  return { presentations, id, call, changed, before, revisionId: revisions.keep([before]) };
}

/** The answer, or 'threw' (today's refusal: the window is told nothing). */
const attempt = (run: () => unknown): unknown => {
  try {
    return run();
  } catch {
    return 'threw';
  }
};

describe('a refused Undo of a kept change says why, and stays for Undo again (P5)', () => {
  it.each([
    ['SQLITE_FULL', FULL],
    ['ENOSPC', FULL],
    ['SQLITE_BUSY', NOT_SAVED],
    [undefined, NOT_SAVED],
  ])('the library refuses with %s', (code, words) => {
    const t = edited();
    const after = t.presentations.content(t.id);
    const refusal = Object.assign(
      new Error('placeholder refusal at /placeholder/path'),
      code ? { code } : {},
    );
    const refused = vi.spyOn(t.presentations, 'setContent').mockImplementationOnce(() => {
      throw refusal;
    });
    expect(attempt(() => t.call(IPC.library.restoreRevision, t.revisionId))).toEqual({
      ok: false,
      again: true,
      message: words,
    });
    refused.mockRestore();
    expect(t.presentations.content(t.id), 'nothing put back').toEqual(after);
    expect(t.changed).not.toHaveBeenCalled();
    expect(t.call(IPC.library.restoreRevision, t.revisionId), 'Undo again').toEqual({
      ok: true,
      presentationId: t.id,
    });
    expect(t.presentations.content(t.id)).toEqual(t.before);
  });

  it('a damaged library refuses it every time: thrown on to its own words, where the step goes (ipc/handle.ts)', () => {
    const t = edited();
    vi.spyOn(t.presentations, 'setContent').mockImplementationOnce(() => {
      throw Object.assign(new Error('placeholder refusal'), { code: 'SQLITE_CORRUPT' });
    });
    expect(attempt(() => t.call(IPC.library.restoreRevision, t.revisionId))).toBe('threw');
  });

  it('control: nothing to undo any more is still main’s own answer, not one to try again', () => {
    const t = edited();
    expect(t.call(IPC.library.restoreRevision, t.revisionId)).toEqual({ ok: true, presentationId: t.id });
    expect(t.call(IPC.library.restoreRevision, t.revisionId)).toEqual({
      ok: false,
      message: 'There is nothing to undo there any more.',
    });
  });
});
