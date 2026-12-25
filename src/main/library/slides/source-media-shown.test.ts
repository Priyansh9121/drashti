import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../../shared/bridge/ipc';
import type { EditSlidesResult, InsertPdfPagesResult } from '../../../shared/decks/slide-edit';
import { DEFAULT_THEME } from '../../../shared/slides/themes';
import { PresentationRepo } from '../../db/library/presentations';
import { SettingsRepo } from '../../db/base/settings';
import { sourceWrite } from '../../documents/source-write';
import { makeTestPdf } from '../../import/testing/make-pdf';
import { nativeSourceReader } from '../../import/testing/native-source-reader';
import { originalWorld } from '../../import/testing/original-fixture';
import { Revisions } from './revisions';
import { registerSlidesIpc } from './slides-ipc';
import { themeLook } from './themes';

/*
 * review3's S1 on F1 (alpha.27): Edit slides' source preparation and Insert PDF pages stage a deck's objects through
 * ImportedSlides' own MediaStore, by their bytes, as an import does, so a file deleted from Media comes back. Since F1
 * the operator window reads again only the presentations a change names: main is told (mediaShown, which Main wires
 * to mediaRemovalChanged, naming none), once for a preparation that brought one back, never for one that did not.
 * A generated PDF; placeholder names.
 */

const handlers = new Map<string, (...args: unknown[]) => unknown>();
vi.mock('../../ipc/handle', () => ({
  handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
    handlers.set(channel, fn);
  },
}));
beforeEach(() => handlers.clear());

const event = { sender: { id: 101, isDestroyed: () => false } } as never;
const call = async <T>(channel: string, ...args: unknown[]): Promise<T> => {
  const handler = handlers.get(channel);
  if (!handler) throw new Error('The real handler was not registered.');
  return (await handler(event, ...args)) as T;
};

async function world() {
  const w = originalWorld();
  try {
    const target = await w.importPdf();
    const file = join(w.externalDir, 'Placeholder objects.pdf');
    writeFileSync(
      file,
      makeTestPdf([
        {
          width: 480,
          height: 320,
          color: [30, 80, 120],
          text: 'Placeholder words',
          syntheticImage: { x: 360, y: 30, width: 60, height: 40 },
        },
      ]),
    );
    const source = await w.importPdf({ paths: [file] });
    const mediaShown = vi.fn();
    registerSlidesIpc({
      db: w.db,
      presentations: new PresentationRepo(w.db),
      revisions: new Revisions(),
      settings: new SettingsRepo(w.db),
      fromOperator: () => true,
      mayPrepareSource: () => true,
      choosePdfFile: () => Promise.resolve(file),
      sourceReader: nativeSourceReader,
      sourceWrite: sourceWrite(w.db),
      lookFor: (_theme, size) => themeLook({ ...DEFAULT_THEME }, size.width, size.height),
      changed: () => undefined,
      mediaShown,
    });
    const media = () => new Set(w.db.prepare('SELECT id FROM media').pluck().all() as string[]);
    const open = async (id: string) => {
      const opened = await call<EditSlidesResult>(IPC.library.slidesForEdit, id);
      if (!opened.ok) throw new Error(opened.message);
      return opened;
    };
    /** The target open in Edit slides; then the source PDF's objects staged (it opened too) and deleted from Media. */
    const ready = async () => {
      const editing = await open(target.id);
      const before = media();
      await open(source.id);
      const objects = JSON.stringify([...media()].filter((id) => !before.has(id)));
      expect(JSON.parse(objects), 'the source PDF’s objects, staged as media').not.toEqual([]);
      expect(mediaShown, 'new media: no other presentation shows it').not.toHaveBeenCalled();
      w.db
        .prepare(
          "UPDATE media SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id IN (SELECT value FROM json_each(?))",
        )
        .run(objects);
      const deleted = () =>
        w.db
          .prepare(
            'SELECT COUNT(*) FROM media WHERE deleted_at IS NOT NULL AND id IN (SELECT value FROM json_each(?))',
          )
          .pluck()
          .get(objects);
      expect(deleted()).toBeGreaterThan(0);
      return { editing, deleted };
    };
    return { w, target, source, mediaShown, open, ready };
  } catch (error) {
    w.clean();
    throw error;
  }
}

describe('media a deck’s preparation brings back, told to main (review3’s S1 on F1)', () => {
  it('Edit slides opening a deck: told once when its objects come back, not when none did', async () => {
    const t = await world();
    try {
      const { deleted } = await t.ready();
      await t.open(t.source.id);
      expect(deleted()).toBe(0);
      expect(t.mediaShown).toHaveBeenCalledOnce();
      await t.open(t.source.id);
      expect(t.mediaShown, 'prepared again, nothing brought back').toHaveBeenCalledOnce();
    } finally {
      t.w.clean();
    }
  });

  it('Insert pages from a PDF in the library: told once when its objects come back', async () => {
    const t = await world();
    try {
      const { editing, deleted } = await t.ready();
      const inserted = await call<InsertPdfPagesResult>(
        IPC.library.insertPdfPages,
        t.target.id,
        editing.stamp,
        t.source.id,
      );
      expect(inserted.ok).toBe(true);
      expect(deleted()).toBe(0);
      expect(t.mediaShown).toHaveBeenCalledOnce();
    } finally {
      t.w.clean();
    }
  });

  it('Insert pages from a PDF file: told once when its objects come back', async () => {
    const t = await world();
    try {
      const { editing, deleted } = await t.ready();
      const inserted = await call<InsertPdfPagesResult>(
        IPC.library.insertPdfFile,
        t.target.id,
        editing.stamp,
      );
      expect(inserted.ok).toBe(true);
      expect(deleted()).toBe(0);
      expect(t.mediaShown).toHaveBeenCalledOnce();
    } finally {
      t.w.clean();
    }
  });
});
