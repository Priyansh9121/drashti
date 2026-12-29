import type { MessageBoxOptions } from 'electron';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import type * as Fs from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { join, sep } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SCHEDULED_FOLDER } from '../../../shared/library/backups';
import { formatBytes } from '../../../shared/words/format';
import type { EditSlidesResult } from '../../../shared/decks/slide-edit';
import { DEFAULT_THEME } from '../../../shared/slides/themes';
import { BackupStopped, pooledBackup } from '../../backup/pooled';
import type { FromBackupWorker } from '../../backup/protocol';
import { readInWorker } from '../../backup/read-in-worker';
import { LATEST_VERSION, openDatabase } from '../../db/base/database';
import { PresentationRepo } from '../../db/library/presentations';
import { SettingsRepo } from '../../db/base/settings';
import { sourceWrite } from '../../documents/source-write';
import { makeTestPdf } from '../../import/testing/make-pdf';
import { nativeSourceReader } from '../../import/testing/native-source-reader';
import { bytesHash, originalWorld } from '../../import/testing/original-fixture';
import {
  applyPendingRestore,
  backupLibrary,
  checkBackup,
  copyLibrary,
  LIBRARY_FILE,
  readManifest,
  readNote,
  requestRestore,
  rollBackRestore,
  sameDisk,
} from '../backup/backup';
import { backUp, handBackupRunning, restore, type BackupUi } from '../backup/backup-ui';
import { namedOriginals } from './original-backup';
import { readPages } from '../pdf/pages';
import { Revisions } from '../slides/revisions';
import { registerSlidesIpc } from '../slides/slides-ipc';
import { themeLook } from '../slides/themes';

/** The media file another program holds now (alpha.31): it can be listed, not read. */
const locked = vi.hoisted(() => ({ end: '', removals: false, moments: 0, gone: '' }));
const inUse = vi.hoisted(
  () =>
    (path: unknown): Error | null =>
      locked.end && String(path).endsWith(locked.end)
        ? Object.assign(new Error('placeholder in use'), { code: 'EBUSY' })
        : null,
);
vi.mock('node:fs', async (original) => {
  const actual = await original<typeof Fs>();
  return {
    ...actual,
    createReadStream: (...args: Parameters<typeof actual.createReadStream>) => {
      const stream = actual.createReadStream(...args);
      const held = inUse(args[0]);
      if (held) stream.destroy(held);
      return stream;
    },
  };
});
vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof FsPromises>();
  return {
    ...actual,
    copyFile: async (...args: Parameters<typeof actual.copyFile>) => {
      const held = inUse(args[0]);
      if (held) throw held;
      if (locked.gone && String(args[0]).endsWith(locked.gone)) await actual.rm(args[0]);
      return actual.copyFile(...args);
    },
    rm: async (...args: Parameters<typeof actual.rm>) => {
      if (locked.removals || locked.moments-- > 0)
        throw Object.assign(new Error('placeholder in use'), { code: 'EBUSY' });
      return actual.rm(...args);
    },
  };
});

/* File > Back Up Library…'s questions, answered here: the folder, then the first button, the media as ticked. */
const dialogs = vi.hoisted(() => ({
  folder: '',
  media: false,
  /** 0 for the first button (Back Up, Restore and Restart), 1 for Cancel. */
  response: 0,
  /** These answers first, one for each question. */
  next: [] as number[],
  boxes: [] as { message?: string; detail?: string; checkboxLabel?: string }[],
}));
vi.mock('electron', () => ({
  dialog: {
    showOpenDialog: () => Promise.resolve({ canceled: false, filePaths: [dialogs.folder] }),
    showMessageBox: (...args: unknown[]) => {
      dialogs.boxes.push(args.at(-1) as MessageBoxOptions);
      return Promise.resolve({
        response: dialogs.next.shift() ?? dialogs.response,
        checkboxChecked: dialogs.media,
      });
    },
  },
}));
const handlers = new Map<string, (...args: unknown[]) => unknown>();
vi.mock('../../ipc/handle', () => ({
  handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
    handlers.set(channel, fn);
  },
}));
beforeEach(() => {
  handlers.clear();
  dialogs.boxes = [];
  dialogs.response = 0;
  dialogs.next = [];
});

const options = (mediaDir: string | null) => ({
  mediaDir,
  app: '1.0.0',
  schema: LATEST_VERSION,
  now: new Date(2026, 10, 2, 8, 0),
});
const hashInLibrary = (file: string, id: string) => {
  const db = openDatabase(file);
  try {
    return db.prepare('SELECT source_hash FROM presentations WHERE id = ?').pluck().get(id);
  } finally {
    db.close();
  }
};
const restoreOptions = () => ({ app: '1.0.0', schema: LATEST_VERSION, now: options(null).now });

type World = ReturnType<typeof originalWorld>;
/** A second generated PDF imported beside the fixture's, with a retained original of its own. */
async function importSecond(w: World) {
  const bytes = makeTestPdf([
    { width: 960, height: 540, color: [138, 58, 30], text: 'Placeholder second words' },
  ]);
  const hash = bytesHash(bytes);
  const file = join(w.externalDir, 'Placeholder second.pdf');
  writeFileSync(file, bytes);
  const summary = await w.runPdf({ paths: [file] });
  expect(summary.totals).toMatchObject({ imported: 1, failed: 0 });
  const relative = join('Originals', hash.slice(0, 2), `${hash}.pdf`);
  expect(bytesHash(readFileSync(join(w.mediaDir, relative)))).toBe(hash);
  return { bytes, hash, relative, listed: relative.split(sep).join('/') };
}
/** The same size, other bytes: an original damaged on the disk. */
const damage = (file: string) => {
  const bytes = readFileSync(file);
  bytes[bytes.length - 1] = (bytes.at(-1) ?? 0) ^ 0xff;
  writeFileSync(file, bytes);
};
const presentationName = (w: World, id: string) =>
  w.db.prepare('SELECT name FROM presentations WHERE id = ?').pluck().get(id) as string;
