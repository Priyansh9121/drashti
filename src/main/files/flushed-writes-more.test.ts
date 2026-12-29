import { createHash } from 'node:crypto';
import type * as NodeFs from 'node:fs';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type * as NodeFsPromises from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialEngineState } from '../../shared/engine/state';
import type { PicturesResult } from '../../shared/slides/pictures';
import type { FlowReading } from '../../shared/sabha-flow/sabha-flow-reader';
import { CrashJournal, JOURNAL_FILE } from '../logs/crash-journal';
import { INSTALL_ID_FILE, installId } from '../logs/log-who';
import { MediaCache } from '../node-mode/media-cache';
import { readPriority, writePriority } from '../app/priority';
import { LiveStateWriter, quitOnPurpose, type RecoveryFiles } from '../recovery/live-state';
import { SabhaFlowStore } from '../sabha-flow/sabha-flow-store';
import { readPlace, writePlace } from '../stream/zoom/zoom-place';
import { Leftovers } from '../system/leftovers';

/*
 * pairsafe27 SHOULD-5's pattern beyond its list (the lead's "S5b is YES"): the files Drashti keeps by writing them
 * whole beside themselves and then moving them into place, written rarely, have their bytes on the disk before the
 * move. Without that, a power cut can reach the disk with the move but not the bytes, and the file is left short or
 * empty: the main process's priority, the crash journal, this install's id, the Zoom window's place, the list of
 * programs Drashti started, the Sabha flow's record, a node's index of its media copies (torn, the node copies them
 * all again), or what a quit on purpose leaves for the next start (the show saved at quit and the clean-quit mark:
 * torn, the next start would put the show back as after a crash). Each row watches the real writer through node:fs
 * (or node:fs/promises): the file moved into place was written with flush, before its move, and holds what was kept.
 * Two writers stay as they are, written often (live-state.ts's saves during the show, the stream's state while on
 * air): the reasons are in N/reports/n-pairshould27.md, S5b. Placeholder names and bytes only.
 */

interface Step {
  op: 'write' | 'rename';
  path: string;
  to?: string;
  flush?: boolean;
}
const seen = vi.hoisted(() => ({
  steps: [] as Step[],
  /** A write's options ask for its bytes on the disk before it returns. */
  flushed: (options: unknown): boolean =>
    typeof options === 'object' && options !== null && (options as { flush?: unknown }).flush === true,
}));
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof NodeFs>();
  return {
    ...fs,
    writeFileSync: (...args: Parameters<typeof fs.writeFileSync>) => {
      const [file, , options] = args;
      if (typeof file === 'string')
        seen.steps.push({ op: 'write', path: file, flush: seen.flushed(options) });
      fs.writeFileSync(...args);
    },
    renameSync: (...args: Parameters<typeof fs.renameSync>) => {
      seen.steps.push({ op: 'rename', path: String(args[0]), to: String(args[1]) });
      fs.renameSync(...args);
    },
  };
});
vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof NodeFsPromises>();
  return {
    ...fs,
    writeFile: (...args: Parameters<typeof fs.writeFile>) => {
      const [file, , options] = args;
      if (typeof file === 'string')
        seen.steps.push({ op: 'write', path: file, flush: seen.flushed(options) });
      return fs.writeFile(...args);
    },
    rename: (...args: Parameters<typeof fs.rename>) => {
      seen.steps.push({ op: 'rename', path: String(args[0]), to: String(args[1]) });
      return fs.rename(...args);
    },
  };
});

