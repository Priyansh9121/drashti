import { closeSync, fsyncSync, openSync } from 'node:fs';
import { type FileHandle, open } from 'node:fs/promises';
import { dirname } from 'node:path';

/*
 * A private file is written beside its place, flushed to the disk, then moved into place (state-file.ts
 * writePrivateState; the day's chat moves its own). The move is a change to the folder that holds it, and that change
 * is on the disk only once the folder is synced too: until then a power cut can bring back the file as it was before
 * the save, or no file at all after a first one (privfiles27 F9; D1 x08-modes residual b, B UP-RES-1). So after a move
 * that waits for the disk, its folder is synced as well.
 *
 * Never on Windows: Node cannot open a folder there to sync it. And never at the save's cost: the file is in place,
 * whole, whatever the folder answers, so an answer here is not the save's error, and nothing is logged.
 */

/** Sync the folder that holds `file` to the disk, on this thread (it waits there). Never throws; nothing on Windows. */
export function syncFolderOf(file: string): void {
  if (process.platform === 'win32') return;
  let fd: number | null = null;
  try {
    fd = openSync(dirname(file), 'r');
    fsyncSync(fd);
  } catch {
    // The file is in place either way.
  } finally {
    if (fd !== null)
      try {
        closeSync(fd);
      } catch {
        // Nothing more to do.
      }
  }
}

/** syncFolderOf, off Main's thread (the day's chat as it goes). Never rejects; nothing on Windows. */
export async function syncFolderOfLater(file: string): Promise<void> {
  if (process.platform === 'win32') return;
  let handle: FileHandle | null = null;
  try {
    handle = await open(dirname(file), 'r');
    await handle.sync();
  } catch {
    // The file is in place either way.
  } finally {
    if (handle)
      try {
        await handle.close();
      } catch {
        // Nothing more to do.
      }
  }
}
