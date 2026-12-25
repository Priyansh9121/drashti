import { EventEmitter } from 'node:events';
import type * as ChildProcesses from 'node:child_process';
import type * as NodeFs from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import type * as Http from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { killAllLetGo, type LetGoChild } from '../../system/let-go';
import { termDeafChild, type TermDeafChild } from '../../testing/processes/term-deaf-child';
import type { MediaServing } from '../pictures/media-serving';
import type { PreviewMaker } from '../pictures/previews';
import { NetworkServer, type ServerHost } from './server';
import type * as WebFiles from './web-files';

// The server constructs its real makers; only files, the listener and the native program are stood in for.
const native = vi.hoisted(() => ({ child: null as TermDeafChild | null }));
vi.mock('node:child_process', async (original) => ({
  ...(await original<typeof ChildProcesses>()),
  spawn: () => {
    if (!native.child) throw new Error('no stand-in child');
    return native.child;
  },
}));
vi.mock('node:fs', async (original) => ({
  ...(await original<typeof NodeFs>()),
  existsSync: () => false,
  mkdirSync: () => undefined,
  rmSync: () => undefined,
}));
vi.mock('node:fs/promises', async (original) => ({
  ...(await original<typeof FsPromises>()),
  mkdir: () => Promise.resolve(undefined),
  readdir: () => Promise.resolve([]),
  rm: () => Promise.resolve(undefined),
  stat: () => Promise.resolve({ isFile: () => true, size: 1000, mtimeMs: 10_000 }),
  statfs: () => Promise.resolve({ bavail: 10_000_000, bsize: 4096 }),
}));
vi.mock('node:http', async (original) => ({
  ...(await original<typeof Http>()),
  createServer: () =>
    Object.assign(new EventEmitter(), {
      listen: (_port: number, _bind: string, ready: () => void) => ready(),
      address: () => ({ port: 12345 }),
      close: (done: () => void) => done(),
      closeAllConnections: () => undefined,
    }),
}));
vi.mock('./web-files', async (original) => ({
  ...(await original<typeof WebFiles>()),
  listWebFiles: () => new Map(),
}));

let server: NetworkServer | null = null;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  native.child = termDeafChild();
});
afterEach(async () => {
  native.child?.end(1);
  killAllLetGo();
  await server?.stop();
  server = null;
  vi.useRealTimers();
});

describe('the network server passes its worker’s child handling to real makers', () => {
  it.each([
    ['preview', 15_000],
    ['rendition', 30_000],
  ] as const)('%s uses that handling at its unchanged deadline', async (kind, deadline) => {
    const child = native.child;
    if (!child) throw new Error('no stand-in child');
    const release = vi.fn((kept: LetGoChild) => {
      kept.kill('SIGKILL');
    });
    const source = { path: '/placeholder/video.mp4', kind: 'video' as const };
    const host: ServerHost & { letGo(child: LetGoChild, termAfterMs?: number): void } = {
      request: () => Promise.resolve({ status: 503, body: {} }),
      pair: () => Promise.resolve({ ok: false, status: 503, message: 'Placeholder' }),
      mediaSource: () => Promise.resolve(source),
      connected: () => undefined,
      seen: () => undefined,
      resync: () => undefined,
      log: () => undefined,
      letGo: release,
    };
    server = new NetworkServer(host);
    await server.start({
      port: 0,
      bind: '127.0.0.1',
      webDir: '/placeholder/web',
      previewDir: '/placeholder/previews',
      ffmpeg: 'placeholder-ffmpeg',
      localName: null,
    });
    const makers = server as unknown as { previews: PreviewMaker; media: MediaServing };
    const request =
      kind === 'preview'
        ? makers.previews.get('placeholder-media', source)
        : makers.media.picture('placeholder-media', '640');
    await vi.advanceTimersByTimeAsync(0);
    await server.stop();
    await vi.advanceTimersByTimeAsync(deadline);
    const signalsAtDeadline = [...child.signals];
    // Settle the stand-in's request even on the red, which only sent SIGTERM at its deadline.
    child.end(1);
    await request;

    expect(release).toHaveBeenCalledExactlyOnceWith(child);
    expect(signalsAtDeadline).toEqual(['SIGKILL']);
  });
});
