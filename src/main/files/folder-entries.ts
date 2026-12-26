import type { Dirent } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import { join } from 'node:path';

/** A name in a folder, and what it is. */
export type FolderEntry = Pick<Dirent, 'name' | 'isFile' | 'isDirectory' | 'isSymbolicLink'>;

/**
 * What is in a folder, for one a person chose. On Windows readdir calls every file and folder that OneDrive keeps a link,
 * downloaded or not (alpha.31), and there the Desktop and Documents are often OneDrive's: a folder full of videos was
 * empty for Drashti. So what it calls a link is looked at itself, and only a true one stays a link.
 */
export async function folderEntries(folder: string): Promise<FolderEntry[]> {
  const entries = await readdir(folder, { withFileTypes: true });
  return Promise.all(
    entries.map(async (entry) => {
      if (!entry.isSymbolicLink()) return entry;
      const itself = await lstat(join(folder, entry.name)).catch(() => null);
      return itself ? Object.assign(itself, { name: entry.name }) : entry;
    }),
  );
}
