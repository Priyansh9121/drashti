import type { Pages } from '../library/pages';
import type { PooledOptions, PooledResult } from './pooled';

/* Messages between the main process and the backup worker (a scheduled backup, or a library read whole for one
 * made by hand or a restore). */

export type ToBackupWorker =
  | ({ type: 'start'; now: string; bytesPerSecond: number } & Omit<PooledOptions, 'now'>)
  /** The stream went on air or started recording: wait; and when it is over, go on. */
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'cancel' }
  | { type: 'read'; file: string; readonly: boolean };

export type FromBackupWorker =
  | { type: 'progress'; done: number; total: number }
  | ({ type: 'done' } & PooledResult)
  | { type: 'read'; pages: Pages }
  | { type: 'failed'; code: string; message: string };