const pooledHooks = {
  gate: () => Promise.resolve(),
  throttle: () => Promise.resolve(),
  progress: () => undefined,
  cancelled: () => false,
  freeBytes: () => 1024 ** 4,
};
/** File > Back Up Library… as the menu runs it, into the world's drive; what it tells the operator. */
function backupUi(w: World, notices: string[], free?: number): BackupUi {
  dialogs.folder = w.drive;
  return {
    parent: () => null,
    db: w.db,
    userData: w.userData,
    mediaDir: w.mediaDir,
    version: '1.0.0',
    schema: LATEST_VERSION,
    notice: (text) => notices.push(text),
    progress: () => undefined,
    read: (file, readonly) => Promise.resolve(readPages(file, { readonly })),
    copy: (to) => copyLibrary(w.db.name, to),
    check: (folder) => Promise.resolve(checkBackup(folder, LATEST_VERSION)),
    showing: () => false,
    restart: () => undefined,
    log: { info: () => undefined, warn: () => undefined },
    ...(free === undefined ? {} : { freeBytes: () => free }),
  };
}

/* Original paths follow the provisional Media/Originals/hash fixture convention in original-fixture.ts. */
describe('required original bytes in backups', () => {
  it('includes originals in a library-only backup and restores them without the external source or optional media', async () => {
    const w = originalWorld();
    try {
      const imported = await w.importPdf();
      expect(imported.summary.totals).toMatchObject({ imported: 1, failed: 0 });
      w.arrangeOwnedBytes(); // Separate this backup failure from the importer-retention failure.
      expect(bytesHash(readFileSync(w.owned))).toBe(w.hash);
      const displayFiles = w.db.prepare("SELECT path FROM media WHERE path <> ''").pluck().all() as string[];
      expect(displayFiles).toHaveLength(1); // The real imported page PNG is optional display media.
      const optional = 'Placeholder optional picture.bin';
      writeFileSync(join(w.mediaDir, optional), Buffer.alloc(37, 4));
      const saved = await backupLibrary(w.db, w.drive, options(null));
      expect(hashInLibrary(join(saved.folder, LIBRARY_FILE), imported.id)).toBe(w.hash);
      const backedOriginal = join(saved.folder, 'Media', w.originalRelative);
      expect(existsSync(backedOriginal)).toBe(true);
      expect(bytesHash(readFileSync(backedOriginal))).toBe(w.hash);
      expect(existsSync(join(saved.folder, 'Media', optional))).toBe(false);
      for (const file of displayFiles) expect(existsSync(join(saved.folder, 'Media', file))).toBe(false);
      rmSync(w.source);
      const target = join(w.root, 'restored-library-only');
      mkdirSync(target);
      requestRestore(target, saved.folder);
      expect(applyPendingRestore(target, restoreOptions())).toMatchObject({ restored: true });
      expect(hashInLibrary(join(target, LIBRARY_FILE), imported.id)).toBe(w.hash);
      expect(bytesHash(readFileSync(join(target, 'Media', w.originalRelative)))).toBe(w.hash);
      expect(existsSync(join(target, 'Media', optional))).toBe(false);
      for (const file of displayFiles) expect(existsSync(join(target, 'Media', file))).toBe(false);
    } finally {
      w.clean();
    }
  });

  it('keeps original bytes for a document committed at the existing gate before the pooled DB snapshot', async () => {
    const w = originalWorld();
    try {
      // The first gate is after the current file list and before the DB snapshot. No timer race or backup mock.
      let id = '';
      let inserted = false;
      const made = await pooledBackup(
        {
          dbFile: w.dbFile,
          mediaDir: w.mediaDir,
          root: w.drive,
          keep: 2,
          app: '1.0.0',
          schema: LATEST_VERSION,
          now: options(null).now,
          reserveBytes: 0,
        },
        {
          gate: async () => {
            if (inserted) return;
            inserted = true;
            const imported = await w.importPdf();
            expect(imported.summary.totals).toMatchObject({ imported: 1, failed: 0 });
            id = imported.id;
            w.arrangeOwnedBytes();
            expect(bytesHash(readFileSync(w.owned))).toBe(w.hash);
            rmSync(w.source); // No generated external-file fallback can rescue the restored backup.
          },
          throttle: () => Promise.resolve(),
          progress: () => undefined,
          cancelled: () => false,
          freeBytes: () => 1024 ** 4,
        },
      );
      expect(inserted).toBe(true);
      expect(id).not.toBe('');
      const folder = join(w.drive, SCHEDULED_FOLDER, made.folder);
      // Prove the real migrated snapshot contains this document before checking its required source bytes.
      expect(hashInLibrary(join(folder, LIBRARY_FILE), id)).toBe(w.hash);
      // Old behavior lists [], then the gate imports, then the snapshot keeps its row but the manifest omits it.
      expect(readManifest(folder)).toContain(w.originalManifestPath);
      const poolOriginal = join(w.drive, SCHEDULED_FOLDER, 'Media', w.originalRelative);
      expect(bytesHash(readFileSync(poolOriginal))).toBe(w.hash);
      const target = join(w.root, 'restored-pooled');
      mkdirSync(target);
      requestRestore(target, folder);
      expect(applyPendingRestore(target, restoreOptions())).toMatchObject({ restored: true });
      expect(hashInLibrary(join(target, LIBRARY_FILE), id)).toBe(w.hash);
      expect(bytesHash(readFileSync(join(target, 'Media', w.originalRelative)))).toBe(w.hash);
    } finally {
      w.clean();
    }
  });
  it('merges originals-only restore into existing optional Media and preserves it through rollback', async () => {
    const w = originalWorld();
    try {
      await w.importPdf();
      w.arrangeOwnedBytes();
      const saved = await backupLibrary(w.db, w.drive, options(w.mediaDir));
      const noteFile = join(saved.folder, 'backup.json');
      const note = JSON.parse(readFileSync(noteFile, 'utf8')) as Record<string, unknown>;
      writeFileSync(
        noteFile,
        JSON.stringify({
          ...note,
          media: false,
          originals: { version: 1, files: [{ sha256: w.hash, ext: 'pdf', bytes: w.bytes.length }] },
        }),
      );
      const target = join(w.root, 'populated-restore');
      mkdirSync(join(target, 'Media'), { recursive: true });
      const current = openDatabase(join(target, LIBRARY_FILE));
      current.close();
      const optional = join(target, 'Media', 'Placeholder current picture.bin');
      const unchanged = Buffer.from('generated optional bytes');
      writeFileSync(optional, unchanged);
      requestRestore(target, saved.folder);
      const restored = applyPendingRestore(target, restoreOptions());
      expect(restored).toMatchObject({ restored: true, media: false });
      expect(existsSync(optional)).toBe(true);
      expect(readFileSync(optional)).toEqual(unchanged);
      expect(bytesHash(readFileSync(join(target, 'Media', w.originalRelative)))).toBe(w.hash);
      if (!restored.restored) throw new Error('The generated original backup was not restored.');
      expect(rollBackRestore(target, restored.keptIn, { now: options(null).now })).toMatchObject({
        ok: true,
      });
      expect(readFileSync(optional)).toEqual(unchanged);
    } finally {
      w.clean();
    }
  });
});

