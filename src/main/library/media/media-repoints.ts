import { MEDIA_ID_PATTERN } from '../../../shared/video-and-sound/media';
import type { Db } from '../../db/base/database';

/** Trusted merges only. These aliases belong to this process run, never to a renderer or a saved setting. */
export const MEDIA_REPOINT_PREFIX = 'session.media-repoint.';
const MAX_STEPS = 128;
const MAX_VALUE_LENGTH = 130; // A JSON string containing one bounded ASCII media id.

function readId(raw: string): string | null {
  if (raw.length > MAX_VALUE_LENGTH) return null;
  try {
    const id: unknown = JSON.parse(raw);
    return typeof id === 'string' && MEDIA_ID_PATTERN.test(id) ? id : null;
  } catch {
    return null;
  }
}

/**
 * The merges of the last run, before their aliases go: a show put back after a crash may name an item merged as it
 * played (a file whose import found it in the library already, alpha.33).
 */
export function lastRepoints(db: Db): (id: string) => string {
  const rows = db
    .prepare('SELECT key, value FROM app_meta WHERE key LIKE ?')
    .all(`${MEDIA_REPOINT_PREFIX}%`) as { key: string; value: string }[];
  const to = new Map(rows.map((r) => [r.key.slice(MEDIA_REPOINT_PREFIX.length), readId(r.value)]));
  return (id) => to.get(id) ?? id;
}

/** `value` with every id in it that was merged as what it was merged into. */
export function withRepoints<T>(value: T, now: (id: string) => string): T {
  if (typeof value === 'string') return now(value) as T;
  if (Array.isArray(value)) return value.map((v: unknown) => withRepoints(v, now)) as T;
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withRepoints(v as unknown, now)])) as T;
}

/** Main calls once before stage/Undo owners and the first cleanup sweep. Other settings are untouched. */
export function beginMediaRepointSession(db: Db): void {
  db.prepare('DELETE FROM app_meta WHERE key LIKE ?').run(`${MEDIA_REPOINT_PREFIX}%`);
}

/** Resolve only an id the caller already owned. The caller still checks the target's kind and file identity. */
export function resolveMediaRepoint(db: Db, previouslyOwnedId: string): string {
  if (!MEDIA_ID_PATTERN.test(previouslyOwnedId)) return previouslyOwnedId;
  const find = db.prepare('SELECT value FROM app_meta WHERE key = ?');
  const seen = new Set<string>();
  let current = previouslyOwnedId;
  for (let step = 0; step < MAX_STEPS; step++) {
    if (seen.has(current)) return previouslyOwnedId;
    seen.add(current);
    const row = find.get(MEDIA_REPOINT_PREFIX + current) as { value: string } | undefined;
    if (!row) return current;
    const next = readId(row.value);
    if (next === null) return previouslyOwnedId;
    current = next;
  }
  return previouslyOwnedId;
}

/** Of these ids, those merged this run, each with what it was merged into: asked together, for a library's thousands. */
export function mergedMedia(db: Db, ids: readonly string[]): Map<string, string> {
  const rows = db
    .prepare('SELECT key, value FROM app_meta WHERE key IN (SELECT ? || value FROM json_each(?))')
    .all(MEDIA_REPOINT_PREFIX, JSON.stringify(ids)) as { key: string; value: string }[];
  return new Map(
    rows.flatMap(({ key, value }) => {
      const id = key.slice(MEDIA_REPOINT_PREFIX.length);
      const now = readId(value);
      return now === null || now === id ? [] : [[id, now] as const];
    }),
  );
}

/**
 * An id as the library has it now: one merged since it was taken (into an open editor, into a copy kept for Undo) as
 * what it was merged into; any other as it is.
 */
export function nowInLibrary(db: Db): (mediaId: string) => string {
  const there = db.prepare('SELECT 1 FROM media WHERE id = ?');
  return (id) => (there.get(id) ? id : resolveMediaRepoint(db, id));
}

/**
 * Called inside the verified merge transaction, before deleting its source. Both rows must still exist. Retain
 * targets for outstanding Undo, and flatten aliases atomically so an earlier Undo never stops on a deleted middle id.
 */
export function recordMediaRepoint(db: Db, fromId: string, toId: string): void {
  if (!MEDIA_ID_PATTERN.test(fromId) || !MEDIA_ID_PATTERN.test(toId) || fromId === toId)
    throw new Error('That media merge has invalid ids.');
  db.transaction(() => {
    const exists = db.prepare('SELECT 1 FROM media WHERE id = ?');
    if (!exists.get(fromId) || !exists.get(toId)) throw new Error('That media merge lost one of its rows.');
    const target = resolveMediaRepoint(db, toId);
    if (target === fromId || !exists.get(target)) throw new Error('That media merge would form a cycle.');
    // A target with a malformed/cyclic alias is not a new authority to adopt.
    const targetAlias = db
      .prepare('SELECT value FROM app_meta WHERE key = ?')
      .get(MEDIA_REPOINT_PREFIX + target);
    if (targetAlias) throw new Error('That media merge has an invalid target alias.');
    // Trusted writes are canonical and already flat: only incoming aliases to this source change now.
    db.prepare('UPDATE app_meta SET value = ? WHERE key LIKE ? AND value = ?').run(
      JSON.stringify(target),
      `${MEDIA_REPOINT_PREFIX}%`,
      JSON.stringify(fromId),
    );
    db.prepare(
      `INSERT INTO app_meta (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE app_meta.value <> excluded.value`,
    ).run(MEDIA_REPOINT_PREFIX + fromId, JSON.stringify(target));
  })();
}
