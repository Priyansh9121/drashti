import { vi } from 'vitest';

/*
 * The unit tests' folder sync (vitest.config.ts: the 'unit' project's setup; the lead's 20:57 ruling on F9). F9 syncs a
 * private file's folder after each flushed save (folder-sync.ts), and on a Mac each sync is a full disk flush: the
 * access rows' fake days and the library's bulk rows make hundreds to thousands of saves, and their files took up to
 * three times as long (T1a against B7, integrate27b's per-file table). A folder sync's effect is seen only after a
 * power cut, so no unit row can see it: here each one is recorded, and nothing touches the disk. folder-sync.test.ts
 * takes the real one (vi.unmock), and its rows pin it.
 */

/** Each folder sync asked, in order: the file whose folder it was, and whether it was asked off Main's thread. */
const asked = vi.hoisted(() => [] as { file: string; later: boolean }[]);

vi.mock('../../files/folder-sync', () => ({
  syncFolderOf: (file: string) => {
    asked.push({ file, later: false });
  },
  syncFolderOfLater: (file: string) => {
    asked.push({ file, later: true });
    return Promise.resolve();
  },
}));

/** The folder syncs asked so far in this test file, in order (each recorded; none reached the disk). */
export function folderSyncsAsked(): readonly { file: string; later: boolean }[] {
  return asked;
}