/*
 * alpha.15: one retained original that is missing or damaged never stops a backup. The library and everything
 * else are backed up; the original is left out, its note says which, and the operator is told once it has
 * finished. Such a backup restores, and a bad original in the library being restored over never stops it.
 */
describe('a missing or damaged original never stops a backup or a restore', () => {
  it('(a) backs up the library and the other originals when one original is missing, and says which was left out', async () => {
    const w = originalWorld();
    try {
      const first = await w.importPdf();
      w.arrangeOwnedBytes();
      const second = await importSecond(w);
      const name = presentationName(w, first.id);
      rmSync(w.owned);
      const saved = await backupLibrary(w.db, w.drive, options(null));
      expect(hashInLibrary(join(saved.folder, LIBRARY_FILE), first.id)).toBe(w.hash);
      expect(bytesHash(readFileSync(join(saved.folder, 'Media', second.relative)))).toBe(second.hash);
      expect(existsSync(join(saved.folder, 'Media', w.originalRelative))).toBe(false);
      const leftOut = [{ sha256: w.hash, ext: 'pdf', bytes: w.bytes.length, name }];
      expect(readNote(saved.folder)).toMatchObject({
        media: false,
        originals: { version: 1, files: [{ sha256: second.hash, ext: 'pdf', bytes: second.bytes.length }] },
        originalsLeftOut: leftOut,
      });
      expect(saved).toMatchObject({ originalsLeftOut: leftOut });
      expect(checkBackup(saved.folder, LATEST_VERSION)).toMatchObject({ ok: true, media: false });

      // File > Back Up Library… tells the operator once it has finished, in plain words.
      const notices: string[] = [];
      await backUp(backupUi(w, notices));
      expect(notices).toHaveLength(1);
      expect(notices[0]).toMatch(/^Library backed up to /u);
      expect(notices[0]).toContain(
        `1 original document was missing or damaged, so it isn’t in this backup: “${name}”. Its slides are in the backup.`,
      );
    } finally {
      w.clean();
    }
  });

  it('(b) leaves a damaged original out of a backup with the media, and keeps every other media file', async () => {
    const w = originalWorld();
    try {
      const first = await w.importPdf();
      w.arrangeOwnedBytes();
      const second = await importSecond(w);
      const name = presentationName(w, first.id);
      damage(w.owned);
      const optional = 'Placeholder optional picture.bin';
      writeFileSync(join(w.mediaDir, optional), Buffer.alloc(37, 4));
      const saved = await backupLibrary(w.db, w.drive, options(w.mediaDir));
      expect(hashInLibrary(join(saved.folder, LIBRARY_FILE), first.id)).toBe(w.hash);
      expect(bytesHash(readFileSync(join(saved.folder, 'Media', second.relative)))).toBe(second.hash);
      // The damaged copy is not kept in the backup as if it were the original.
      expect(existsSync(join(saved.folder, 'Media', w.originalRelative))).toBe(false);
      // Both generated PDFs draw the same page picture, kept once.
      const pictures = w.db.prepare("SELECT path FROM media WHERE path <> ''").pluck().all() as string[];
      expect(pictures.length).toBeGreaterThan(0);
      for (const file of [...pictures, optional])
        expect(existsSync(join(saved.folder, 'Media', file))).toBe(true);
      // The damaged copy taken with the media is not counted either: the pictures, the other original, and this.
      expect(saved.mediaFiles).toBe(pictures.length + 2);
      expect(readNote(saved.folder)).toMatchObject({
        media: true,
        originals: { files: [{ sha256: second.hash }] },
        originalsLeftOut: [{ sha256: w.hash, ext: 'pdf', bytes: w.bytes.length, name }],
      });
      expect(saved.originalsLeftOut).toHaveLength(1);
      expect(checkBackup(saved.folder, LATEST_VERSION)).toMatchObject({ ok: true, media: true });
    } finally {
      w.clean();
    }
  });

  it('(c) makes a scheduled backup without an original that has no whole copy anywhere, and copies a whole original over a damaged copy in the pool', async () => {
    const w = originalWorld();
    try {
      const first = await w.importPdf();
      w.arrangeOwnedBytes();
      const second = await importSecond(w);
      const name = presentationName(w, first.id);
      const run = (day: number) =>
        pooledBackup(
          {
            dbFile: w.dbFile,
            mediaDir: w.mediaDir,
            root: w.drive,
            keep: 3,
            app: '1.0.0',
            schema: LATEST_VERSION,
            now: new Date(2026, 10, day, 8, 0),
            reserveBytes: 0,
          },
          pooledHooks,
        );
      await run(2);
      const scheduled = join(w.drive, SCHEDULED_FOLDER);
      const pool = join(scheduled, 'Media');
      expect(bytesHash(readFileSync(join(pool, second.relative)))).toBe(second.hash);
      // Since then: the fixture's original gone from the library and its pool copy damaged (so no whole copy is
      // left anywhere), and the pool's copy of the other damaged.
      rmSync(w.owned);
      damage(join(pool, w.originalRelative));
      damage(join(pool, second.relative));
      const made = await run(3);
      const folder = join(scheduled, made.folder);
      expect(made).toMatchObject({
        originalsLeftOut: [{ sha256: w.hash, ext: 'pdf', bytes: w.bytes.length, name }],
      });
      expect(hashInLibrary(join(folder, LIBRARY_FILE), first.id)).toBe(w.hash);
      // The damaged pool copy was not used: a whole one from the library took its place.
      expect(bytesHash(readFileSync(join(pool, second.relative)))).toBe(second.hash);
      expect(readManifest(folder)).toContain(second.listed);
      expect(readManifest(folder)).not.toContain(w.originalManifestPath);
      expect(readNote(folder)).toMatchObject({
        scheduled: true,
        originals: { files: [{ sha256: second.hash }] },
        originalsLeftOut: [{ sha256: w.hash, name }],
      });
      expect(checkBackup(folder, LATEST_VERSION)).toMatchObject({ ok: true, media: true });
    } finally {
      w.clean();
    }
  });

  it('(d) restores a backup that left an original out; its editor says the original is missing and nothing changes', async () => {
    const w = originalWorld();
    try {
      const first = await w.importPdf();
      w.arrangeOwnedBytes();
      const second = await importSecond(w);
      const name = presentationName(w, first.id);
      rmSync(w.owned);
      const saved = await backupLibrary(w.db, w.drive, options(null));
      expect(checkBackup(saved.folder, LATEST_VERSION)).toMatchObject({
        ok: true,
        media: false,
        originals: { set: { files: [{ sha256: second.hash }] } },
      });
      // File > Restore Library… says so before it is restored (answered Cancel here).
      const notices: string[] = [];
      const ui = backupUi(w, notices);
      dialogs.folder = saved.folder;
      dialogs.response = 1;
      await restore(ui);
      expect(dialogs.boxes[0]?.detail).toContain(
        `1 original document was missing or damaged, so it isn’t in this backup: “${name}”. Its slides are in the backup.`,
      );
      expect(dialogs.boxes[0]?.detail).toContain('the screens go black while it restarts');
      expect(notices).toEqual([]);
      const target = join(w.root, 'restored-left-out');
      mkdirSync(target);
      requestRestore(target, saved.folder);
      expect(applyPendingRestore(target, restoreOptions())).toMatchObject({ restored: true, media: false });
      expect(hashInLibrary(join(target, LIBRARY_FILE), first.id)).toBe(w.hash);
      expect(bytesHash(readFileSync(join(target, 'Media', second.relative)))).toBe(second.hash);
      expect(existsSync(join(target, 'Media', w.originalRelative))).toBe(false);

      // As in a library whose original went missing: the editor opens, says so, and playback is unchanged.
      const db = openDatabase(join(target, LIBRARY_FILE));
      try {
        const presentations = new PresentationRepo(db);
        const playback = presentations.content(first.id);
        expect(playback?.slides).toHaveLength(1);
        registerSlidesIpc({
          db,
          presentations,
          revisions: new Revisions(),
          settings: new SettingsRepo(db),
          fromOperator: () => true,
          mayPrepareSource: () => true,
          sourceReader: nativeSourceReader,
          sourceWrite: sourceWrite(db),
          lookFor: (_theme, size) => themeLook({ ...DEFAULT_THEME }, size.width, size.height),
          changed: () => {
            throw new Error('Opening must not publish a saved content change.');
          },
        });
        const open = handlers.get('library:slides-for-edit');
        if (!open) throw new Error('The editor-open handler was not registered.');
        const opened = (await open({}, first.id)) as EditSlidesResult;
        if (!opened.ok) throw new Error(opened.message);
        // Its one source note, in whatever words the editor uses: missing or damaged, put back from a backup.
        expect(opened.sourceIssues).toHaveLength(1);
        expect(opened.sourceIssues?.[0]).toMatch(/missing or damaged\b.*\bfrom a backup/u);
        expect(presentations.content(first.id)).toEqual(playback);
      } finally {
        db.close();
      }
    } finally {
      w.clean();
    }
  });

  it('(e) restores a library-only backup over a library whose own originals are damaged or missing', async () => {
    const w = originalWorld();
    try {
      await w.importPdf();
      w.arrangeOwnedBytes();
      const second = await importSecond(w);
      const saved = await backupLibrary(w.db, w.drive, options(null));
      w.db.close();
      // Since the backup: the library's copy of one original damaged, the other gone.
      damage(w.owned);
      rmSync(join(w.mediaDir, second.relative));
      requestRestore(w.userData, saved.folder);
      const restored = applyPendingRestore(w.userData, restoreOptions());
      expect(restored).toMatchObject({ restored: true, media: false, originalsNotKept: 2 });
      // The backup's whole originals are the library's again.
      expect(bytesHash(readFileSync(w.owned))).toBe(w.hash);
      expect(bytesHash(readFileSync(join(w.mediaDir, second.relative)))).toBe(second.hash);
      // The library from before is kept, says what it lacks, and is still a backup that can be restored.
      if (!restored.restored) throw new Error('The generated library was not restored.');
      const kept = join(w.userData, 'Backups', restored.keptIn);
      expect(
        readNote(kept)
          ?.originalsLeftOut?.map((o) => o.sha256)
          .sort(),
      ).toEqual([w.hash, second.hash].sort());
      expect(checkBackup(kept, LATEST_VERSION)).toMatchObject({ ok: true, media: false });
    } finally {
      w.clean();
    }
  });

  it('names a left-out original by its presentation, else by the presentation using its pages, else not at all', async () => {
    const w = originalWorld();
    try {
      const first = await w.importPdf();
      const name = presentationName(w, first.id);
      const original = { sha256: w.hash, ext: 'pdf' as const, bytes: w.bytes.length };
      expect(namedOriginals(w.dbFile, [original])).toEqual([{ ...original, name }]);
      // Not imported from it (no source hash): the presentation whose pages come from it.
      w.db.prepare('UPDATE presentations SET source_hash = NULL WHERE id = ?').run(first.id);
      expect(namedOriginals(w.dbFile, [original])).toEqual([{ ...original, name }]);
      // Nothing that names it, or a library that cannot be read: no name (the words say what kind it is).
      const unknown = { ...original, sha256: 'ab'.repeat(32) };
      expect(namedOriginals(w.dbFile, [unknown])).toEqual([unknown]);
      expect(namedOriginals(join(w.root, 'no library here.sqlite'), [original])).toEqual([original]);
    } finally {
      w.clean();
    }
  });

  it('keeps listing the shared folder’s whole copy when the library’s original is lost, so pruning never takes the last one', async () => {
    const w = originalWorld();
    try {
      const first = await w.importPdf();
      w.arrangeOwnedBytes();
      const keep = 2;
      const run = (day: number) =>
        pooledBackup(
          {
            dbFile: w.dbFile,
            mediaDir: w.mediaDir,
            root: w.drive,
            keep,
            app: '1.0.0',
            schema: LATEST_VERSION,
            now: new Date(2026, 10, day, 8, 0),
            reserveBytes: 0,
          },
          pooledHooks,
        );
      await run(1);
      const scheduled = join(w.drive, SCHEDULED_FOLDER);
      const shared = join(scheduled, 'Media', w.originalRelative);
      // Damaged in the library since (cut short: another size), and then gone: never copied over the whole one.
      writeFileSync(w.owned, w.bytes.subarray(0, 100));
      let newest = await run(2);
      expect(bytesHash(readFileSync(shared))).toBe(w.hash);
      rmSync(w.owned);
      for (let day = 3; day <= keep + 2; day++) newest = await run(day);
      // keep + 1 backups since the first: it is pruned, and the shared copy is still there, listed by the newest.
      expect(readdirSync(scheduled).filter((name) => name.startsWith('Drashti backup'))).toHaveLength(keep);
      expect(bytesHash(readFileSync(shared))).toBe(w.hash);
      const folder = join(scheduled, newest.folder);
      expect(readManifest(folder)).toContain(w.originalManifestPath);
      expect(readNote(folder)).toMatchObject({ originals: { files: [{ sha256: w.hash }] } });
      expect(readNote(folder)?.originalsLeftOut).toBeUndefined();
      expect(newest.originalsLeftOut).toBeUndefined();
      expect(checkBackup(folder, LATEST_VERSION)).toMatchObject({ ok: true, media: true });
      // Restoring the newest brings the original back.
      const target = join(w.root, 'restored-carried');
      mkdirSync(target);
      requestRestore(target, folder);
      expect(applyPendingRestore(target, restoreOptions())).toMatchObject({ restored: true, media: true });
      expect(bytesHash(readFileSync(join(target, 'Media', w.originalRelative)))).toBe(w.hash);
      expect(hashInLibrary(join(target, LIBRARY_FILE), first.id)).toBe(w.hash);
    } finally {
      w.clean();
    }
  });

  it('says in plain words that a backup whose own copy of an original is damaged cannot be restored, and changes nothing', async () => {
    const w = originalWorld();
    try {
      await w.importPdf();
      w.arrangeOwnedBytes();
      const saved = await backupLibrary(w.db, w.drive, options(null));
      damage(join(saved.folder, 'Media', w.originalRelative));
      // Its size is right, so the check before the restart passes; the restore reads every byte.
      expect(checkBackup(saved.folder, LATEST_VERSION)).toMatchObject({ ok: true });
      const target = join(w.root, 'restore-damaged-backup');
      mkdirSync(target);
      openDatabase(join(target, LIBRARY_FILE)).close();
      const before = readFileSync(join(target, LIBRARY_FILE));
      requestRestore(target, saved.folder);
      expect(applyPendingRestore(target, restoreOptions())).toEqual({
        restored: false,
        code: 'copy-failed',
        message:
          'The library was not restored: an original document in that backup (a PDF or PowerPoint file kept for editing) is damaged, so the backup cannot be restored whole. The library is as it was: choose another backup to restore.',
      });
      expect(readFileSync(join(target, LIBRARY_FILE))).toEqual(before);
      expect(existsSync(join(target, 'Media.restoring'))).toBe(false);
    } finally {
      w.clean();
    }
  });

  it('keeps the library from before a restore with media without claiming an original it had already lost', async () => {
    const w = originalWorld();
    try {
      await w.importPdf();
      w.arrangeOwnedBytes();
      const saved = await backupLibrary(w.db, w.drive, options(w.mediaDir));
      w.db.close();
      rmSync(w.owned);
      requestRestore(w.userData, saved.folder);
      const restored = applyPendingRestore(w.userData, restoreOptions());
      expect(restored).toMatchObject({ restored: true, media: true, originalsNotKept: 1 });
      if (!restored.restored) throw new Error('The generated library was not restored.');
      // The backup's whole original is the library's again.
      expect(bytesHash(readFileSync(w.owned))).toBe(w.hash);
      const kept = join(w.userData, 'Backups', restored.keptIn);
      expect(readNote(kept)).toMatchObject({
        media: true,
        originalsLeftOut: [{ sha256: w.hash, ext: 'pdf', bytes: w.bytes.length }],
      });
      expect(readNote(kept)?.originals).toBeUndefined();
      expect(checkBackup(kept, LATEST_VERSION)).toMatchObject({ ok: true, media: true });
    } finally {
      w.clean();
    }
  });

  it('(f) counts the originals with the library in the size shown and in the room a backup needs', async () => {
    const w = originalWorld();
    try {
      await w.importPdf();
      w.arrangeOwnedBytes();
      const second = await importSecond(w);
      const size = (file: string) => (existsSync(file) ? statSync(file).size : 0);
      const libraryBytes = size(w.dbFile) + size(`${w.dbFile}-wal`);
      const originalBytes = w.bytes.length + second.bytes.length;
      const reserve = sameDisk(w.drive, w.userData) ? 2 * 1024 ** 3 : 64 * 1024 * 1024;

      // The library only: one byte short of the library and its originals.
      dialogs.media = false;
      const notices: string[] = [];
      await backUp(backupUi(w, notices, reserve + libraryBytes + originalBytes - 1));
      expect(dialogs.boxes[0]?.detail).toContain(
        `settings, and 2 original documents kept for editing (${formatBytes(libraryBytes + originalBytes)}).`,
      );
      expect(dialogs.boxes[1]).toMatchObject({ message: 'There is not enough room there' });
      expect(dialogs.boxes[1]?.detail).toContain(`needs ${formatBytes(libraryBytes + originalBytes)}`);
      expect(notices).toEqual([]);

      // With the media: the originals are counted once, with the library (the media box leaves them out).
      dialogs.boxes = [];
      dialogs.media = true;
      const media = w.db.prepare("SELECT path FROM media WHERE path <> ''").pluck().all() as string[];
      const mediaBytes = media.reduce((sum, file) => sum + size(join(w.mediaDir, file)), 0);
      await backUp(backupUi(w, notices, reserve + libraryBytes + originalBytes + mediaBytes));
      expect(dialogs.boxes[0]?.checkboxLabel).toContain(`(${formatBytes(mediaBytes)})`);
      expect(dialogs.boxes).toHaveLength(1);
      expect(notices).toHaveLength(1);
      expect(notices[0]).toMatch(/^Library backed up to /u);
    } finally {
      dialogs.media = false;
      w.clean();
    }
  });
});

