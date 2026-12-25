import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { StageLayout } from '../../../shared/stage/stage-layouts';
import { openDatabase } from '../../db/base/database';
import { SettingsRepo } from '../../db/base/settings';
import { StageLayoutRepo } from '../../db/show/stage-layouts';
import { NO_PLAYLISTS } from '../../engine/show/playlist-source';
import { ShowEngine } from '../../engine/show/show-engine';
import { makeSource, RecordingTransport } from '../../engine/show/testing';
import { MediaStore } from '../../import/media/media-store';
import { runRelink } from '../../import/media/relink';
import { mediaInUse } from '../../library/media/media-uses';
import { StageLayoutService } from '../../stage/stage-layout-service';
import { moveBack, moveMedia } from '../plan/relink';
import { verifiedRecoveredMedia } from '../../media/playing/recovered-media';

async function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-stage-relink-'));
  const mediaDir = join(dir, 'Media');
  const found = join(dir, 'Found');
  mkdirSync(mediaDir);
  mkdirSync(found);
  const picture = join(found, 'Placeholder picture.png');
  writeFileSync(picture, 'Placeholder matching picture bytes');
  const db = openDatabase(':memory:');
  const media = new MediaStore(db, { dir: mediaDir, freeBytes: () => 1024 ** 4 });
  const stored = await media.importFile(picture, { kind: 'media', path: picture });
  if (stored.outcome === 'failed') throw new Error(stored.issue.message);
  const into = stored.mediaId;
  const from = media.addMissing('/placeholder-old/Placeholder picture.png', 'image', {
    kind: 'pp6',
    path: '/placeholder-presentation',
  });
  // This library row was selectable before its file went missing; the actual Find operation below merges it.
  db.prepare('UPDATE media SET listed = 1, playable = 1 WHERE id = ?').run(into);
  db.prepare("UPDATE media SET listed = 1, playable = 1, missing = 0, path = 'prior.png' WHERE id = ?").run(
    from,
  );
  db.prepare(
    "INSERT INTO media (id, kind, name, path, listed, playable) VALUES ('placeholder-current', 'image', 'Placeholder current', 'current.png', 1, 1)",
  ).run();
  const repo = new StageLayoutRepo(db);
  const settings = new SettingsRepo(db);
  const engine = new ShowEngine(makeSource(), new RecordingTransport(), Date.now, NO_PLAYLISTS);
  const service = new StageLayoutService({
    repo,
    settings,
    lookLayoutId: () => null,
    show: (layout) => engine.setStage({ layout }),
    changed: () => undefined,
    log: () => undefined,
  });
  service.start();
  const definition = (mediaId: string, name = 'Placeholder stage') => ({
    name,
    background: '#123456',
    backgroundMedia: { mediaId, kind: 'image', fit: 'fit' } as const,
    boxes: [],
  });
  const save = (mediaId: string, name = 'Placeholder stage'): StageLayout => {
    const saved = service.save(null, definition(mediaId, name));
    if (!saved.ok) throw new Error(saved.message);
    const layout = repo.get(saved.id);
    if (!layout) throw new Error('The layout was not saved.');
    return layout;
  };
  const merge = async () => {
    db.prepare("UPDATE media SET missing = 1, path = '' WHERE id = ?").run(from);
    const committed: string[] = [];
    const result = await runRelink({
      db,
      media,
      runId: randomUUID(),
      folder: found,
      mediaIds: [from],
      onRecovered: (ids) => {
        committed.push(...ids);
      },
    });
    const ready = await verifiedRecoveredMedia(db, mediaDir, committed);
    service.mediaReady(ready);
    expect(result.totals).toMatchObject({ imported: 1, failed: 0 });
    expect(db.prepare('SELECT id FROM media WHERE id = ?').get(from)).toBeUndefined();
  };
  const close = () => {
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  return {
    db,
    media,
    picture,
    found,
    repo,
    service,
    engine,
    mediaDir,
    from,
    into,
    definition,
    save,
    merge,
    close,
  };
}

