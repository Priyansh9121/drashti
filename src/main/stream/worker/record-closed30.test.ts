import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { expect, it, vi } from 'vitest';
import { onRecordClosed30 } from './record-closed30';
it('reports the actual successfully closed file after all queued bytes, once', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'drashti-record-closed-'));
  try {
    const file = join(dir, 'sabha.mkv'),
      out = createWriteStream(file),
      done = vi.fn();
    const closed = once(out, 'close');
    onRecordClosed30(out, 1234, done);
    out.write('recorded bytes');
    expect(done).not.toHaveBeenCalled();
    out.end();
    await closed;
    expect(await readFile(file, 'utf8')).toBe('recorded bytes');
    expect(done).toHaveBeenCalledExactlyOnceWith(file, 1234);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
it('never calls an empty recording saved', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'drashti-record-empty-'));
  try {
    const out = createWriteStream(join(dir, 'empty.mkv')),
      done = vi.fn();
    const closed = once(out, 'close');
    onRecordClosed30(out, 1000, done);
    out.end();
    await closed;
    expect(done).not.toHaveBeenCalled();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
it('never reports a file whose write failed as saved', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'drashti-record-error-'));
  try {
    const out = createWriteStream(join(dir, 'missing', 'failed.mkv')),
      done = vi.fn();
    const closed = new Promise<void>((resolve) => out.once('close', resolve));
    out.on('error', () => undefined);
    onRecordClosed30(out, 1000, done);
    out.end('bytes');
    await closed;
    expect(done).not.toHaveBeenCalled();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