describe('a backup chosen to be restored is read as the show goes on (alpha.31)', () => {
  it.each([
    ['a quick reading asks nothing more', 1000, true, 1, true],
    ['a long one, and nothing on the screens: nothing more', 30_000, false, 1, true],
    ['a long one, and something is on them now: asked again before they go black', 30_000, true, 2, false],
  ])('%s', async (_, ms, showing, boxes, restarted) => {
    const w = originalWorld();
    const now = vi.spyOn(Date, 'now');
    try {
      const notices: string[] = [];
      await backUp(backupUi(w, notices));
      const [folder = ''] = readdirSync(w.drive);
      const ui = backupUi(w, notices);
      dialogs.folder = join(w.drive, folder);
      dialogs.boxes = [];
      dialogs.next = [0, 1];
      const restart = vi.fn();
      const read = (file: string, readonly: boolean) => {
        now.mockReturnValue(Date.now() + ms);
        return Promise.resolve(readPages(file, { readonly }));
      };
      await restore({ ...ui, read, restart, showing: () => showing });
      expect(dialogs.boxes).toHaveLength(boxes);
      expect(restart).toHaveBeenCalledTimes(restarted ? 1 : 0);
      expect(existsSync(join(w.userData, 'restore-request.json')), 'asked of the next start').toBe(restarted);
    } finally {
      now.mockRestore();
      w.clean();
    }
  });
});

