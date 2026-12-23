import { describe, expect, it, vi } from 'vitest';
import { readInWorker } from './read-in-worker';
import type { BackupWorker } from './spawn-backup-worker';

/* A stick that hangs, rather than fails, never answers (alpha.31): no backup or restore could begin until a restart. */

describe('a library file read whole in a process of its own', () => {
  it('is given up when no answer comes, and its process ended', async () => {
    const kill = vi.fn();
    const worker = {
      post: () => undefined,
      onMessage: () => undefined,
      onExit: () => undefined,
      kill,
    } as unknown as BackupWorker;
    await expect(readInWorker(worker, 'drashti.sqlite', true, 5)).rejects.toThrow('not read in time');
    expect(kill).toHaveBeenCalledOnce();
  });
});
