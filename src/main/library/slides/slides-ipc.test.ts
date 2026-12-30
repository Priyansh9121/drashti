import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EditSlidesResult, SaveSlidesResult } from '../../../shared/decks/slide-edit';
import { DEFAULT_THEME } from '../../../shared/slides/themes';
import { openDatabase } from '../../db/base/database';
import { PresentationRepo } from '../../db/library/presentations';
import { SettingsRepo } from '../../db/base/settings';
import { textSlide } from '../../engine/show/testing';
import { moveMedia } from '../../convert/plan/relink';
import { FileActions } from '../media/file-actions';
import { beginMediaRepointSession, recordMediaRepoint } from '../media/media-repoints';
import { Revisions } from './revisions';
import { registerSlidesIpc } from './slides-ipc';
import { themeLook } from './themes';

/*
 * The slide editor's guard (Sessions 31–36, TST-11's races): the editor saves only over the presentation it
 * opened. Whichever comes first, the editor's save or another change (an import, a theme), the
 * later one never quietly undoes the earlier: a save over a presentation changed since the editor opened it
 * is refused (changedElsewhere), even when the other change landed in the same millisecond as the opening.
 * Placeholder words only.
 */

const handlers = new Map<string, (...args: unknown[]) => unknown>();
vi.mock('../../ipc/handle', () => ({
  handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
    handlers.set(channel, fn);
  },
}));

const OPERATOR = {} as never;

function setup() {
  const db = openDatabase(':memory:');
  const presentations = new PresentationRepo(db);
  const lib = presentations.ensureLibrary('Placeholder');
  const id = presentations.insert({
    libraryId: lib,
    name: 'Placeholder',
    groups: [{ name: 'Verse', slides: [{ elements: textSlide('s1', 'Placeholder one').elements }] }],
  });
  const changed = vi.fn(),
    saved = vi.fn();
  registerSlidesIpc({
    db,
    presentations,
    revisions: new Revisions(),
    settings: new SettingsRepo(db),
    fromOperator: () => true,
    lookFor: (_theme, size) => themeLook({ ...DEFAULT_THEME }, size.width, size.height),
    changed,
    saved,
  });
  const call = (channel: string, ...args: unknown[]): unknown => handlers.get(channel)?.(OPERATOR, ...args);
  const open = () => {
    const r = call('library:slides-for-edit', id) as EditSlidesResult;
    if (!r.ok) throw new Error(r.message);
    return r;
  };
  const words = (r: EditSlidesResult & { ok: true }, text: string) => {
    const doc = structuredClone(r.doc);
    const box = doc.groups[0]?.slides[0]?.elements.find((e) => e.kind === 'text');
    if (box?.kind === 'text') {
      box.text = text;
      delete box.runs;
    }
    return doc;
  };
  const save = (r: EditSlidesResult & { ok: true }, text: string) =>
    call('library:save-slides', id, words(r, text), r.stamp) as SaveSlidesResult;
  /** Another change to the presentation (an import, a theme): its content written again. */
  const elsewhere = () => {
    const rows = presentations.content(id);
    if (!rows) throw new Error('gone');
    presentations.setContent(rows);
  };
  const stored = () => {
    const r = open();
    const box = r.doc.groups[0]?.slides[0]?.elements.find((e) => e.kind === 'text');
    return box?.kind === 'text' ? box.text : '';
  };
  const saveDoc = (r: EditSlidesResult & { ok: true }, doc: typeof r.doc) =>
    call('library:save-slides', id, doc, r.stamp) as SaveSlidesResult;
  return { db, id, open, save, saveDoc, elsewhere, stored, presentations, changed, saved };
}

beforeEach(() => {
  handlers.clear();
});

