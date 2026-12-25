import { type Db, withoutWaiting } from '../db/base/database';
import { isBusy } from '../db/base/later-writes';

export interface SourceCommitGuard {
  signal: AbortSignal;
  allowed(): boolean;
}
export type SourceWrite = <T>(guard: SourceCommitGuard, write: () => T) => Promise<T>;
interface GiveWay {
  ready: Promise<void>;
  done(): void;
}

/** Filesystem staging has finished before this hook; only a small synchronous addStaged batch belongs here. */
export function sourceWrite(db: Db, giveWay?: () => GiveWay, timeoutMs = 1_500): SourceWrite {
  return async <T>(guard: SourceCommitGuard, write: () => T): Promise<T> => {
    if (db.inTransaction) throw new Error('Source preparation cannot enter another library transaction.');
    const until = performance.now() + timeoutMs;
    let way: GiveWay | undefined;
    try {
      for (;;) {
        if (guard.signal.aborted || !guard.allowed())
          throw new Error('Source preparation is no longer allowed.');
        try {
          return withoutWaiting(db, () =>
            db
              .transaction(() => {
                if (guard.signal.aborted || !guard.allowed())
                  throw new Error('Source preparation is no longer allowed.');
                return write();
              })
              .immediate(),
          );
        } catch (error) {
          if (!isBusy(error)) throw error;
        }
        if (performance.now() >= until)
          throw new Error('The library is busy. Saved playback is unchanged; retry source preparation.');
        way ??= giveWay?.();
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    } finally {
      way?.done();
    }
  };
}

export const unavailableSourceWrite: SourceWrite = () =>
  Promise.reject(new Error('Source asset writing is unavailable.'));
