import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { plural } from '../../shared/text';
import { IMPORTING } from './media-store';
import { ORIGINALS_STAGING_DIR } from './originals-store';

/**
 * What an import was copying as Drashti was stopped dead (a power cut, a crash), removed at the next start, before any
 * import (alpha.31): no list names it, so it stayed for good, a half film's gigabytes, in every backup too.
 */
export function removeStoppedImports(mediaDir: string, log: (line: string) => void): void {
  try {
    const left = readdirSync(mediaDir).filter((n) => n.startsWith(IMPORTING) || n === ORIGINALS_STAGING_DIR);
    // One a program still holds (Windows) waits for the next start.
    for (const name of left) rmSync(join(mediaDir, name), { recursive: true, force: true });
    if (left.length > 0)
      log(`Removed ${plural(left.length, 'part-copy', 'part-copies')} of an import that never ended`);
  } catch (error) {
    log(`An import’s part-copy could not be removed: ${String(error)}`);
  }
}
