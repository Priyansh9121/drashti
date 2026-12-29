import {
  chmodSync,
  closeSync,
  existsSync,
  lstatSync,
  openSync,
  readdirSync,
  readSync,
  renameSync,
  rmdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileStamp } from '../../shared/words/format';
import { syncFolderOf } from './folder-sync';

/*
 * Small state files (Session 23: Main's node identity, the role file, a
 * node's pairing): "cannot be read" is not "missing". Before, every one of
 * them treated a file it could not read as no file at all, and made a new one
 * over it: a damaged identity silently cut off every paired node.
 *
 * - missing: there is none (make a new one, as before);
 * - unreadable: it is there but cannot be read (locked by antivirus for a
 *   moment, a folder in its place, no permission);
 * - invalid: it was read, but is not what Drashti wrote (cut short, damaged).
 *
 * An unreadable or invalid file is read once more after a short wait, and if
 * it still fails, it is never written over: it is moved aside with the date
 * (setAside), the log says so, and the operator is told.
 */

export type StateRead<T> =
  | { status: 'ok'; value: T }
  | { status: 'missing' }
  | { status: 'unreadable'; reason: string }
  | { status: 'invalid'; reason: string };

/**
 * The most of a small JSON file Drashti keeps that is read (sec27c SHOULD-6): 16 MiB, far past any it writes (state,
 * keys, the captions files, a node's media index: kilobytes to a few megabytes). A bigger one (a copied data folder,
 * another writer) is never read whole into memory and parsed before its form is checked.
 */
export const JSON_FILE_MAX_BYTES = 16 * 1024 * 1024;

/** A file past JSON_FILE_MAX_BYTES: not one Drashti wrote. */
export class FileTooBig extends Error {}

/**
 * A small JSON file's text, read to at most `maxBytes` (sec27c SHOULD-6): past that it is not read further
 * (FileTooBig). What is read is counted as it comes, so a file that grows while it is read is bounded too.
 */
export function readJsonText(file: string, maxBytes = JSON_FILE_MAX_BYTES): string {
  const fd = openSync(file, 'r');
  try {
    const parts: Buffer[] = [];
    let total = 0;
    for (;;) {
      const part = Buffer.allocUnsafe(64 * 1024);
      const got = readSync(fd, part, 0, part.length, null);
      if (got === 0) break;
      total += got;
      if (total > maxBytes) throw new FileTooBig(`larger than ${String(maxBytes)} bytes`);
      parts.push(part.subarray(0, got));
    }
    return Buffer.concat(parts, total).toString('utf8');
  } finally {
    closeSync(fd);
  }
}

/** Read and check a JSON state file once. `parse` answers the value, or null when it is not one. */
export function readState<T>(file: string, parse: (raw: unknown) => T | null): StateRead<T> {
  let text: string;
  try {
    text = readJsonText(file);
  } catch (error) {
    // Built from the bound, never from the error's own text (messages.test.ts).
    if (error instanceof FileTooBig)
      return {
        status: 'invalid',
        reason: `larger than ${String(JSON_FILE_MAX_BYTES)} bytes, more than Drashti writes (never read further)`,
      };
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return { status: 'missing' };
    return { status: 'unreadable', reason: code ?? String(error) };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { status: 'invalid', reason: 'not readable as JSON (cut short or damaged)' };
  }
  const value = parse(raw);
  return value === null
    ? { status: 'invalid', reason: 'not in the form Drashti writes' }
    : { status: 'ok', value };
}