describe('the slide editor’s guard', () => {
  it('lets the operator save a chosen slide size as one revision', () => {
    const t = setup();
    try {
      const opened = t.open();
      expect(t.saveDoc(opened, { ...opened.doc, width: 1440, height: 1080 }).ok).toBe(true);
      expect(t.presentations.content(t.id)).toMatchObject({ width: 1440, height: 1080 });
    } finally {
      t.db.close();
    }
  });

  it('still refuses a stale size edit after another writer changes the presentation size', () => {
    const t = setup();
    try {
      const opened = t.open();
      const rows = t.presentations.content(t.id);
      if (!rows) throw new Error('no presentation');
      t.presentations.setContent({ ...rows, width: 1600, height: 900 });
      expect(t.saveDoc(opened, { ...opened.doc, width: 1440, height: 1080 })).toMatchObject({
        ok: false,
        changedElsewhere: true,
      });
      expect(t.presentations.content(t.id)).toMatchObject({ width: 1600, height: 900 });
    } finally {
      t.db.close();
    }
  });

  it('another change after the editor opened: the editor’s save is refused, and keeps nothing', () => {
    const t = setup();
    const opened = t.open();
    t.elsewhere();
    expect(t.save(opened, 'Placeholder from the editor')).toMatchObject({
      ok: false,
      changedElsewhere: true,
      // What "Save over the other change?" says (Session 55: Edit words went, so it is no longer named).
      message: 'This presentation was changed somewhere else since the editor opened it (an import, say).',
    });
    expect(t.stored()).toBe('Placeholder one');
  });

  it('the editor saving first: its words are kept, and its old stamp is no good after', () => {
    const t = setup();
    const opened = t.open();
    expect(t.save(opened, 'Placeholder from the editor')).toMatchObject({ ok: true });
    t.elsewhere();
    expect(t.stored()).toBe('Placeholder from the editor');
    expect(t.save(opened, 'Placeholder again')).toMatchObject({ ok: false, changedElsewhere: true });
  });

  it('another change in the same millisecond as the opening is still seen', () => {
    const t = setup();
    const opened = t.open();
    const at = (
      t.db.prepare('SELECT updated_at FROM presentations WHERE id = ?').get(t.id) as { updated_at: string }
    ).updated_at;
    t.elsewhere();
    // As if both landed in the same millisecond: the time the stamp was taken at is the time it says again.
    t.db.prepare('UPDATE presentations SET updated_at = ? WHERE id = ?').run(at, t.id);
    expect(t.save(opened, 'Placeholder from the editor')).toMatchObject({
      ok: false,
      changedElsewhere: true,
    });
  });

  it('renamed while the editor is open, its slides are saved all the same, under the new name', () => {
    const t = setup();
    const opened = t.open();
    // Not in the same millisecond as the opening.
    t.db.prepare("UPDATE presentations SET updated_at = '2026-01-02T03:04:05.000Z' WHERE id = ?").run(t.id);
    const reopened = t.open();
    const files = new FileActions(t.db, { mediaDir: '', livePresentation: () => null });
    expect(files.renamePresentation(t.id, 'Placeholder renamed')).toEqual({ ok: true });
    expect(t.save(reopened, 'Placeholder from the editor')).toMatchObject({ ok: true });
    expect(t.stored()).toBe('Placeholder from the editor');
    expect(t.open().doc.name).toBe('Placeholder renamed');
    expect(t.save(opened, 'Placeholder older')).toMatchObject({ ok: false, changedElsewhere: true });
  });

  it('a save the full drive refuses half way loses no word, tells nobody, and is kept when it is pressed again', () => {
    const t = setup();
    const opened = t.open();
    const before = t.presentations.content(t.id);
    // The old rows are out and the first new ones in when the drive is full.
    t.db.exec(
      "CREATE TEMP TRIGGER full BEFORE INSERT ON main.elements BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END",
    );
    expect(() => t.save(opened, 'Placeholder from the editor')).toThrow(/full/u);
    expect(t.presentations.content(t.id)).toEqual(before);
    expect(t.changed).not.toHaveBeenCalled();
    expect(t.saved).not.toHaveBeenCalled();
    t.db.exec('DROP TRIGGER full');
    expect(t.save(opened, 'Placeholder from the editor')).toMatchObject({ ok: true });
    expect(t.stored()).toBe('Placeholder from the editor');
    expect(t.changed).toHaveBeenCalledExactlyOnceWith([t.id]);
  });

  /** A video given while it was copied, and found then to be one the library had: its row goes (MediaStore.addStaged). */
  const twins = (db: ReturnType<typeof setup>['db']) => {
    const row = db.prepare("INSERT INTO media (id, name, kind, path) VALUES (?, 'Placeholder', 'video', ?)");
    row.run('had', 'ha/had.mp4');
    row.run('coming', '');
    return () => {
      recordMediaRepoint(db, 'coming', 'had');
      moveMedia(db, 'coming', 'had');
      db.prepare("DELETE FROM media WHERE id = 'coming'").run();
    };
  };

  it('words typed beside a video that turned out to be in the library already are saved, and the video with them (alpha.33)', () => {
    const t = setup();
    const merge = twins(t.db);
    const opened = t.open();
    const doc = structuredClone(opened.doc);
    const slide = doc.groups[0]?.slides[0];
    const box = slide?.elements.find((e) => e.kind === 'text');
    if (!slide || box?.kind !== 'text') throw new Error('no words');
    box.text = 'Placeholder typed';
    delete box.runs;
    slide.elements.push({ id: 'video', kind: 'video', frame: box.frame, mediaId: 'coming', fit: 'fit' });
    slide.cues.push({ id: 'cue', kind: 'background', label: '', mediaId: 'coming', props: '{}' });
    merge();
    expect(t.saveDoc(opened, doc)).toMatchObject({ ok: true });
    expect(t.stored()).toBe('Placeholder typed');
    const rows = t.presentations.content(t.id);
    expect(rows?.cues.map((c) => c.media_id)).toEqual(['had']);
    expect(rows?.elements.find((e) => e.kind === 'video')?.props).toContain('"mediaId":"had"');
  });

  it('Undo puts back slides whose video has become the library’s own since, and it is there after a restart', () => {
    const t = setup();
    const merge = twins(t.db);
    const opened = t.open();
    const doc = structuredClone(opened.doc);
    const slide = doc.groups[0]?.slides[0];
    const box = slide?.elements[0];
    if (!slide || !box) throw new Error('no slide');
    slide.elements.push({ id: 'video', kind: 'video', frame: box.frame, mediaId: 'coming', fit: 'fit' });
    slide.cues.push({ id: 'cue', kind: 'background', label: '', mediaId: 'coming', props: '{}' });
    expect(t.saveDoc(opened, doc)).toMatchObject({ ok: true });
    const kept = t.presentations.content(t.id);
    if (!kept) throw new Error('gone');
    merge();
    t.presentations.setContent(kept);
    beginMediaRepointSession(t.db);
    const rows = t.presentations.content(t.id);
    expect(rows?.cues.map((c) => c.media_id)).toEqual(['had']);
    expect(rows?.elements.find((e) => e.kind === 'video')?.props).toContain('"mediaId":"had"');
  });
});
