import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { PictureLook } from '../shared/picture-look';
import { type Db, openDatabase } from './db/database';
import { makePicture, makeVideo } from './perf-fixtures';
import { ffmpegHere, testFfmpeg } from './testing/ffmpeg-here';

/*
 * The performance check's media, apart from its scenarios (alpha.27 A03): made from a library, a media folder and the
 * bundled FFmpeg alone, each a media item of the check's library as the scenarios make them.
 */

const ffmpeg = testFfmpeg({ linux: true });

let dir = '';
let db: Db | null = null;
afterEach(() => {
  db?.close();
  db = null;
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = '';
});

function library(): { db: Db; mediaDir: string } {
  dir = mkdtempSync(join(tmpdir(), 'drashti-perf-fixtures-'));
  const opened = openDatabase(':memory:');
  db = opened;
  return { db: opened, mediaDir: dir };
}

const media = (d: Db) =>
  d.prepare('SELECT id, kind, name, path, sha256, width, height, look FROM media ORDER BY rowid').all();

it('says the bundled FFmpeg is needed, and makes nothing, when there is none', () => {
  const deps = { ...library(), ffmpeg: null };
  const needed = 'The scenarios need the bundled FFmpeg (node scripts/fetch-ffmpeg.mjs).';
  expect(() => makeVideo(deps, 'video', { width: 320, height: 180, fps: 30, seconds: 1, hue: 0 })).toThrow(
    needed,
  );
  expect(() => makePicture(deps, 'picture', 0, null)).toThrow(needed);
  expect(existsSync(join(dir, 'perf'))).toBe(false);
  expect(media(deps.db)).toEqual([]);
});

describe.skipIf(!ffmpegHere(ffmpeg))('with FFmpeg', () => {
  it('makes a video in the media folder’s perf folder, a media item of the library at its own size and rate', () => {
    const deps = { ...library(), ffmpeg };
    const v = makeVideo(deps, 'video-small', { width: 320, height: 180, fps: 25, seconds: 1, hue: 90 });
    expect(v.fps).toBe(25);
    expect(existsSync(join(dir, 'perf', 'video-small.mp4'))).toBe(true);
    expect(media(deps.db)).toEqual([
      {
        id: v.mediaId,
        kind: 'video',
        name: 'Placeholder perf video-small',
        path: 'perf/video-small.mp4',
        sha256: null,
        width: 320,
        height: 180,
        look: null,
      },
    ]);
  });

  it('makes a 1080p picture with its sha256, as an imported picture has, and its look or none', () => {
    const deps = { ...library(), ffmpeg };
    const look: PictureLook = {
      zoom: 1.2,
      x: 0.05,
      y: 0,
      brightness: 0.1,
      contrast: 0.15,
      colour: 0.3,
      sharpness: 0.5,
    };
    const plain = makePicture(deps, 'picture-plain', 0, null);
    const looked = makePicture(deps, 'picture-look', 120, look);
    const sha256 = (path: string) =>
      createHash('sha256')
        .update(readFileSync(join(dir, path)))
        .digest('hex');
    expect(media(deps.db)).toEqual([
      {
        id: plain,
        kind: 'image',
        name: 'Placeholder perf picture-plain',
        path: 'perf/picture-plain.jpg',
        sha256: sha256('perf/picture-plain.jpg'),
        width: 1920,
        height: 1080,
        look: null,
      },
      {
        id: looked,
        kind: 'image',
        name: 'Placeholder perf picture-look',
        path: 'perf/picture-look.jpg',
        sha256: sha256('perf/picture-look.jpg'),
        width: 1920,
        height: 1080,
        look: JSON.stringify(look),
      },
    ]);
    // Turned in hue, each its own picture.
    expect(sha256('perf/picture-plain.jpg')).not.toBe(sha256('perf/picture-look.jpg'));
  });
});
