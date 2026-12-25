import type { ExportFileResult } from '../../../../shared/library/export-file';
import { emptyTotals, type ImportResult } from '../../../../shared/library/import';
import { beforeEach, expect, it } from 'vitest';
import {
  beginWork30,
  progressWork30,
  settleWork30,
  runWork30,
  useOperatorWork30,
  streamPhaseWork30,
  updatePhaseWork30,
  exportSucceeded30,
  importSucceeded30,
} from './operator-work';
beforeEach(() => useOperatorWork30.setState({ entries: {} }));
it('keeps real zero distinct from unknown progress and completes only its own operation', () => {
  const id = beginWork30('import');
  expect(useOperatorWork30.getState().entries['import']).toMatchObject({ state: 'busy', id });
  expect(useOperatorWork30.getState().entries['import']?.progress).toBeUndefined();
  progressWork30('import', id, 0);
  expect(useOperatorWork30.getState().entries['import']?.progress).toBe(0);
  settleWork30('import', id, true);
  expect(useOperatorWork30.getState().entries['import']).toMatchObject({ state: 'done', successKey: id });
});
it('ignores stale progress and completion after a newer run replaces a button operation', () => {
  const old = beginWork30('export');
  const current = beginWork30('export');
  progressWork30('export', old, 1);
  settleWork30('export', old, true);
  expect(useOperatorWork30.getState().entries['export']).toMatchObject({ id: current, state: 'busy' });
  expect(useOperatorWork30.getState().entries['export']?.successKey).toBeUndefined();
});
it('cancelled and failed results return idle without saying Done or emitting a success key', async () => {
  await runWork30(
    'cancel',
    () => Promise.resolve<ExportFileResult>({ ok: true, path: null }),
    exportSucceeded30,
  );
  expect(useOperatorWork30.getState().entries['cancel']?.state).toBe('idle');
  await expect(
    runWork30(
      'failed',
      () => Promise.reject(new Error('failed')),
      () => true,
    ),
  ).rejects.toThrow('failed');
  expect(useOperatorWork30.getState().entries['failed']).toMatchObject({ state: 'idle' });
  expect(useOperatorWork30.getState().entries['failed']?.successKey).toBeUndefined();
});
it('does not replay success on duplicate settlement or an unrelated caller rerender', () => {
  const id = beginWork30('save');
  settleWork30('save', id, true);
  const result = useOperatorWork30.getState().entries['save'];
  settleWork30('save', id, true);
  expect(useOperatorWork30.getState().entries['save']).toBe(result);
  beginWork30('other');
  expect(useOperatorWork30.getState().entries['save']).toBe(result);
});

it('waits for actual stream live and checked update ready, not accepted/start/wait phases', () => {
  for (const phase of ['starting', 'reconnecting', 'ending']) expect(streamPhaseWork30(phase)).toBeNull();
  expect(streamPhaseWork30('live')).toBe(true);
  expect(streamPhaseWork30('off')).toBe(false);
  for (const phase of ['checking', 'downloading', 'waiting']) expect(updatePhaseWork30(phase)).toBeNull();
  expect(updatePhaseWork30('ready')).toBe(true);
  for (const phase of ['error', 'idle', 'available', 'up-to-date'])
    expect(updatePhaseWork30(phase)).toBe(false);
  expect(exportSucceeded30({ ok: true, path: null })).toBe(false);
  expect(exportSucceeded30({ ok: false, message: 'Failed' })).toBe(false);
  expect(exportSucceeded30({ ok: true, path: '/chosen/file' })).toBe(true);
  expect(importSucceeded30(null)).toBe(false);
  expect(importSucceeded30({ ok: false, message: 'Cancelled' })).toBe(false);
});

it('only reports an actual completed import with no failed files as success', () => {
  const completed: ImportResult = {
    ok: true,
    run: {
      id: 'native-import-run',
      status: 'done',
      startedAt: '2026-12-20T00:00:00Z',
      finishedAt: '2026-12-20T00:00:01Z',
      paths: ['/selected/file'],
      totals: emptyTotals(),
      message: null,
    },
  };
  expect(importSucceeded30(completed)).toBe(true);
  // An empty folder dropped in: no paper falls over nothing.
  expect(importSucceeded30({ ...completed, run: { ...completed.run, message: 'Nothing was found.' } })).toBe(
    false,
  );
  for (const status of ['running', 'cancelled', 'failed'] as const)
    expect(importSucceeded30({ ...completed, run: { ...completed.run, status } })).toBe(false);
  expect(
    importSucceeded30({
      ...completed,
      run: { ...completed.run, totals: { ...completed.run.totals, failed: 1 } },
    }),
  ).toBe(false);
  // No Done, tick or confetti while the status bar says that a file was not taken (alpha.31).
  for (const kept of ['unsupported', 'conflicts'] as const)
    expect(
      importSucceeded30({
        ...completed,
        run: { ...completed.run, totals: { ...completed.run.totals, imported: 2, [kept]: 1 } },
      }),
    ).toBe(false);
});
