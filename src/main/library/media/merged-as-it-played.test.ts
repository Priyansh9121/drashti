import { describe, expect, it } from 'vitest';
import type { PlayItem } from '../../engine/show/playlist-source';
import { MemoryPlaylistSource } from '../../engine/show/playlist-source';
import { ShowEngine } from '../../engine/show/show-engine';
import { makeSource, RecordingTransport } from '../../engine/show/testing';
import { openDatabase } from '../../db/base/database';
import { AudioPlaylistRepo } from '../../db/media/audio-playlists';
import { ComingRepo } from '../../db/media/coming';
import { MediaRepo } from '../../db/media/media';
import { VideoEditsRepo } from '../../db/media/video-edits';
import { PlaylistRepo } from '../../db/playlists/playlists';
import { WallpaperRepo } from '../../db/show/wallpapers';
import { repointMedia } from '../../import/media/relink';
import { NO_MARKERS } from '../../../shared/markers';
import { beginMediaRepointSession, lastRepoints, withRepoints } from './media-repoints';
import { MediaRemoval } from './media-removal';

/*
 * A file dropped in has its row and its id at once (alpha.33). Found to be in the library already as its copy ends, it
 * is merged into that row and its id is gone, while what is up, an open window's list and what was pinned still name it.
 */

type Kind = 'video' | 'image' | 'audio';

function library(kind: Kind = 'video') {
  const db = openDatabase(':memory:');
  const add = db.prepare(
    "INSERT INTO media (id, kind, name, path, sha256, bytes, listed, source_kind) VALUES (?, ?, ?, ?, ?, 1, 1, 'media')",
  );
  add.run('dropped', kind, 'Placeholder dropped', '', null);
  add.run('kept', kind, 'Placeholder kept', 'kept.bin', 'a'.repeat(64));
  add.run('other', kind, 'Placeholder other', 'other.bin', 'b'.repeat(64));
  return {
    db,
    // As media-store.ts addStaged ends it.
    merge: () => {
      repointMedia(db, 'dropped', 'kept');
      db.prepare("DELETE FROM media WHERE id = 'dropped'").run();
    },
  };
}

function show(kind: 'video' | 'audio', whenEnds?: 'next' | 'loop') {
  const { db, merge } = library(kind);
  const media = new MediaRepo(db);
  const edits = new VideoEditsRepo(db);
  const rows = (mediaId: string, ends = whenEnds): PlayItem[] => [
    {
      ...{ id: 'row', kind: 'media' as const, mediaId, media: kind, label: 'Placeholder clip' },
      ...(ends ? { whenEnds: ends } : {}),
    },
    { id: 'after', kind: 'media', mediaId: 'other', media: kind, label: 'Placeholder next' },
  ];
  const playlists = new MemoryPlaylistSource();
  playlists.set('pl', rows('dropped'));
  let clock = 1_000_000;
  const jobs: { at: number; run: () => void; off: boolean }[] = [];
  const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => clock, playlists, {
    sourceMediaId: (id) => edits.sourceId(id),
    mediaKind: (id) => media.kindAndName(id)?.kind ?? null,
    mediaLength: (id) => media.lengthOf(id),
    mediaMarkers: (id) => media.markersOf(id),
    schedule: (delay, run) => {
      const job = { at: clock + delay, run, off: false };
      jobs.push(job);
      return () => {
        job.off = true;
      };
    },
  });
  const pass = (ms: number) => {
    const end = clock + ms;
    for (;;) {
      const next = jobs.filter((j) => !j.off && j.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      jobs.splice(jobs.indexOf(next), 1);
      clock = Math.max(clock, next.at);
      next.run();
    }
    clock = end;
  };
  return {
    engine,
    media,
    pass,
    play: () => engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 'row' }),
    /** Its length is said by the page that plays it, then its row names the file the library had. */
    merged: () => {
      media.setLength('kept', 10_000);
      merge();
      playlists.set('pl', rows('kept'));
    },
    ends: (as: 'next' | 'loop') => {
      playlists.set('pl', rows('kept', as));
      engine.refreshEnds();
    },
    bg: () => {
      const bg = engine.current.layers.background;
      return bg?.kind === 'media' ? bg : null;
    },
  };
}