describe('stage backgrounds keep the real Find/repoint identity', () => {
  it('moves every saved layout, including an unchosen one, and the chosen runtime reads the repaired id', async () => {
    const t = await setup();
    try {
      const first = t.save(t.from, 'Placeholder chosen');
      const other = t.save(t.from, 'Placeholder unchosen');
      const unrelated = t.save('placeholder-current', 'Placeholder unrelated');
      expect(t.service.choose(first.id).ok).toBe(true);
      const audience = structuredClone(t.engine.current.layers);
      await t.merge();
      expect(t.repo.list().map((layout) => [layout.id, layout.backgroundMedia?.mediaId])).toEqual([
        [first.id, t.into],
        [other.id, t.into],
        [unrelated.id, 'placeholder-current'],
      ]);
      expect(t.engine.current.stage?.layout?.backgroundMedia?.mediaId).toBe(t.into);
      expect(t.engine.current.layers).toEqual(audience);
    } finally {
      t.close();
    }
  });

  it('keeps the merged target owned when only an outstanding Save Undo still names its old id', async () => {
    const t = await setup();
    try {
      const saved = t.save(t.from);
      expect(t.service.save(saved.id, t.definition('placeholder-current')).ok).toBe(true);
      await t.merge();
      const row = t.db.prepare('SELECT id, path FROM media WHERE id = ?').get(t.into) as
        { id: string; path: string } | undefined;
      if (!row) throw new Error('The merged target is missing.');
      expect(mediaInUse(t.db, t.mediaDir, [row])).toEqual(new Set([t.into]));
    } finally {
      t.close();
    }
  });

  it('resolves a captured Save Undo definition after Find deleted its original media row', async () => {
    const t = await setup();
    try {
      const before = t.save(t.from);
      expect(t.service.save(before.id, t.definition('placeholder-current')).ok).toBe(true);
      await t.merge();
      expect(t.service.save(before.id, before)).toMatchObject({ ok: true });
      expect(t.repo.get(before.id)?.backgroundMedia?.mediaId).toBe(t.into);
      expect(t.service.choose(before.id).ok).toBe(true);
      expect(t.engine.current.stage?.layout?.backgroundMedia?.mediaId).toBe(t.into);
    } finally {
      t.close();
    }
  });

  it('resolves Delete Undo without recreating an orphan reference or changing the audience', async () => {
    const t = await setup();
    try {
      const before = t.save(t.from);
      expect(t.service.choose(before.id).ok).toBe(true);
      const audience = structuredClone(t.engine.current.layers);
      expect(t.service.remove(before.id).ok).toBe(true);
      await t.merge();
      expect(t.service.restore({ layout: before, at: 0, chosen: true })).toMatchObject({ ok: true });
      expect(t.repo.get(before.id)?.backgroundMedia?.mediaId).toBe(t.into);
      expect(t.engine.current.stage?.layout?.backgroundMedia?.mediaId).toBe(t.into);
      expect(t.engine.current.layers).toEqual(audience);
    } finally {
      t.close();
    }
  });

  it('keeps a duplicate made from a previously captured layout on the verified merged target', async () => {
    const t = await setup();
    try {
      const before = t.save(t.from);
      await t.merge();
      const copy = t.service.save(null, { ...before, name: 'Placeholder duplicate' });
      expect(copy).toMatchObject({ ok: true });
      if (!copy.ok) throw new Error(copy.message);
      expect(t.repo.get(copy.id)?.backgroundMedia?.mediaId).toBe(t.into);
    } finally {
      t.close();
    }
  });

  it('resolves the original retained Undo id through two real merges without owning only the deleted middle row', async () => {
    const t = await setup();
    try {
      const before = t.save(t.from);
      expect(t.service.save(before.id, t.definition('placeholder-current')).ok).toBe(true);
      await t.merge();
      t.db.prepare("UPDATE media SET missing = 1, path = '', sha256 = NULL WHERE id = ?").run(t.into);
      const stored = await t.media.importFile(t.picture, { kind: 'media', path: t.picture });
      if (stored.outcome === 'failed') throw new Error(stored.issue.message);
      expect(stored.mediaId).not.toBe(t.into);
      t.db.prepare('UPDATE media SET listed = 1, playable = 1 WHERE id = ?').run(stored.mediaId);
      const run = await runRelink({
        db: t.db,
        media: t.media,
        runId: randomUUID(),
        folder: t.found,
        mediaIds: [t.into],
      });
      expect(run.totals).toMatchObject({ imported: 1, failed: 0 });
      expect(t.db.prepare('SELECT id FROM media WHERE id = ?').get(t.into)).toBeUndefined();
      expect(t.service.save(before.id, before)).toMatchObject({ ok: true });
      expect(t.repo.get(before.id)?.backgroundMedia?.mediaId).toBe(stored.mediaId);
    } finally {
      t.close();
    }
  });

  it('tracks saved layouts for conversion Undo and leaves a later operator choice in place', async () => {
    const t = await setup();
    try {
      const first = t.save(t.from, 'Placeholder first');
      const other = t.save(t.from, 'Placeholder other');
      const moved = moveMedia(t.db, t.from, t.into);
      expect(moved).toMatchObject({ stageLayouts: [first.id, other.id] });
      expect(t.repo.get(first.id)?.backgroundMedia?.mediaId).toBe(t.into);
      expect(t.service.save(other.id, t.definition('placeholder-current', other.name)).ok).toBe(true);
      moveBack(t.db, moved, t.from, t.into);
      expect(t.repo.get(first.id)?.backgroundMedia?.mediaId).toBe(t.from);
      expect(t.repo.get(other.id)?.backgroundMedia?.mediaId).toBe('placeholder-current');
    } finally {
      t.close();
    }
  });

  it('does not let an unowned stale id adopt a trusted alias or a changed target kind', async () => {
    const t = await setup();
    try {
      await t.merge();
      expect(t.service.save(null, t.definition(t.from))).toMatchObject({ ok: false });
      // Owning another id does not grant authority over this stale id.
      t.save(t.into);
      expect(t.service.save(null, t.definition(t.from))).toMatchObject({ ok: false });
    } finally {
      t.close();
    }
  });

  it('revalidates the expected kind for captured Undo, retaining safe colour if a merged target is incompatible', async () => {
    const t = await setup();
    try {
      const before = t.save(t.from);
      expect(t.service.remove(before.id).ok).toBe(true);
      await t.merge();
      t.db.prepare("UPDATE media SET kind = 'video' WHERE id = ?").run(t.into);
      expect(t.service.restore({ layout: before, at: 0, chosen: true })).toMatchObject({ ok: true });
      expect(t.repo.get(before.id)?.backgroundMedia?.mediaId).toBe(t.from);
      expect(t.engine.current.stage?.layout?.backgroundMedia).toBeUndefined();
    } finally {
      t.close();
    }
  });

  it('ignores unrelated verified readiness without dropping an already-up file deleted from the library', async () => {
    const t = await setup();
    try {
      const before = t.save(t.from);
      expect(t.service.choose(before.id).ok).toBe(true);
      const up = structuredClone(t.engine.current.stage);
      t.db.prepare("UPDATE media SET deleted_at = 'placeholder-delete' WHERE id = ?").run(t.from);
      t.service.mediaReady(['placeholder-current']);
      expect(t.engine.current.stage).toEqual(up);
    } finally {
      t.close();
    }
  });
});
