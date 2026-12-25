import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PictureLook } from '../../shared/slides/picture-look';
import { cutText } from '../../shared/words/text';
import type { Db } from '../db/base/database';

/*
 * The performance check's media (main/performance/perf-scenarios.ts, main/performance/perf-animations.ts): FFmpeg's test pattern, made by the
 * bundled FFmpeg in the check's throwaway library. Kept here, apart from both, so that neither imports the other for
 * them (the architecture audit's one runtime cycle between the two, alpha.27 A03). Moved as they were.
 */

/** What making them needs of a scenario's deps: its library, where its media go, and the bundled FFmpeg. */
export interface PerfFixtureDeps {
  db: Db;
  mediaDir: string;
  ffmpeg: string | null;
}

export interface Video {
  mediaId: string;
  fps: number;
}

/** A video FFmpeg makes (its test pattern, a tone), as a media item in the check's library. */
export function makeVideo(
  deps: PerfFixtureDeps,
  name: string,
  v: { width: number; height: number; fps: number; seconds: number; hue: number },
): Video {
  if (!deps.ffmpeg) throw new Error('The scenarios need the bundled FFmpeg (node scripts/fetch-ffmpeg.mjs).');
  mkdirSync(join(deps.mediaDir, 'perf'), { recursive: true });
  const path = `perf/${name}.mp4`;
  const r = spawnSync(
    deps.ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      `testsrc2=size=${String(v.width)}x${String(v.height)}:rate=${String(v.fps)}`,
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=330:sample_rate=48000',
      '-t',
      String(v.seconds),
      '-vf',
      `hue=h=${String(v.hue)}`,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-g',
      String(v.fps),
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-shortest',
      join(deps.mediaDir, path),
    ],
    { stdio: 'pipe' },
  );
  if (r.status !== 0)
    throw new Error(`FFmpeg could not make the scenario’s video: ${cutText(r.stderr.toString(), 200)}`);
  const mediaId = randomUUID();
  deps.db
    .prepare("INSERT INTO media (id, kind, name, path, width, height) VALUES (?, 'video', ?, ?, ?, ?)")
    .run(mediaId, `Placeholder perf ${name}`, path, v.width, v.height);
  return { mediaId, fps: v.fps };
}

/** A 1080p JPEG of FFmpeg's test pattern, as a media item in the check's library, with a look or none. */
export function makePicture(
  deps: PerfFixtureDeps,
  name: string,
  hue: number,
  look: PictureLook | null,
): string {
  if (!deps.ffmpeg) throw new Error('The scenarios need the bundled FFmpeg (node scripts/fetch-ffmpeg.mjs).');
  mkdirSync(join(deps.mediaDir, 'perf'), { recursive: true });
  const path = `perf/${name}.jpg`;
  const r = spawnSync(
    deps.ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=1920x1080:rate=1',
      '-frames:v',
      '1',
      '-vf',
      `hue=h=${String(hue)}`,
      join(deps.mediaDir, path),
    ],
    { stdio: 'pipe' },
  );
  if (r.status !== 0)
    throw new Error(`FFmpeg could not make the scenario’s picture: ${cutText(r.stderr.toString(), 200)}`);
  const mediaId = randomUUID();
  // Its sha256, as an imported picture has: its sharpened copy is named by it (Session 26f).
  const sha256 = createHash('sha256')
    .update(readFileSync(join(deps.mediaDir, path)))
    .digest('hex');
  deps.db
    .prepare(
      "INSERT INTO media (id, kind, name, path, sha256, width, height, look) VALUES (?, 'image', ?, ?, ?, 1920, 1080, ?)",
    )
    .run(mediaId, `Placeholder perf ${name}`, path, sha256, look ? JSON.stringify(look) : null);
  return mediaId;
}