describe('what is up, merged as it played into the file the library had', () => {
  it('goes on to the next row at its end, as its row says', () => {
    const x = show('video', 'next');
    x.play();
    x.engine.learnLength('dropped', 10_000);
    x.pass(2000);
    x.merged();
    x.engine.refreshNext();
    x.pass(8100);
    expect(x.bg()?.mediaId).toBe('other');
  });

  it('its row pressed again carries it on, never from the start, its end still known', () => {
    const x = show('video', 'next');
    x.play();
    x.engine.learnLength('dropped', 10_000);
    const up = x.bg();
    x.pass(2000);
    x.merged();
    x.play();
    expect(x.bg()).toEqual(up);
  });

  it('goes round once its row says Loop', () => {
    const x = show('video');
    x.play();
    x.engine.learnLength('dropped', 10_000);
    x.merged();
    x.ends('loop');
    expect(x.bg()?.loop).toBe(true);
  });

  it('a sound’s row pressed again carries it on too', () => {
    const x = show('audio');
    x.play();
    const { startedAt } = x.engine.current.layers.audio ?? {};
    x.pass(2000);
    x.merged();
    x.play();
    expect(x.engine.current.layers.audio).toMatchObject({ mediaId: 'dropped', startedAt });
  });

  it('is cued by a window whose list is a moment behind', () => {
    const x = show('video');
    x.merged();
    const playlist = { playlistId: 'pl', itemId: 'row' };
    expect(x.engine.dispatch({ type: 'cueVideo', mediaId: 'dropped', playlist })).toMatchObject({ ok: true });
  });
});

describe('a window whose list still has the id that is gone', () => {
  it('its file goes into a playlist, a folder’s list, an audio playlist and a wallpaper', () => {
    const { db, merge } = library('image');
    const playlists = new PlaylistRepo(db);
    const id = playlists.create('Placeholder list', null, false) ?? '';
    const folder = playlists.create('Placeholder folder', null, true) ?? '';
    playlists.addToFolder(folder, [{ kind: 'media', mediaId: 'dropped' }]);
    const wallpapers = new WallpaperRepo(db);
    const wall = wallpapers.create('Placeholder wall', ['other']);
    merge();
    expect(playlists.addItems(id, null, [{ kind: 'media', mediaId: 'dropped' }])).toHaveLength(1);
    expect(playlists.itemsOf(id)).toMatchObject([{ mediaId: 'kept' }]);
    // Simple Mode lets its open Markers save.
    expect(playlists.listsMedia('dropped')).toBe(true);
    // There already, under its new id.
    expect(playlists.addToFolder(folder, [{ kind: 'media', mediaId: 'dropped' }])?.ids).toEqual([]);
    expect(wallpapers.setPictures(wall, ['other', 'dropped'])).toBe(true);
    expect(db.prepare('SELECT media_id FROM wallpaper_pictures ORDER BY position').pluck().all()).toEqual([
      'other',
      'kept',
    ]);

    const sounds = library('audio');
    const audio = new AudioPlaylistRepo(sounds.db);
    const list = audio.create('Placeholder music');
    sounds.merge();
    expect(audio.addTracks(list, ['dropped'], null)).toBe(1);
  });

  it('markers, a picture’s look and where it stopped are kept with the file the library had', () => {
    const { db, merge } = library();
    const media = new MediaRepo(db);
    merge();
    const markers = { ...NO_MARKERS, startMs: 1000 };
    expect(media.setMarkers('dropped', markers)).toBe(true);
    media.keepResume('dropped', 5000, '2026-12-30T18:00:00.000Z');
    expect(media.markersOf('kept')).toEqual(markers);
    expect(media.resumeOf('kept')?.atMs).toBe(5000);
    expect(new VideoEditsRepo(db).read('dropped')?.mediaId).toBe('kept');
  });

  it('Delete takes out only what it names: never the file that was there before, with all its rows', () => {
    const { db, merge } = library();
    merge();
    const removal = new MediaRemoval(db, { onScreens: () => new Set() });
    expect(removal.remove(['dropped'])).toEqual([]);
    expect(new MediaRepo(db).kindAndName('kept')).not.toBeNull();
  });

  it('a file deleted while it was copied gives its rows back on Undo', () => {
    const { db, merge } = library();
    const playlists = new PlaylistRepo(db);
    const id = playlists.create('Placeholder list', null, false) ?? '';
    playlists.addItems(id, null, [{ kind: 'media', mediaId: 'dropped' }]);
    const removal = new MediaRemoval(db, { onScreens: () => new Set() });
    expect(removal.remove(['dropped'])).toEqual(['dropped']);
    merge();
    expect(playlists.itemsOf(id)).toEqual([]);
    expect(removal.restore(['dropped'])).toEqual(['dropped']);
    expect(playlists.itemsOf(id)).toMatchObject([{ mediaId: 'kept' }]);
  });
});

