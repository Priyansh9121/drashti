import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../../db/base/database';
import { verifiedRecoveredMedia } from './recovered-media';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-recovered-file-'));
  const mediaDir = join(dir, 'Media');
  mkdirSync(mediaDir);
  const db = openDatabase(':memory:');
  const bytes = 'Placeholder owned media bytes';
  const pictureBytes = bytes + ' placeholder-picture';
  const pictureSha = createHash('sha256').update(pictureBytes).digest('hex');
  for (const [id, kind] of [
    ['placeholder-picture', 'image'],
    ['placeholder-video', 'video'],
    ['placeholder-audio', 'audio'],
  ] as const) {
    const fileBytes = bytes + ' ' + id;
    const sha = createHash('sha256').update(fileBytes).digest('hex');
    writeFileSync(join(mediaDir, id + '.bin'), fileBytes);
    db.prepare(
      'INSERT INTO media (id, kind, name, path, sha256, bytes, playable) VALUES (?, ?, ?, ?, ?, ?, 1)',
    ).run(id, kind, id, id + '.bin', sha, Buffer.byteLength(fileBytes));
  }
  return {
    dir,
    mediaDir,
    db,
    bytes: pictureBytes,
    pictureSha,
    close: () => {
      if (db.open) db.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}

describe('Main revalidates committed stage media recoveries', () => {
  it('announces only existing supported owned files, once per id', async () => {
    const t = setup();
    try {
      expect(
        await verifiedRecoveredMedia(t.db, t.mediaDir, [
          'placeholder-picture',
          'placeholder-video',
          'placeholder-audio',
          'placeholder-picture',
          'placeholder-absent',
          '../escape',
        ]),
      ).toEqual(['placeholder-picture', 'placeholder-video']);
    } finally {
      t.close();
    }
  });

  it('refuses missing, deleted, unplayable, wrong-size and unhashed rows', async () => {
    const t = setup();
    try {
      for (const clause of [
        'missing = 1',
        "deleted_at = 'placeholder-delete'",
        'playable = 0',
        'bytes = 1',
        'sha256 = NULL',
      ]) {
        t.db.prepare(`UPDATE media SET ${clause} WHERE id = 'placeholder-picture'`).run();
        expect(await verifiedRecoveredMedia(t.db, t.mediaDir, ['placeholder-picture'])).toEqual([]);
        t.db
          .prepare(
            "UPDATE media SET missing = 0, deleted_at = NULL, playable = 1, bytes = ?, sha256 = ? WHERE id = 'placeholder-picture'",
          )
          .run(Buffer.byteLength(t.bytes), t.pictureSha);
      }
    } finally {
      t.close();
    }
  });

  it('refuses absolute, parent and symlink escapes as well as directories or absent files', async () => {
    const t = setup();
    try {
      const outsideDir = join(t.dir, 'Outside');
      mkdirSync(outsideDir);
      const outside = join(outsideDir, 'Placeholder outside.bin');
      writeFileSync(outside, t.bytes);
      // Match the existing protocol boundary fixture: the linked-directory refusal runs on Windows too.
      symlinkSync(outsideDir, join(t.mediaDir, 'Placeholder link'), 'junction');
      for (const path of [
        outside,
        '../Outside/Placeholder outside.bin',
        'Placeholder link/Placeholder outside.bin',
        '.',
        'placeholder-absent.bin',
      ]) {
        t.db.prepare("UPDATE media SET path = ? WHERE id = 'placeholder-picture'").run(path);
        expect(await verifiedRecoveredMedia(t.db, t.mediaDir, ['placeholder-picture'])).toEqual([]);
      }
    } finally {
      t.close();
    }
  });

  it('rechecks the current row after async file validation and stops if the library closes', async () => {
    const t = setup();
    try {
      const waiting = verifiedRecoveredMedia(t.db, t.mediaDir, ['placeholder-picture']);
      t.db
        .prepare("UPDATE media SET deleted_at = 'placeholder-delete' WHERE id = 'placeholder-picture'")
        .run();
      expect(await waiting).toEqual([]);
      const closing = verifiedRecoveredMedia(t.db, t.mediaDir, ['placeholder-video']);
      t.db.close();
      expect(await closing).toEqual([]);
    } finally {
      t.close();
    }
  });
});
