import { extname, parse } from 'node:path';
import type { Db } from '../../db/base/database';
import type { MediaKind } from '../../import/files/scan';

/*
 * A file called by letters and digits only (alpha.33): Drashti keeps its files by their hash, and one taken from there
 * to another computer had a name of 64 of them in Media, in playlists and on the screens' rows. No list shows such a
 * name: the library's own name for the same bytes stands for it, else what it is and the day it came.
 */

/** The hash alone, or as a second copy of it is called: "… (1)", "… 2", "… copy". */
const HASH_NAME = /^[0-9a-f]{32,}(?: ?\(\d+\)| \d+| copy(?: \d+)?)?$/iu;

const KIND_WORDS: Readonly<Record<MediaKind, string>> = { video: 'Video', audio: 'Sound', image: 'Picture' };

export const isHashName = (name: string): boolean => HASH_NAME.test(parse(name).name);

/** `name`, or for a hash a readable one: `known` where that is one, else "Video, 30 Dec 2026.mp4", " (2)" when taken. */
export function readableName(
  db: Db,
  name: string,
  kind: MediaKind,
  known: string | null = null,
  now = new Date(),
): string {
  if (!isHashName(name)) return name;
  if (known !== null && !isHashName(known)) return known;
  const day = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const taken = db.prepare('SELECT 1 FROM media WHERE name = ? AND deleted_at IS NULL');
  for (let n = 1; ; n++) {
    const readable = `${KIND_WORDS[kind]}, ${day}${n === 1 ? '' : ` (${String(n)})`}${extname(name)}`;
    if (taken.get(readable) === undefined) return readable;
  }
}
