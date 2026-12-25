import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { plural } from '../../../shared/words/text';
import { removeSync } from '../../files/state-file';
import { errorCode } from '../../plain-errors';
import { IMPORTING } from '../media/media-store';
import { ORIGINALS_STAGING_DIR } from '../media/originals-store';

/**
 * What an import was copying as Drashti was stopped dead (a power cut, a crash), removed at the next start, before any
 * import (alpha.31): no list names it, so nothing else ever removes it, and it may be gigabytes.
 */
export function removeStoppedImports(mediaDir: string, log: (line: string) => void): void {
  const say = (error: unknown) =>
    log(`An import’s part-copy could not be removed (${errorCode(error) ?? 'unknown'})`);
  let removed = 0;
  try {
    for (const name of readdirSync(mediaDir)) {
      if (!name.startsWith(IMPORTING) && name !== ORIGINALS_STAGING_DIR) continue;
      try {
        removeSync(join(mediaDir, name));
        removed += 1;
      } catch (error) {
        // One a program still holds (Windows) waits for the next start, and keeps none of the others.
        say(error);
      }
    }
  } catch (error) {
    say(error);
  }
  if (removed > 0)
    log(`Removed ${plural(removed, 'part-copy', 'part-copies')} of an import that never ended`);
}
