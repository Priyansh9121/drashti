import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readNativeTraceFile } from '../../../../tests/e2e/video/display-presentation-feedback';

/*
 * readNativeTraceFile settles only once the trace it streamed is closed (gate4, trio run 46926657554: on Windows a
 * file still open when its folder is removed is only marked for deletion, and the folder is not empty yet, so the
 * other test file's cleanup threw ENOTEMPTY). A Mac removes an open file at once, so this pins the contract instead
 * of the symptom: every read stream the helper opens through node:fs has emitted 'close' by the time its promise
 * resolves, and by the time it rejects. The streams are node:fs's own, only watched: each is recorded with a 'close'
 * listener attached as it is created.
 */
const streams = vi.hoisted(() => [] as { closed: boolean }[]);
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof NodeFs>();
  return {
    ...fs,
    createReadStream: (...args: Parameters<typeof fs.createReadStream>) => {
      const stream = fs.createReadStream(...args);
      const watched = { closed: false };
      stream.once('close', () => {
        watched.closed = true;
      });
      streams.push(watched);
      return stream;
    },
  };
});

const directories: string[] = [];
beforeEach(() => {
  streams.splice(0);
});
afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

function saved(text: string): string {
  const directory = mkdtempSync(join(tmpdir(), 'drashti-native-trace-close-'));
  directories.push(directory);
  const file = join(directory, 'generated.json');
  writeFileSync(file, text);
  return file;
}

it('has closed the trace it streamed when it resolves', async () => {
  const file = saved('{"traceEvents":[\n{"name":"before","pid":7,"ph":"I","ts":0}\n],\n"metadata":{}}\n');
  const parsed = await readNativeTraceFile(file, ['before']);
  expect(streams.map((stream) => stream.closed)).toEqual([true]);
  expect(parsed.traceEvents).toEqual([{ name: 'before', pid: 7, ph: 'I', ts: 0 }]);
});

it('has closed the trace it streamed when it rejects an incomplete event', async () => {
  const file = saved('{"traceEvents":[\n{"name":"PipelineReporter","args":{"state":"cut off"');
  await expect(readNativeTraceFile(file, ['before'])).rejects.toThrow('incomplete');
  expect(streams.map((stream) => stream.closed)).toEqual([true]);
});
