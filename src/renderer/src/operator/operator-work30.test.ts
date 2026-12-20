import { beforeEach, expect, it } from 'vitest';
import { beginWork30, progressWork30, settleWork30, runWork30, useOperatorWork30 } from './operator-work30';
beforeEach(() => useOperatorWork30.setState({ entries: {} }));
it('keeps real zero distinct from unknown progress and completes only its own operation', () => {
  const id = beginWork30('import');
  expect(useOperatorWork30.getState().entries.import).toMatchObject({ state: 'busy', id });
  expect(useOperatorWork30.getState().entries.import?.progress).toBeUndefined();
  progressWork30('import', id, 0);
  expect(useOperatorWork30.getState().entries.import?.progress).toBe(0);
  settleWork30('import', id, true);
  expect(useOperatorWork30.getState().entries.import).toMatchObject({ state: 'done', successKey: id });
});
it('ignores stale progress and completion after a newer run replaces a button operation', () => {
  const old = beginWork30('export');
  const current = beginWork30('export');
  progressWork30('export', old, 1);
  settleWork30('export', old, true);
  expect(useOperatorWork30.getState().entries.export).toMatchObject({ id: current, state: 'busy' });
  expect(useOperatorWork30.getState().entries.export?.successKey).toBeUndefined();
});
it('cancelled and failed results return idle without saying Done or emitting a success key', async () => {
  await runWork30(
    'cancel',
    async () => ({ ok: true, path: null }),
    (result) => result.ok && result.path !== null,
  );
  expect(useOperatorWork30.getState().entries.cancel?.state).toBe('idle');
  await expect(
    runWork30(
      'failed',
      async () => {
        throw new Error('failed');
      },
      () => true,
    ),
  ).rejects.toThrow('failed');
  expect(useOperatorWork30.getState().entries.failed).toMatchObject({ state: 'idle' });
  expect(useOperatorWork30.getState().entries.failed?.successKey).toBeUndefined();
});
it('does not replay success on duplicate settlement or an unrelated caller rerender', () => {
  const id = beginWork30('save');
  settleWork30('save', id, true);
  const result = useOperatorWork30.getState().entries.save;
  settleWork30('save', id, true);
  expect(useOperatorWork30.getState().entries.save).toBe(result);
  beginWork30('other');
  expect(useOperatorWork30.getState().entries.save).toBe(result);
});