describe('a media file that cannot be read stops no backup made by hand (alpha.31)', () => {
  it('the others go, and it is told by its name, with an original left out', async () => {
    const w = originalWorld();
    try {
      await w.importPdf();
      w.arrangeOwnedBytes();
      const second = await importSecond(w);
      rmSync(join(w.mediaDir, second.relative));
      w.db
        .prepare("INSERT INTO media (id, kind, name, path) VALUES ('held', 'video', ?, 'ab/held.mp4')")
        .run('Placeholder arti');
      // Imported with 128 bytes, or 64: the first was cut short since.
      const row = w.db.prepare(
        "INSERT INTO media (id, kind, name, path, bytes) VALUES (?, 'video', ?, ?, ?)",
      );
      row.run('cut', 'Placeholder katha', 'ab/cut.mp4', 128);
      row.run('other', 'Placeholder whole', 'ab/other.mp4', 64);
      mkdirSync(join(w.mediaDir, 'ab'), { recursive: true });
      writeFileSync(join(w.mediaDir, 'ab', 'held.mp4'), Buffer.alloc(64, 1));
      writeFileSync(join(w.mediaDir, 'ab', 'other.mp4'), Buffer.alloc(64, 2));
      writeFileSync(join(w.mediaDir, 'ab', 'cut.mp4'), Buffer.alloc(64, 3));
      locked.end = 'held.mp4';
      dialogs.media = true;
      const notices: string[] = [];
      await backUp(backupUi(w, notices));
      expect(notices).toEqual([
        expect.stringMatching(
          /^Library backed up to .+, but 1 original document was missing or damaged, .+ 1 media file could not be read, so it is not in this backup: “Placeholder arti”\. The next backup tries again\. 1 media file is damaged in this backup, as no whole copy of it could be taken from this computer: “Placeholder katha”\.$/u,
        ),
      ]);
      const [folder = ''] = readdirSync(w.drive);
      expect(readdirSync(join(w.drive, folder, 'Media', 'ab'))).toEqual(['cut.mp4', 'other.mp4']);
      expect(checkBackup(join(w.drive, folder), LATEST_VERSION)).toMatchObject({ ok: true, media: true });
      // Asked for again, it says so before anything is restored.
      const ui = backupUi(w, notices);
      dialogs.folder = join(w.drive, folder);
      dialogs.boxes = [];
      dialogs.response = 1;
      await restore(ui);
      expect(dialogs.boxes).toHaveLength(1);
      expect(dialogs.boxes[0]?.detail).toContain(
        '\n\n1 media file could not be read, so it is not in this backup: “Placeholder arti”.\n\n',
      );
    } finally {
      locked.end = '';
      dialogs.media = false;
      w.clean();
    }
  });

  it('one that is gone once its turn comes is not in it, nor counted, nor an empty file of its name', async () => {
    const w = originalWorld();
    try {
      writeFileSync(join(w.mediaDir, 'gone.mp4'), Buffer.alloc(64, 1));
      writeFileSync(join(w.mediaDir, 'other.mp4'), Buffer.alloc(64, 2));
      locked.gone = 'gone.mp4';
      const made = await backupLibrary(w.db, w.drive, options(w.mediaDir));
      expect(made.mediaFiles).toBe(1);
      expect(made.mediaUnread).toBeUndefined();
      expect(readdirSync(join(made.folder, 'Media'))).toEqual(['other.mp4']);
    } finally {
      locked.gone = '';
      w.clean();
    }
  });

  it('nor does its half copy, held for a moment on Windows: it goes, and the others are there', async () => {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    const w = originalWorld();
    try {
      writeFileSync(join(w.mediaDir, 'held.mp4'), Buffer.alloc(64, 1));
      writeFileSync(join(w.mediaDir, 'other.mp4'), Buffer.alloc(64, 2));
      locked.end = 'held.mp4';
      // Longer than a small file's own waits (175 ms) last.
      locked.moments = 4;
      Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
      const made = await backupLibrary(w.db, w.drive, options(w.mediaDir));
      expect(made).toMatchObject({ mediaFiles: 1, mediaUnread: ['held.mp4'] });
      expect(readdirSync(join(made.folder, 'Media'))).toEqual(['other.mp4']);
    } finally {
      if (platform) Object.defineProperty(process, 'platform', platform);
      Object.assign(locked, { end: '', moments: 0 });
      w.clean();
    }
  });
});

