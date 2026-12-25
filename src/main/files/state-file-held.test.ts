import {
  closeSync,
  constants,
  existsSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writePrivateState } from './state-file';

/*
 * A private save writes beside its file under one fixed name (`<file>.writing`), then moves it into place, and first
 * removes whatever a crash left under that name (writePrivateState). On a Windows PC something else can hold that
 * stale beside file open (an antivirus scanning it, a backup tool, the search indexer), in one of two ways
 * (privfiles27 F7; D2 x08 NIT-3, D1 x08-modes' Windows note):
 * - sharing delete, as most readers open a file (Node's own opens do): its removal is taken, but on a disk without
 *   POSIX deletes the name can stay until the holder lets go ("delete pending"), and no new file can take it meanwhile;
 * - denying it (an open shared with no one, libuv's UV_FS_O_EXLOCK): its removal is refused (WIN27-2's waits, then the
 *   error stands).
 * Either way the save ends with the file in its place whole, the old one or the new one, never a short one, and once
 * the holder lets go the next save works. Real files on a real Windows disk, nothing made up: these rows run on
 * Windows only (CI's Windows job), as provenance.test.ts's NTFS row does. They prove the fixed beside name is safe to
 * keep (the ruling F7 asks for); a failure here is a finding, never loosened.
 */

/** libuv's UV_FS_O_EXLOCK (Windows only), as import/files/drop-folder.ts names it: an open shared with no other program. */
const EXLOCK = 0x10000000;
const onWindows = process.platform === 'win32';

let dir = '';
let file = '';
let beside = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-state-held-'));
  file = join(dir, 'identity.json');
  beside = `${file}.writing`;
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** Words, made when the test runs: nothing here is a real secret, or looks like one. */
const words = (...parts: string[]) =>
  JSON.stringify({ placeholder: parts.join('-'), padding: 'x'.repeat(4096) });
/** "saved", or the code of the error the save stood on. */
function saved(save: () => void): string {
  try {
    save();
  } catch (error) {
    return (error as NodeJS.ErrnoException).code ?? String(error);
  }
  return 'saved';
}

describe('on Windows, a stale beside file another program holds never leaves a private file short (F7)', () => {
  for (const [holder, flags] of [
    ['shares delete', constants.O_RDONLY],
    ['denies delete (shared with no one)', constants.O_RDONLY | EXLOCK],
  ] as const)
    it.runIf(onWindows)(
      `a holder that ${holder}: the file stays whole, old or new, and the next save after it lets go works`,
      () => {
        const old = words('old');
        writePrivateState(file, old);
        // What a crash between a save's two steps leaves: a whole beside file, under the fixed name.
        writeFileSync(beside, words('left', 'by', 'a', 'crash'), { mode: 0o600 });
        const held = openSync(beside, flags);
        let first: string;
        try {
          first = saved(() => {
            writePrivateState(file, words('new'));
          });
        } finally {
          closeSync(held);
        }
        expect([old, words('new')], `the file in place after the held save ("${first}")`).toContain(
          readFileSync(file, 'utf8'),
        );
        // Let go: the next save works, whole, and nothing is left beside it.
        expect(
          saved(() => {
            writePrivateState(file, words('next'));
          }),
          `the save after the holder let go (the held one: "${first}")`,
        ).toBe('saved');
        expect(readFileSync(file, 'utf8')).toBe(words('next'));
        expect(existsSync(beside)).toBe(false);
      },
    );
});
