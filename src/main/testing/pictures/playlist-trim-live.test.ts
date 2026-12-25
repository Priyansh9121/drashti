import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Script } from 'node:vm';
import ts from 'typescript';
import { afterEach, describe, expect, it } from 'vitest';
import { initialEngineState, rowAudioLive, rowVideoLive } from '../../../shared/engine/state';
import type { AudioLayer, EngineState } from '../../../shared/engine/state';
import { openDatabase, type Db } from '../../db/base/database';
import { MediaRepo } from '../../db/media/media';
import { PlaylistRepo } from '../../db/playlists/playlists';
import { repointMedia } from '../../import/media/relink';
import { MEDIA_REPOINT_PREFIX, resolveMediaRepoint } from '../../library/media/media-repoints';

// Execute Main's real callback, rather than a parallel copy of its live-row predicate.
function mainLiveGuard(db: Db, state: EngineState): (itemId: string, mediaId: string) => boolean {
  const source = ts.createSourceFile(
    'index.ts',
    readFileSync(join(process.cwd(), 'src/main/index.ts'), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const callbacks: ts.ArrowFunction[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isNewExpression(node) && node.expression.getText(source) === 'PlaylistTrims') {
      const options = node.arguments?.[0];
      if (options && ts.isObjectLiteralExpression(options))
        for (const property of options.properties)
          if (
            ts.isPropertyAssignment(property) &&
            property.name.getText(source) === 'isLive' &&
            ts.isArrowFunction(property.initializer)
          )
            callbacks.push(property.initializer);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  if (callbacks.length !== 1 || !callbacks[0]) throw new Error('Expected Main’s one actual Trim live guard.');
  const arrow = ts.createPrinter().printNode(ts.EmitHint.Expression, callbacks[0], source);
  const compiled = ts.transpileModule(`module.exports = (${arrow});`, {
    compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const target: { exports: unknown } = { exports: null };
  new Script(compiled).runInNewContext({
    module: target,
    engine: { current: state },
    libraryDb: db,
    rowAudioLive,
    rowVideoLive,
    resolveMediaRepoint,
  });
  if (typeof target.exports !== 'function') throw new Error('Main’s Trim guard did not compile.');
  const call = target.exports as (itemId: string, mediaId: string) => unknown;
  return (itemId, mediaId) => call(itemId, mediaId) === true;
}

const opened: Db[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

function fixture() {
  const db = openDatabase(':memory:');
  opened.push(db);
  const ids = { a: randomUUID(), b: randomUUID(), c: randomUUID(), other: randomUUID() };
  const insert = db.prepare(
    "INSERT INTO media (id, kind, name, path, sha256, bytes, duration_ms, playable) VALUES (?, 'audio', ?, ?, ?, 100, 5000, 1)",
  );
  for (const [index, id] of Object.values(ids).entries())
    insert.run(id, `Placeholder audio ${index}.mp3`, `${id}.mp3`, String(index + 1).repeat(64));
  const media = new MediaRepo(db),
    playlists = new PlaylistRepo(db);
  const playlist = playlists.createAtTop('Placeholder legacy audio playlist');
  const [itemId, otherItemId] = playlists.addItems(playlist, null, [
    { kind: 'media', mediaId: ids.a },
    { kind: 'media', mediaId: ids.other },
  ]);
  if (!itemId || !otherItemId) throw new Error('No real playlist rows.');
  const state = initialEngineState();
  const audio: AudioLayer = {
    id: ids.a,
    mediaId: ids.a,
    title: 'Placeholder carried legacy audio',
    volume: 1,
    loop: false,
    startedAt: 1000,
  };
  state.layers.audio = audio; // A valid older saved sound has no sourceItemId field.
  const guard = mainLiveGuard(db, state);
  const currentMedia = () =>
    db
      .prepare<[string], { mediaId: string }>('SELECT media_id AS mediaId FROM playlist_items WHERE id = ?')
      .get(itemId);
  return { db, ids, media, state, audio, itemId, otherItemId, guard, currentMedia };
}

describe('Main’s actual Trim hold across committed Find aliases', () => {
  it('holds unknown legacy audio after a real DB repoint, without retargeting playback or changing global markers', () => {
    const t = fixture();
    const markers = { startMs: 300, endMs: 4000, markers: [] };
    expect(t.media.setMarkers(t.ids.b, markers)).toBe(true);
    repointMedia(t.db, t.ids.a, t.ids.b);
    t.db.prepare('DELETE FROM media WHERE id = ?').run(t.ids.a);
    expect(t.currentMedia()).toMatchObject({ mediaId: t.ids.b });
    expect(t.guard(t.itemId, t.ids.b)).toBe(true);
    expect(t.guard(t.itemId, t.ids.other)).toBe(false);
    expect(t.state.layers.audio?.mediaId).toBe(t.ids.a);
    expect(t.media.markersOf(t.ids.b)).toEqual(markers);
    t.state.layers.audio = null;
    expect(t.guard(t.itemId, t.ids.b)).toBe(false);
  });

  it('follows trusted chains for holds but never claims a known direct or different-row sound', () => {
    const t = fixture();
    t.db.transaction(() => {
      repointMedia(t.db, t.ids.a, t.ids.b);
      t.db.prepare('DELETE FROM media WHERE id = ?').run(t.ids.a);
    })();
    t.db.transaction(() => {
      repointMedia(t.db, t.ids.b, t.ids.c);
      t.db.prepare('DELETE FROM media WHERE id = ?').run(t.ids.b);
    })();
    expect(t.currentMedia()).toMatchObject({ mediaId: t.ids.c });
    expect(t.guard(t.itemId, t.ids.c)).toBe(true);
    t.state.layers.audio = { ...t.audio, sourceItemId: null };
    expect(t.guard(t.itemId, t.ids.c)).toBe(false);
    t.state.layers.audio = { ...t.audio, sourceItemId: t.otherItemId };
    expect(t.guard(t.itemId, t.ids.c)).toBe(false);
    t.state.layers.audio = { ...t.audio, sourceItemId: t.itemId };
    expect(t.guard(t.itemId, t.ids.c)).toBe(true);
  });

  it('holds an unknown legacy over-sound through its alias while preserving known direct and other-row exclusions', () => {
    const t = fixture();
    repointMedia(t.db, t.ids.a, t.ids.b);
    t.db.prepare('DELETE FROM media WHERE id = ?').run(t.ids.a);
    const primary: AudioLayer = { ...t.audio, mediaId: t.ids.other, sourceItemId: null };
    t.state.layers.audio = primary;
    expect(t.guard(t.itemId, t.ids.b)).toBe(false);
    primary.over = { ...t.audio };
    expect(t.guard(t.itemId, t.ids.b)).toBe(true);
    primary.over = { ...t.audio, sourceItemId: null };
    expect(t.guard(t.itemId, t.ids.b)).toBe(false);
    primary.over = { ...t.audio, sourceItemId: t.otherItemId };
    expect(t.guard(t.itemId, t.ids.b)).toBe(false);
    expect(primary.mediaId).toBe(t.ids.other);
    expect(primary.over.mediaId).toBe(t.ids.a);
  });

  it('never adds a hold from an alias rolled back by a real failed playlist-row move', () => {
    const t = fixture();
    t.db.exec(`CREATE TRIGGER placeholder_hold_repoint_refusal
      BEFORE UPDATE OF media_id ON playlist_items
      WHEN OLD.media_id = '${t.ids.a}'
      BEGIN SELECT RAISE(ABORT, 'Placeholder refused row move'); END`);
    expect(() => repointMedia(t.db, t.ids.a, t.ids.b)).toThrow('Placeholder refused row move');
    expect(t.currentMedia()).toMatchObject({ mediaId: t.ids.a });
    expect(resolveMediaRepoint(t.db, t.ids.a)).toBe(t.ids.a);
    expect(t.guard(t.itemId, t.ids.a)).toBe(true);
    expect(t.guard(t.itemId, t.ids.b)).toBe(false);
    expect(t.db.inTransaction).toBe(false);
  });

  it.each(['malformed', 'cycle'] as const)(
    'refuses a %s alias while preserving the exact-media legacy hold',
    (kind) => {
      const t = fixture();
      const put = t.db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)');
      put.run(MEDIA_REPOINT_PREFIX + t.ids.a, kind === 'cycle' ? JSON.stringify(t.ids.b) : '[]');
      if (kind === 'cycle') put.run(MEDIA_REPOINT_PREFIX + t.ids.b, JSON.stringify(t.ids.a));
      expect(t.guard(t.itemId, t.ids.b)).toBe(false);
      expect(t.guard(t.itemId, t.ids.a)).toBe(true);
    },
  );
});
