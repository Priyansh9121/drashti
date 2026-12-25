import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { PictureLook } from '../../shared/slides/picture-look';
import { readInfo } from '../convert/plan/read-info';
import { type Db, openDatabase } from '../db/base/database';
import { makePicture, makeVideo } from './perf-fixtures';
import { ffmpegHere, testFfmpeg } from '../testing/processes/ffmpeg-here';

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
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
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
  it('makes a video in the media folder’s perf folder at the size and rate asked, a media item of the library', async () => {
    const deps = { ...library(), ffmpeg };
    const v = makeVideo(deps, 'video-small', { width: 320, height: 180, fps: 25, seconds: 1, hue: 90 });
    expect(v.fps).toBe(25);
    const file = join(dir, 'perf', 'video-small.mp4');
    expect(existsSync(file)).toBe(true);
    // The file itself, as FFmpeg reads it back: the row and the returned rate only repeat what was asked (perffix N1).
    const info = await readInfo(ffmpeg, file);
    expect(info.video).toMatchObject({ codec: 'h264', width: 320, height: 180, still: false });
    expect(info.audio).toMatchObject({ codec: 'aac' });
    // Its rate, from FFmpeg's own line for the video stream ("…, 25 fps, …"), which readInfo does not read.
    const said = spawnSync(ffmpeg, ['-hide_banner', '-i', file]).stderr.toString();
    const stream = /^.*Video: .*$/m.exec(said)?.[0].trim() ?? 'no video stream';
    expect(/, (\d+(?:\.\d+)?) fps,/.exec(stream)?.[1], stream).toBe('25');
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

  it('says what FFmpeg could not make, and adds nothing to the library, when FFmpeg fails', () => {
    // A name in a folder that is not there: FFmpeg cannot open its output, and ends in failure (perffix N2).
    const deps = { ...library(), ffmpeg };
    expect(() =>
      makeVideo(deps, 'missing/video', { width: 320, height: 180, fps: 25, seconds: 1, hue: 0 }),
    ).toThrow(/^FFmpeg could not make the scenario’s video: \S/);
    expect(() => makePicture(deps, 'missing/picture', 0, null)).toThrow(
      /^FFmpeg could not make the scenario’s picture: \S/,
    );
    expect(existsSync(join(dir, 'perf', 'missing'))).toBe(false);
    expect(media(deps.db)).toEqual([]);
  });
});