describe('a backup made by hand that did not finish (alpha.31)', () => {
  it.each([
    ['ENOSPC', false],
    ['ENOSPC', true],
    ['EIO', true],
  ])('says what is left there (%s, held: %s)', async (code, removals) => {
    const w = originalWorld();
    try {
      const notices: string[] = [];
      const read = () => Promise.reject(Object.assign(new Error('placeholder stop'), { code }));
      locked.removals = removals;
      await backUp({ ...backupUi(w, notices), read });
      const [left] = readdirSync(w.drive);
      expect(left === undefined, 'nothing is left where it can be removed').toBe(!removals);
      expect(notices).toEqual([
        expect.stringContaining(
          left ? `Delete “${left}” there: it is not whole.` : 'Nothing was left there.',
        ),
      ]);
    } finally {
      locked.removals = false;
      w.clean();
    }
  });
});

/* alpha.31: File > Back Up Library… reads its copy back as a scheduled backup does, with the same words. */
describe('a backup made by hand is read back', () => {
  it('a damaged library: no backup of it, the older one as it was, and a copy only for its repair', async () => {
    const w = originalWorld();
    try {
      const repo = new PresentationRepo(w.db);
      const libraryId = repo.ensureLibrary('Default');
      w.db.transaction(() => {
        for (let n = 0; n < 60; n++)
          repo.insert({
            libraryId,
            name: `Placeholder ${String(n)}`,
            notes: 'placeholder '.repeat(2000),
            groups: [],
          });
      })();
      const notices: string[] = [];
      await backUp(backupUi(w, notices));
      expect(notices).toEqual([expect.stringMatching(/^Library backed up to /u)]);
      const good = readdirSync(w.drive);
      expect(good).toHaveLength(1);

      // Pages in its middle spoiled as a failing disk does it, under a library that is open.
      w.db.pragma('wal_checkpoint(TRUNCATE)');
      const size = statSync(w.dbFile).size;
      const bytes = readFileSync(w.dbFile);
      bytes.fill(7, Math.floor(size / 2 / 4096) * 4096, Math.floor(size / 2 / 4096) * 4096 + 40 * 4096);
      writeFileSync(w.dbFile, bytes);
      // Nothing of it kept in memory from before.
      w.db.pragma('shrink_memory');
      dialogs.boxes = [];
      // The question first, then the damaged library's: Close.
      dialogs.next = [0, 1];
      await backUp(backupUi(w, notices));
      expect(dialogs.boxes.at(-1)).toMatchObject({
        message: 'Nothing was backed up',
        detail: expect.stringContaining('The library file is damaged, so nothing was backed up') as string,
      });
      expect(readdirSync(w.drive)).toEqual(good);
      expect(notices).toHaveLength(1);

      dialogs.next = [0, 0];
      const copying = backUp(backupUi(w, notices));
      let held = false;
      while (!notices.at(-1)?.includes('for its repair only')) {
        if (readdirSync(w.drive).some((name) => name.startsWith('Drashti damaged')))
          held ||= handBackupRunning();
        await new Promise((resolve) => setImmediate(resolve));
      }
      await copying;
      expect(held, 'no restore may restart Drashti in the middle of it').toBe(true);
      const [copy = ''] = readdirSync(w.drive).filter((name) => !good.includes(name));
      expect(copy).toMatch(/^Drashti damaged library /u);
      expect(existsSync(join(w.drive, copy, LIBRARY_FILE))).toBe(true);
      expect(checkBackup(join(w.drive, copy), LATEST_VERSION), 'never restored').toMatchObject({ ok: false });
      expect(checkBackup(join(w.drive, good[0] ?? ''), LATEST_VERSION)).toMatchObject({ ok: true });
    } finally {
      w.clean();
    }
  });

  it('a copy the drive spoiled, of a whole library: not kept, and the drive is to blame', async () => {
    const w = originalWorld();
    try {
      const notices: string[] = [];
      await backUp({
        ...backupUi(w, notices),
        read: (file) => {
          if (file.startsWith(w.drive)) writeFileSync(file, 'placeholder rubbish '.repeat(500));
          return Promise.resolve(readPages(file));
        },
      });
      expect(notices).toEqual([expect.stringContaining('The library itself is whole')]);
      expect(readdirSync(w.drive)).toEqual([]);
    } finally {
      w.clean();
    }
  });

  it('the check’s answer, its words and a check that dies each come back from the backup worker', async () => {
    const worker = (answer: FromBackupWorker | null) => {
      const heard: { message: (message: FromBackupWorker) => void; exit: (code: number) => void } = {
        message: () => undefined,
        exit: () => undefined,
      };
      return {
        post: () => {
          if (answer) heard.message(answer);
          else heard.exit(1);
        },
        onMessage: (listener: (message: FromBackupWorker) => void) => void (heard.message = listener),
        onExit: (listener: (code: number) => void) => void (heard.exit = listener),
        kill: () => undefined,
      };
    };
    await expect(readInWorker(worker({ type: 'read', pages: 'indexes' }), 'a', true)).resolves.toBe(
      'indexes',
    );
    const gone = readInWorker(worker({ type: 'failed', code: 'ENOENT', message: 'placeholder' }), 'a', true);
    await expect(gone).rejects.toBeInstanceOf(BackupStopped);
    await expect(gone).rejects.toMatchObject({ code: 'ENOENT', message: 'placeholder' });
    await expect(readInWorker(worker(null), 'a', true)).rejects.toThrow('stopped before its answer');
  });

  it('a damaged backup may be tried when it is the only one; a stick that cannot be read is not called damaged', async () => {
    const w = originalWorld();
    try {
      const notices: string[] = [];
      let restarts = 0;
      const progress: unknown[] = [];
      const ui = {
        ...backupUi(w, notices),
        restart: () => (restarts += 1),
        progress: (now: unknown) => progress.push(now),
      };
      const { folder } = await backupLibrary(w.db, w.drive, options(null));
      dialogs.folder = folder;
      const request = join(w.userData, 'restore-request.json');
      const damagedOnes = { ...ui, read: () => Promise.resolve('damaged' as const) };

      dialogs.next = [0, 1];
      await restore(damagedOnes);
      expect(dialogs.boxes.at(-1)).toMatchObject({
        message: 'Part of the library in that backup is damaged',
        buttons: ['Try It', 'Cancel'],
        defaultId: 1,
      });
      expect([existsSync(request), restarts], 'Cancel').toEqual([false, 0]);
      expect(progress, 'said while it reads, and gone after').toEqual([
        { label: 'Reading the backup…', fraction: 0 },
        null,
      ]);

      dialogs.next = [0, 0];
      await restore(damagedOnes);
      expect(JSON.parse(readFileSync(request, 'utf8'))).toEqual({
        from: folder,
        anyway: true,
        id: expect.any(String) as string,
      });
      expect(restarts).toBe(1);
      rmSync(request);

      await restore({ ...ui, read: () => Promise.reject(new Error('placeholder: pulled out')) });
      expect(dialogs.boxes.at(-1)?.detail).toContain('cannot be read');
      expect(existsSync(request)).toBe(false);

      await restore(ui);
      expect(JSON.parse(readFileSync(request, 'utf8'))).toEqual({
        from: folder,
        id: expect.any(String) as string,
      });
    } finally {
      w.clean();
    }
  });
});
