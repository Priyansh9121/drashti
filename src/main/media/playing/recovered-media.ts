import { stat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { MEDIA_ID_PATTERN } from '../../../shared/video-and-sound/media';
import type { Db } from '../../db/base/database';
import { realPlaceAsync } from '../contained';

interface RecoveredRow {
  kind: 'image' | 'video';
  path: string;
  sha256: string | null;
  bytes: number | null;
}

/**
 * The worker's committed recovery list is a hint. Main independently checks the current row and real owned file,
 * without hashing/copying it on the show thread. Recheck the exact binding after the asynchronous filesystem work.
 */
export async function verifiedRecoveredMedia(
  db: Db,
  mediaDir: string,
  ids: readonly string[],
): Promise<string[]> {
  const ready: string[] = [];
  const open = () => db.open;
  if (!open()) return ready;
  const find = db.prepare(`SELECT kind, path, sha256, bytes FROM media WHERE id = ?
    AND kind IN ('image', 'video') AND missing = 0 AND deleted_at IS NULL
    AND (playable IS NULL OR playable = 1)`);
  for (const id of new Set(ids)) {
    if (!MEDIA_ID_PATTERN.test(id) || !open()) continue;
    const row = find.get(id) as RecoveredRow | undefined;
    if (
      !row?.path ||
      isAbsolute(row.path) ||
      !/^[a-f0-9]{64}$/u.test(row.sha256 ?? '') ||
      typeof row.bytes !== 'number' ||
      !Number.isSafeInteger(row.bytes) ||
      row.bytes < 0
    )
      continue;
    const place = await realPlaceAsync(mediaDir, join(mediaDir, row.path));
    if (!place?.inside) continue;
    const file = await stat(place.path).catch(() => null);
    if (!file?.isFile() || file.size !== row.bytes || !open()) continue;
    const now = find.get(id) as RecoveredRow | undefined;
    if (
      now?.kind === row.kind &&
      now.path === row.path &&
      now.sha256 === row.sha256 &&
      now.bytes === row.bytes
    )
      ready.push(id);
  }
  return ready;
}
