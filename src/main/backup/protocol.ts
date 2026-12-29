import type { BackupCheck, RestoreOutcome } from '../library/backup/backup';
import type { Pages } from '../library/pdf/pages';
import type { PooledOptions, PooledResult } from './pooled';

/* Messages between the main process and the backup worker (a scheduled backup, or a library read whole for one
 * made by hand or a restore, and what a start does to the library before it opens it). */

/** Given to a worker that somebody waits for. */
export const HURRY = '--hurry';

export type ToBackupWorker =
  | ({ type: 'start'; now: string; bytesPerSecond: number } & Omit<PooledOptions, 'now' | 'reserveBytes'>)
  /** The stream went on air or started recording: wait; and when it is over, go on. */
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'cancel' }
  | { type: 'read'; file: string; readonly: boolean }
  /** The library copied for a backup by hand, and a backup looked at before a restore: both wait for the drive. */
  | { type: 'copy'; file: string; to: string }
  | { type: 'check'; folder: string; schema: number }
  /** The library put in order at a start (library/backup/in-order.ts), as a check asked. */
  | { type: 'mend'; file: string }
  /** The restore a start has to do before the library opens (library/backup/backup.ts applyPendingRestore). */
  | { type: 'restore'; userData: string; schema: number; app: string };

export type FromBackupWorker =
  | { type: 'progress'; done: number; total: number }
  | ({ type: 'done' } & PooledResult)
  | { type: 'read'; pages: Pages }
  | { type: 'copied' }
  | { type: 'checked'; check: BackupCheck }
  | { type: 'mended' }
  | { type: 'restore-done'; outcome: RestoreOutcome }
  | { type: 'failed'; code: string; message: string };
