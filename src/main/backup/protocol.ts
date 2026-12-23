import type { PooledOptions, PooledResult } from './pooled';

/* Messages between the main process and the backup worker (a scheduled backup, or the check of one made by hand). */

export type ToBackupWorker =
  | ({ type: 'start'; now: string; bytesPerSecond: number } & Omit<PooledOptions, 'now'>)
  /** The stream went on air or started recording: wait; and when it is over, go on. */
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'cancel' }
  /** A backup made by hand: its copy of the library read back (alpha.31). */
  | { type: 'check'; copy: string; library: string };

export type FromBackupWorker =
  | { type: 'progress'; done: number; total: number }
  | ({ type: 'done' } & PooledResult)
  | { type: 'checked'; pages: 'whole' | 'search' }
  | { type: 'failed'; code: string; message: string };
