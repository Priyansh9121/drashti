import { statfsSync } from 'node:fs';

/** The room on a folder's drive that Drashti may use, in bytes. */
export function diskFreeBytes(dir: string): number {
  const s = statfsSync(dir);
  return s.bavail * s.bsize;
}
