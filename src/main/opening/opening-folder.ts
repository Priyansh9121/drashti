import { stat } from 'node:fs/promises';
import { join } from 'node:path';

/** The owner's openings (openings.ts) are where this folder is in the data folder, put there by hand, and nowhere else. */
export const OPENINGS_DIR = 'openings';

/** Its path where it is there; else null: one look, as Drashti starts. */
export async function openingsFolder(userData: string): Promise<string | null> {
  const dir = join(userData, OPENINGS_DIR);
  const there = await stat(dir).catch(() => null);
  return there?.isDirectory() ? dir : null;
}
