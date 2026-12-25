import { useEffect, useState } from 'react';
import { CONSOLE_MOTION30 } from '../../motion/console/console-motion';
import type { ImportResult } from '../../../../shared/library/import';
import type { ExportFileResult } from '../../../../shared/library/export-file';
import { create } from 'zustand';

export interface Work30 {
  state: 'idle' | 'busy' | 'done';
  id: string;
  progress?: number;
  successKey?: string;
}
export interface WorkProps30 {
  workState: Work30['state'];
  workId?: string;
  workProgress?: number;
  successKey?: string;
}
export const useOperatorWork30 = create<{ entries: Record<string, Work30> }>(() => ({ entries: {} }));
let sequence = 0;
export function beginWork30(scope: string): string {
  const id = `operator-work-${++sequence}`;
  useOperatorWork30.setState((state) => ({ entries: { ...state.entries, [scope]: { state: 'busy', id } } }));
  return id;
}
export function progressWork30(scope: string, id: string, progress: number | undefined): void {
  const current = useOperatorWork30.getState().entries[scope];
  if (current?.id !== id || current.state !== 'busy') return;
  const value =
    progress === undefined || !Number.isFinite(progress) ? undefined : Math.max(0, Math.min(1, progress));
  if (current.progress === value) return;
  useOperatorWork30.setState((state) => ({
    entries: { ...state.entries, [scope]: { ...current, progress: value } },
  }));
}
export function settleWork30(scope: string, id: string, succeeded: boolean): void {
  const current = useOperatorWork30.getState().entries[scope];
  if (current?.id !== id || current.state !== 'busy') return;
  useOperatorWork30.setState((state) => ({
    entries: {
      ...state.entries,
      [scope]: {
        id,
        state: succeeded ? 'done' : 'idle',
        ...(succeeded ? { progress: 1, successKey: id } : {}),
      },
    },
  }));
}
export async function runWork30<T>(
  scope: string,
  run: (id: string) => Promise<T>,
  successful: (result: T) => boolean,
): Promise<T> {
  const id = beginWork30(scope);
  try {
    const result = await run(id);
    settleWork30(scope, id, successful(result));
    return result;
  } catch (error) {
    settleWork30(scope, id, false);
    throw error;
  }
}
export function useWorkProps30(scope: string): WorkProps30 {
  const entry = useOperatorWork30((state) => state.entries[scope]);
  return {
    workState: entry?.state ?? 'idle',
    workId: entry?.id,
    workProgress: entry?.progress,
    successKey: entry?.successKey,
  };
}

/** Every file asked for came in: one that failed, is of a kind Drashti does not take, or waits for an answer is not Done. */
export const importSucceeded30 = (result: ImportResult | null): boolean =>
  Boolean(
    result?.ok &&
    result.run.status === 'done' &&
    // It says something: nothing was found to bring in, or it stopped at too many files.
    result.run.message === null &&
    result.run.totals.failed === 0 &&
    result.run.totals.unsupported === 0 &&
    result.run.totals.conflicts === 0,
  );
export const exportSucceeded30 = (result: ExportFileResult): boolean => result.ok && result.path !== null;
export const streamPhaseWork30 = (phase: string): boolean | null =>
  phase === 'live' ? true : phase === 'off' ? false : null;
export const updatePhaseWork30 = (phase: string): boolean | null =>
  phase === 'ready' ? true : ['error', 'idle', 'available', 'up-to-date'].includes(phase) ? false : null;
/** Only retires the disabled status origin; the real End/Stop/Install controls never wait on this timer. */
export function useWorkHold30(scope: string): boolean {
  const entry = useOperatorWork30((state) => state.entries[scope]);
  const [expiredId, setExpiredId] = useState<string | null>(() =>
    entry?.state === 'done' ? entry.id : null,
  );
  useEffect(() => {
    if (entry?.state !== 'done' || entry.id === expiredId) return;
    const timer = setTimeout(
      () => setExpiredId(entry.id),
      CONSOLE_MOTION30.doneHold + CONSOLE_MOTION30.progress,
    );
    return () => clearTimeout(timer);
  }, [entry?.id, entry?.state, expiredId]);
  return entry?.state === 'busy' || (entry?.state === 'done' && entry.id !== expiredId);
}
