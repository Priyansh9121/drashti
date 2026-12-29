import { rm } from 'node:fs/promises';
import { formatBytes } from '../../../shared/words/format';
import { noRoomTo, SaidError } from '../../plain-errors';
import { diskFreeBytes } from '../media/media-store';
import { KEEP_FREE_BYTES } from './keynote/bake';

/*
 * Room on the disk for a deck's videos and sounds as they are taken out of it (the security audit's PATH-5, X06).
 * A deck is a zip: a few MB of it can say it holds many GB. Each part already stops at the size the deck gives it
 * (zip.ts writeEntry), so those sizes, added up, are all a deck can write. They must leave the 2 GB Drashti keeps
 * free for the show (bake.ts, the deck's own rule), looked at before a byte is written and again before each part
 * (something else may be filling the disk). It says so in the import's own words for a file it has no room to copy
 * (media-store.ts), naming the operator's own file: never the copy the import works from (its stored name, Keynote's
 * keynote.pptx, an old deck's deck.pptx; review3 S1). What was taken out before a failure is removed, every part that
 * can be: one that cannot (held on Windows) never takes the refusal's words (review3 N1).
 */

/** What is free on the disk that holds a folder (bytes). */
export type FreeBytes = (dir: string) => number;

/** The parts would leave less than the 2 GB kept free: its message is what the operator reads. */
export class NoRoomForParts extends SaidError {}

/** Refused when `bytes` more in `dir` would leave less than the 2 GB kept free; `fileName` is the operator's file. */
export function roomFor(
  fileName: string,
  bytes: number,
  dir: string,
  freeBytes: FreeBytes = diskFreeBytes,
): void {
  if (bytes + KEEP_FREE_BYTES <= freeBytes(dir)) return;
  throw new NoRoomForParts(noRoomTo(`copy ${fileName} (${formatBytes(bytes)})`, KEEP_FREE_BYTES));
}

/**
 * What a deck had taken out when it failed: removed, so nothing is left half done. Never throws: a part that cannot be
 * removed (EBUSY on Windows) is left, and the failure that called this is what the operator reads.
 */
export async function removeTaken(files: readonly string[]): Promise<void> {
  await Promise.all(files.map((file) => rm(file, { force: true }).catch(() => undefined)));
}