const pause = (ms: number) => {
  // Synchronous on purpose, on Main's thread: a file that failed to read is read once more (at the start), and a
  // private save waits through a moment's Windows lock (throughLock), 350 ms at the very most for one save.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};

/** Read it, and if it is there but fails, once more after `retryMs` (a file locked for a moment). */
export function readStateTwice<T>(
  file: string,
  parse: (raw: unknown) => T | null,
  retryMs = 250,
): StateRead<T> {
  const first = readState(file, parse);
  if (first.status === 'ok' || first.status === 'missing') return first;
  pause(retryMs);
  return readState(file, parse);
}

/**
 * What a Windows PC answers while something else holds a file for a moment (its antivirus or search indexer reading
 * one just written, a backup tool): EBUSY, EPERM or EACCES (codex win27 WIN27-2). One such answer made a whole private
 * save fail. Removing what is beside the file and moving it into place are each tried again after each of these
 * waits, and then the error stands: 175 ms more at the very worst for a step, so 350 ms for a save's two steps, on
 * Main's thread too (pause; lead 14:0x on reviewer27's NIT-1). The chat's own move into place waits the same
 * (renameThroughLock). Any other error stands at once, and on any other system these are not a moment's lock (a
 * permission, a folder in use): nothing is tried again.
 */
const LOCK_WAITS_MS = [25, 50, 100];
const heldForAMoment = (error: unknown) =>
  process.platform === 'win32' &&
  ['EBUSY', 'EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '');

/**
 * `step`, tried again after each of LOCK_WAITS_MS while a Windows lock holds it (on Main's thread: it waits there; the
 * chat logs' last lines at quit too, chat-logs.ts flush).
 */
export function throughLock(step: () => void, waits: readonly number[] = LOCK_WAITS_MS): void {
  for (const ms of waits) {
    try {
      step();
      return;
    } catch (error) {
      if (!heldForAMoment(error)) throw error;
      pause(ms);
    }
  }
  step();
}

/** `step`, once: a lock's answer stands at once. */
const once = (step: () => void) => {
  step();
};

/** renameSync, through a moment's Windows lock (throughLock): on Main's thread, and it waits there. */
export function renameThroughLock(from: string, to: string, waits?: readonly number[]): void {
  throughLock(() => {
    renameSync(from, to);
  }, waits);
}

/**
 * Taken away: a file, or a folder with all in it, or nothing there (alpha.31). Each is looked at first, and rmSync is never
 * asked: on Windows it leaves a read-only file, and whether it goes into a folder a link leads to is not known. unlink takes
 * a link itself, and a file whatever its mode. A Mac takes nothing out of a read-only folder, so one that goes is made
 * writable first. What a program holds is refused.
 */
export function removeSync(path: string): void {
  const found = lstatSync(path, { throwIfNoEntry: false });
  if (!found) return;
  if (!found.isDirectory()) {
    unlinkSync(path);
    return;
  }
  try {
    chmodSync(path, 0o700);
  } catch {
    // Taken away all the same, or what cannot be says so.
  }
  for (const name of readdirSync(path)) removeSync(join(path, name));
  rmdirSync(path);
}

/** throughLock, off Main's thread (the day's chat; the remembered Wi-Fi details, F4: wifi-credential-store.ts). */
export async function throughLockLater(
  step: () => Promise<void>,
  waits: readonly number[] = LOCK_WAITS_MS,
): Promise<void> {
  for (const ms of waits) {
    try {
      await step();
      return;
    } catch (error) {
      if (!heldForAMoment(error)) throw error;
      await wait(ms);
    }
  }
  await step();
}

/**
 * renameSync, waiting through a moment's lock off Main's thread, so a show's Next is never behind it (alpha.33). Each try
 * is one turn with `wanted`: what was saved at once meanwhile is never written over by what waited.
 */
export const renameWhileWanted = (from: string, to: string, wanted: () => boolean): Promise<void> =>
  throughLockLater(() => {
    if (wanted()) renameSync(from, to);
    return Promise.resolve();
  });

/** 5.7 s in all. */
export const LET_GO_MS = [25, 50, 100, 500, 1000, 2000, 2000];

/**
 * A big file just copied, moved into its place off Main's thread. A virus scanner or OneDrive may read it for seconds,
 * and one refusal threw the whole scheduled backup away (alpha.31): it waits 5.7 s at most.
 */
export const renameWhenLetGo = (from: string, to: string): Promise<void> =>
  throughLockLater(() => rename(from, to), LET_GO_MS);

/** The same for one that is half copied, to take away. */
export const removeWhenLetGo = (file: string): Promise<void> =>
  throughLockLater(() => rm(file, { force: true }), LET_GO_MS);

/**
 * Write a state file that holds a secret (the security audit's SEC-3, X08): whole (written beside it, then moved into
 * place) and readable by this computer's user only. A write's mode sets only a file it makes, so a file already at
 * `beside` (left by a power cut between the two steps, or by a data folder copied without its modes) kept its own,
 * wider mode, took the secret and carried both into place, and a link there had the secret written wherever it
 * pointed. Whatever is there goes first, and the write makes its own file ('wx'), owner-only before a byte of the
 * secret is in it. The move keeps that file and its mode, so nothing needs setting after it. On Windows the mode is
 * only the read-only flag: the data folder's own permissions (the user's %APPDATA%) decide. The write is flushed to
 * the disk before the move, which could otherwise reach it first: a power cut then leaves the old file or the whole
 * new one, never a short one (a short identity.json means pairing every node again; a short key-store file loses
 * every other profile's key). Only a file with no secret, written often on Main's thread, leaves that out
 * (`flush: false`: a node's last picture, up to once a second during a show). That one never waits through a moment's
 * Windows lock either: losing one costs nothing, the next is a second away, and Main must not stall during a show.
 */
export function writePrivateState(
  file: string,
  text: string,
  { beside = `${file}.writing`, flush = true }: { beside?: string; flush?: boolean } = {},
): void {
  const through = flush ? throughLock : once;
  through(() => {
    rmSync(beside, { force: true });
  });
  writeFileSync(beside, text, { mode: 0o600, flag: 'wx', flush });
  through(() => {
    renameSync(beside, file);
  });
  // The move on the disk too, as the words are (privfiles27 F9: folder-sync.ts): a save that waits for the disk only.
  if (flush) syncFolderOf(file);
}

/**
 * writePrivateState's first step off Main's thread (the day's chat: a Windows PC's antivirus can hold a write), for a
 * caller that moves `beside` into place itself: whatever is there goes first, and the write makes its own file,
 * owner-only before a byte is in it, and is on the disk before it is moved.
 */
export async function writePrivateBeside(beside: string, text: string): Promise<void> {
  await throughLockLater(() => rm(beside, { force: true }));
  await writeFile(beside, text, { mode: 0o600, flag: 'wx', flush: true });
}

/**
 * Move a file (or a folder in its place) aside, keeping it: `identity.json` becomes
 * `identity.unreadable-2026-10-10 05-36.json` beside it (with " 2", " 3"… if that name is
 * taken: nothing set aside before is written over). The new path, or null when it could not
 * be moved (then it stays where it is, still never written over).
 */
export function setAside(file: string, now = new Date()): string | null {
  const to = asideName(file, now);
  try {
    renameSync(file, to);
    return to;
  } catch {
    return null;
  }
}

/** `identity.json`'s set-aside name, `identity.unreadable-2026-10-10 05-36.json`, never one already there. */
function asideName(file: string, now: Date): string {
  const ext = extname(file);
  const name = `${basename(file, ext)}.unreadable-${fileStamp(now)}`;
  let to = join(dirname(file), `${name}${ext}`);
  for (let n = 2; existsSync(to); n++) to = join(dirname(file), `${name} ${n}${ext}`);
  return to;
}
