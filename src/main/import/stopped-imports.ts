import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { plural } from '../../shared/text';
import { withoutPath } from '../plain-errors';
import { IMPORTING } from './media-store';
import { ORIGINALS_STAGING_DIR } from './originals-store';

/**
 * What an import was copying as Drashti was stopped dead (a power cut, a crash), removed at the next start, before any
 * import (alpha.31): no list names it, so nothing else ever removes it, and it may be gigabytes.
 */
export function removeStoppedImports(mediaDir: string, log: (line: string) => void): void {
  const held = (error: unknown) => {
    log(`An import’s part-copy could not be removed: ${withoutPath(error)}`);
  };
  let removed = 0;
  try {
    for (const name of readdirSync(mediaDir))
      if (name.startsWith(IMPORTING) || name === ORIGINALS_STAGING_DIR)
        try {
          rmSync(join(mediaDir, name), { recursive: true, force: true });
          removed++;
        } catch (error) {
          // One a program still holds (Windows) waits for the next start; the others go.
          held(error);
        }
  } catch (error) {
    held(error);
  }
  if (removed > 0)
    log(`Removed ${plural(removed, 'part-copy', 'part-copies')} of an import that never ended`);
}
