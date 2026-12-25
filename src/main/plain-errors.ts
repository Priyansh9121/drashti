/*
 * What an error means to the person reading it, in words, and what to do next (Session 25): never
 * its code or the system's own text, which go to the log only.
 */

import { formatBytes } from '../shared/words/format';
import { placeOf } from './app/uncaught';

/**
 * What Drashti was doing with the file: reading one it was given (an import, a backup to restore),
 * writing to a place the person chose (a backup), or writing in its own folder (media, still frames).
 */
export type FileUse = 'read' | 'write' | 'own';

const TRY_AGAIN =
  'Try again; if it happens again, choose Help › Report a Problem… (or Save Diagnostics when it can’t be sent).';

/** An error whose own words are for the person reading it, with what to do: they are shown as they are. */
export class SaidError extends Error {}

/** The system's or SQLite's own code of an error, or null. */
export const errorCode = (error: unknown): string | null =>
  typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : null;

/** An error for the log: its code where it has one, as the system's own words may name the file; else its words and place. */
export const errorLine = (error: unknown): string =>
  errorCode(error) ?? `${String(error)} (${placeOf(error)})`;

/** The drive is full: the system says so, or a quota, or the library. */
export const isFull = (error: unknown): boolean =>
  ['ENOSPC', 'EDQUOT', 'SQLITE_FULL'].includes(errorCode(error) ?? '');

/** The one sentence for a full drive: `whose` it is, with what it stopped, and `then`, what to do once there is room. */
export const driveFull = (then = 'then try again', whose = 'This computer’s drive'): string =>
  `${whose} is full. Free some space on it, ${then}.`;

/** The one sentence for what is not begun, as it would leave less than the space Drashti keeps free: 2 GB, never 2.0. */
export const noRoomTo = (what: string, keptFree: number): string =>
  `Not enough free space on the drive to ${what}. Drashti keeps ${formatBytes(keptFree).replace('.0 ', ' ')} free for the show.`;

/** A file or folder problem, said plainly with what to do, from its Node error code. */
export function fileProblem(error: unknown, use: FileUse = 'write'): string {
  if (error instanceof SaidError) return error.message;
  if (isFull(error)) {
    if (use === 'read') return TRY_AGAIN;
    return use === 'own' ? driveFull() : driveFull('or choose another drive', 'The drive');
  }
  switch (errorCode(error)) {
    case 'EACCES':
    case 'EPERM':
      if (use === 'read')
        return 'This computer does not let Drashti open it: copy it to the Desktop, then try again from there.';
      return use === 'own'
        ? 'Drashti may not write in its own folder: ask the admin.'
        : 'Drashti may not write there: choose another folder, or ask the admin.';
    case 'ENOENT':
      return use === 'own'
        ? 'A file went away while Drashti was copying it (was a drive taken out?): check it, then try again.'
        : 'It is no longer there (was a drive taken out?): check the drive, then try again.';
    case 'EROFS':
      if (use === 'read') return TRY_AGAIN;
      return use === 'own'
        ? 'This computer’s drive can only be read: ask the admin.'
        : 'That drive can only be read: choose another drive.';
    case 'EBUSY':
      return 'Another program is using the file: close it, then try again.';
    // A stick pulled out, or one that is failing: the system's own codes for a drive that no longer answers.
    case 'EIO':
    case 'ENXIO':
    case 'ENODEV':
    case 'ESTALE':
      return 'The drive stopped answering (was it taken out?): check the drive, then try again.';
    // Windows, for all it has no code for here: a drive that has gone, or a cloud folder's file not on this computer.
    case 'UNKNOWN':
      return 'The drive or folder stopped answering. If the drive was taken out, put it back in; if the file is only online (OneDrive, say), choose “Always keep on this device” for it. Then try again.';
    case 'ELOOP':
      return 'It is a link that leads nowhere: choose the file itself.';
    case 'ENAMETOOLONG':
      return 'Its name, with the folders it is in, is too long: give it a shorter name, then try again.';
    default:
      return TRY_AGAIN;
  }
}