const made: string[] = [];
let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-flushed-more-'));
  made.push(dir);
  seen.steps.length = 0;
});
afterEach(() => {
  for (const d of made.splice(0))
    rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** Restart recovery's two files (recovery/live-state.ts), in this row's folder. */
const recoveryFiles = (): RecoveryFiles => ({
  state: join(dir, 'live-state.json'),
  cleanMark: join(dir, 'clean-quit.json'),
});

/** The file moved into place at `file` was written with flush (on the disk), before that move. */
function flushedBeforeMove(file: string): void {
  const move = seen.steps.findLastIndex((s) => s.op === 'rename' && s.to === file);
  expect(move, `${basename(file)} is moved into place`).toBeGreaterThanOrEqual(0);
  const beside = seen.steps[move]?.path ?? '';
  const write = seen.steps.slice(0, move).findLastIndex((s) => s.op === 'write' && s.path === beside);
  expect(write, `${basename(beside)} is written before it is moved`).toBeGreaterThanOrEqual(0);
  expect(
    seen.steps[write]?.flush,
    `${basename(beside)} is on the disk (flush) before it is moved to ${basename(file)}`,
  ).toBe(true);
}

describe('a file written rarely beside itself is on the disk before it is moved into place (pairsafe27 S5b)', () => {
  it('the main process’s priority', () => {
    writePriority(dir, 'normal');
    flushedBeforeMove(join(dir, 'drashti-priority.json'));
    expect(readPriority(dir, undefined)).toBe('normal');
  });

  it('the crash journal', () => {
    const file = join(dir, JOURNAL_FILE);
    new CrashJournal(file).add('Placeholder problem', new Date('2026-01-02T03:04:05Z'));
    flushedBeforeMove(file);
    expect(new CrashJournal(file).entries().map((e) => e.what)).toEqual(['Placeholder problem']);
  });

  it('this install’s id', () => {
    const first = installId(dir);
    expect(first.kept).toBe(true);
    flushedBeforeMove(join(dir, INSTALL_ID_FILE));
    expect(installId(dir)).toEqual(first);
  });

  it('the Zoom window’s place', () => {
    const file = join(dir, 'zoom-window.json');
    const place = { x: 40, y: 60, width: 1280, height: 720 };
    writePlace(file, place);
    flushedBeforeMove(file);
    expect(readPlace(file)).toEqual(place);
  });

  it('the list of programs Drashti started', async () => {
    const file = join(dir, 'drashti-children.json');
    const facts = { startedAt: 1_700_000_000_000, path: '/placeholder/ffmpeg' };
    const leftovers = new Leftovers({
      file,
      facts: (pids) => Promise.resolve(new Map(pids.map((pid) => [pid, facts] as const))),
      log: () => undefined,
    });
    await leftovers.started(4242, 'conversion');
    flushedBeforeMove(file);
    expect(leftovers.entries().map((e) => e.pid)).toEqual([4242]);
    seen.steps.length = 0;
    leftovers.forget(4242);
    await leftovers.settled();
    flushedBeforeMove(file);
    expect(leftovers.entries()).toEqual([]);
  });

  it('the Sabha flow’s record', async () => {
    const flowDir = join(dir, 'sabha-flow');
    const reading: FlowReading = {
      status: 'read',
      lang: 'en',
      title: 'Placeholder order',
      headers: ['No.', 'Program', 'Duration'],
      items: [1, 2, 3].map((k) => ({ no: String(k), cells: [`Item ${String(k)}`, '5 min'] })),
    };
    const deps = {
      dir: flowDir,
      draw: (_pdf: string, outDir: string): Promise<PicturesResult> => {
        mkdirSync(outDir, { recursive: true });
        const file = join(outDir, 'page-0001.png');
        writeFileSync(file, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7]));
        return Promise.resolve({
          ok: true,
          width: 1414,
          height: 2000,
          pages: [{ index: 0, file, notes: '' }],
          total: 1,
          failed: [],
          flowReading: reading,
        });
      },
      changed: () => undefined,
      log: () => undefined,
      newId: () => 'flow-0001',
    };
    const pdf = join(dir, 'Placeholder order.pdf');
    writeFileSync(pdf, '%PDF-1.7 placeholder');
    const store = new SabhaFlowStore(deps);
    await store.load();
    const chosen = await store.choose(pdf);
    expect(chosen).toMatchObject({ ok: true });
    seen.steps.length = 0;
    expect(await store.setNow('flow-0001', 1)).toMatchObject({ ok: true });
    flushedBeforeMove(join(flowDir, 'current.json'));
    const again = new SabhaFlowStore(deps);
    await again.load();
    expect(again.snapshot().state).toEqual({ flowId: 'flow-0001', now: 1 });
  });

  it('a node’s index of its media copies', async () => {
    const bytes = Buffer.from('placeholder picture');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const headers = {
      'x-drashti-sha256': sha256,
      'x-drashti-ext': 'jpg',
      'content-length': String(bytes.length),
    };
    const deps = {
      dir: join(dir, 'media'),
      /** Main, answering with the placeholder picture. */
      open: (): Promise<IncomingMessage> => {
        const answer = Object.assign(new PassThrough(), { statusCode: 200, headers });
        answer.end(bytes);
        return Promise.resolve(answer as unknown as IncomingMessage);
      },
      online: () => true,
      inUse: () => [],
      changed: () => undefined,
      log: () => undefined,
      freeBytes: () => 100 * 2 ** 30,
    };
    const copies = new MediaCache(deps);
    copies.setWanted([{ id: 'media-0001', sha256, bytes: bytes.length, ext: 'jpg' }]);
    await expect.poll(() => copies.status(0).ready).toBe(1);
    await copies.close();
    flushedBeforeMove(join(deps.dir, 'index.json'));
    const again = new MediaCache(deps);
    expect(again.pathFor('media-0001')).toBe(join(deps.dir, `${sha256}.jpg`));
    await again.close();
  });

  it('the show saved at a quit on purpose', () => {
    const files = recoveryFiles();
    const writer = new LiveStateWriter(files);
    writer.update(initialEngineState());
    writer.markClean();
    flushedBeforeMove(files.state);
    expect(quitOnPurpose(files)).toBe(writer.session);
  });

  it('the clean-quit mark', () => {
    const files = recoveryFiles();
    const writer = new LiveStateWriter(files);
    writer.update(initialEngineState());
    writer.markClean();
    flushedBeforeMove(files.cleanMark);
    expect(quitOnPurpose(files)).toBe(writer.session);
  });
});
