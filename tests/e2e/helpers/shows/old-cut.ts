import Database from 'better-sqlite3';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { testFfmpeg } from './stream-helpers';

/**
 * A row's trim as Drashti made it until alpha.32: a new video beside its original in Media, in the row's place
 * (`itemId`; left out: no row has it). Made in the library of a Drashti that is closed. Its media id and file.
 */
export function oldCut(
  userData: string,
  cut: { sourceId: string; name: string; startMs: number; endMs: number; itemId?: string },
): { id: string; file: string } {
  const db = new Database(join(userData, 'drashti.sqlite'));
  try {
    const source = db.prepare('SELECT path FROM media WHERE id = ?').get(cut.sourceId) as { path: string };
    const path = join(dirname(source.path), cut.name);
    const file = join(userData, 'Media', path);
    const made = spawnSync(
      testFfmpeg() ?? '',
      [
        ...['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-ss', String(cut.startMs / 1000)],
        ...['-i', join(userData, 'Media', source.path), '-t', String((cut.endMs - cut.startMs) / 1000)],
        ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file],
      ],
      { windowsHide: true },
    );
    if (made.status !== 0) throw new Error(made.stderr.toString());
    const id = randomUUID();
    db.prepare(
      `INSERT INTO media (id, kind, name, path, sha256, bytes, duration_ms, width, height, playable, format, source_kind)
       VALUES (?, 'video', ?, ?, ?, ?, ?, 160, 90, 1, 'MP4 video', 'drashti')`,
    ).run(
      id,
      cut.name,
      path.replaceAll('\\', '/'),
      createHash('sha256').update(readFileSync(file)).digest('hex'),
      statSync(file).size,
      cut.endMs - cut.startMs,
    );
    db.prepare(
      'INSERT INTO trimmed_videos (media_id, original_id, start_ms, end_ms, source_markers) VALUES (?, ?, ?, ?, ?)',
    ).run(
      id,
      cut.sourceId,
      cut.startMs,
      cut.endMs,
      JSON.stringify({ startMs: cut.startMs, endMs: cut.endMs, markers: [] }),
    );
    if (cut.itemId !== undefined)
      db.prepare('UPDATE playlist_items SET media_id = ?, label = ? WHERE id = ?').run(
        id,
        cut.name,
        cut.itemId,
      );
    return { id, file };
  } finally {
    db.close();
  }
}