describe('what names it after Drashti starts again', () => {
  it('its pin on the quick bar, and a setting that names no merged file is left alone', () => {
    const { db, merge } = library();
    const set = db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)');
    set.run(
      'setting.quickBar',
      JSON.stringify([{ kind: 'media', mediaId: 'dropped', media: 'video', label: 'x' }]),
    );
    set.run('setting.other', '{"b":1,  "a":2}');
    set.run('setting.broken', '{dropped');
    merge();
    beginMediaRepointSession(db);
    const kept = (key: string) => db.prepare('SELECT value FROM app_meta WHERE key = ?').pluck().get(key);
    expect(JSON.parse(kept('setting.quickBar') as string)).toMatchObject([{ mediaId: 'kept' }]);
    expect(kept('setting.other')).toBe('{"b":1,  "a":2}');
    expect(kept('setting.broken')).toBe('{dropped');
  });

  it('a slide’s own background picture, and its presentation’s master', () => {
    const { db, merge } = library('image');
    const design = JSON.stringify({ background: { kind: 'picture', mediaId: 'dropped', fit: 'fill' } });
    db.prepare("INSERT INTO libraries (id, name) VALUES ('l', 'Placeholder')").run();
    db.prepare(
      "INSERT INTO presentations (id, library_id, name, editor_master) VALUES ('p', 'l', 'Placeholder', ?)",
    ).run(design);
    db.prepare(
      "INSERT INTO slide_groups (id, presentation_id, name, position) VALUES ('g', 'p', 'x', 0)",
    ).run();
    db.prepare("INSERT INTO slides (id, group_id, position, editor_design) VALUES ('s', 'g', 0, ?)").run(
      design,
    );
    merge();
    const now = design.replace('dropped', 'kept');
    expect(db.prepare('SELECT editor_design FROM slides').pluck().get()).toBe(now);
    expect(db.prepare('SELECT editor_master FROM presentations').pluck().get()).toBe(now);
  });

  it('where a slide’s video was paused, kept by its id, in the show put back after a crash', () => {
    const { db, merge } = library();
    merge();
    const saved = { slide: { seeks: { dropped: { at: 1, toMs: 2, paused: true } } } };
    expect(withRepoints(saved, lastRepoints(db))).toEqual({
      slide: { seeks: { kept: { at: 1, toMs: 2, paused: true } } },
    });
  });
});

it('a file on its way that was merged is in the library, not gone: a page that stopped at it is told', () => {
  const { db, merge } = library();
  const coming = new ComingRepo(db);
  expect(coming.state('dropped')).toEqual({ is: 'coming' });
  merge();
  expect(coming.state('dropped')).toEqual({ is: 'in', sha256: 'a'.repeat(64) });
});
