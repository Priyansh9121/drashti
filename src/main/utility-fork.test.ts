import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { spawnBackupWorker } from './backup/spawn-backup-worker';
import { PdfPrintGeometry } from './documents/pdf-geometry-service';
import { spawnPptxReaderWorker } from './documents/spawn-pptx-reader-worker';
import { spawnEventsWorker } from './events/spawn-worker';
import { spawnImportWorker } from './import/spawn-worker';
import { runQrJob } from './library/qr-worker-run';
import { spawnDownloadWorker } from './links/spawn-worker';
import { spawnNetworkWorker } from './network/network-worker';
import { spawnLinkWorker } from './nodes/link-worker';
import { startReader } from './ocr/reader-process';
import { runReportJob } from './report/report-worker-run';
import { spawnStreamWorker } from './stream/stream-worker';
import { spawnVideoOutWorker } from './video-out/spawn';

/*
 * n4's sweep, CRASH 3 (alpha.27): Electron 44 emits 'error' on a utility process ('FatalError': an out-of-memory or
 * another V8 fatal error in the worker), and then 'exit', whether or not 'error' was heard (electron.d.ts). An 'error'
 * nothing listens for is thrown where it is emitted: in Main, as an uncaught exception, for a worker's end that the
 * caller's 'exit' handling already deals with. Each stand-in child here does what Electron does: 'error', then 'exit'.
 */

interface StandIn {
  emit(event: string, ...args: unknown[]): boolean;
  kill: Mock;
  postMessage: Mock;
}

const state = vi.hoisted(() => ({ children: [] as unknown[], warnings: [] as string[] }));

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events');
  class Child extends EventEmitter {
    pid = 4242;
    stdout = null;
    stderr = null;
    postMessage = vi.fn();
    kill = vi.fn(() => true);
  }
  return {
    utilityProcess: {
      fork: vi.fn(() => {
        const child = new Child();
        state.children.push(child);
        return child;
      }),
    },
    // Imported by video-out/spawn.ts; its videoOutChannel is not called here.
    MessageChannelMain: class {
      port1 = new EventEmitter();
      port2 = new EventEmitter();
    },
  };
});
vi.mock('./log', () => ({
  log: {
    info: vi.fn(),
    warn: vi.fn((line: string) => {
      state.warnings.push(line);
    }),
    error: vi.fn(),
  },
}));
// The in-process stand-ins these two modules also export are not started here.
vi.mock('./network/worker/run', () => ({ runNetworkWorker: vi.fn() }));
vi.mock('./nodes/worker/run', () => ({ runLinkWorker: vi.fn() }));

const LOCATION = '/Users/someone/private folder/worker.js:1:1';
const REPORT = '{"header":{"commandLine":["--secret-switch"]}}';

const last = (): StandIn => state.children.at(-1) as StandIn;

/** A worker's fatal error as Electron gives it: 'error', heard or not, and then 'exit'. */
function fatal(child: StandIn): void {
  expect(() => child.emit('error', 'FatalError', LOCATION, REPORT)).not.toThrow();
  child.emit('exit', 133);
}

/** One line in the log, naming the worker and the kind of error; never where it was, nor the diagnostic report. */
function heardOnce(service: string): void {
  expect(state.warnings).toHaveLength(1);
  const [line] = state.warnings;
  expect(line).toContain(service);
  expect(line).toContain('FatalError');
  expect(line).not.toContain('private folder');
  expect(line).not.toContain('secret');
}

beforeEach(() => {
  state.children.length = 0;
  state.warnings.length = 0;
});

type Heard = (...args: unknown[]) => void;

/** The long-lived workers: each service's own 'exit' listener is what acts on the worker's end. */
const WORKERS: [string, string, (heard: Heard) => void][] = [
  ['backup', 'Drashti backup', (heard) => spawnBackupWorker().onExit(heard)],
  ['PowerPoint reader', 'Drashti document preparation', (heard) => spawnPptxReaderWorker().onExit(heard)],
  ['events', 'Drashti events', (heard) => spawnEventsWorker().onExit(heard)],
  ['import', 'Drashti import', (heard) => spawnImportWorker().onExit(heard)],
  ['link downloads', 'Drashti downloads', (heard) => spawnDownloadWorker().onExit(heard)],
  ['network', 'Drashti network', (heard) => spawnNetworkWorker(() => undefined).onExit(heard)],
  ['nodes', 'Drashti nodes', (heard) => spawnLinkWorker(() => undefined).onExit(heard)],
  ['stream', 'Drashti stream', (heard) => spawnStreamWorker(() => undefined).onExit(heard)],
  ['video out', 'Drashti video out', (heard) => spawnVideoOutWorker(() => undefined).onExit(heard)],
];

describe("a utility process's fatal error is heard, never thrown in Main, and its exit still does what it did", () => {
  it.each(WORKERS)(
    'the %s worker: its exit listener hears the end once, and nothing else is done',
    (_name, service, start) => {
      const exits: unknown[] = [];
      start((code) => exits.push(code));
      const child = last();
      fatal(child);
      expect(exits).toEqual([133]);
      expect(child.kill).not.toHaveBeenCalled();
      heardOnce(service);
    },
  );

  it('a QR code job: it ends with its own try-again answer, as on any exit', async () => {
    const made = runQrJob({} as never);
    const child = last();
    fatal(child);
    await expect(made).resolves.toEqual({ ok: false, message: 'The QR code could not be made: try again.' });
    heardOnce('Drashti QR code');
  });

  it('a report job: it ends with its own not-made answer, as on any exit', async () => {
    const made = runReportJob({} as never);
    const child = last();
    fatal(child);
    await expect(made).resolves.toMatchObject({ ok: false });
    heardOnce('Drashti report');
  });

  it('a book reading: the reader is told it is gone, once, as on any exit', () => {
    const said: unknown[] = [];
    startReader('/reader.js', {} as never, [], (m) => said.push(m));
    const child = last();
    fatal(child);
    expect(said).toEqual([{ kind: 'gone' }]);
    expect(child.kill).not.toHaveBeenCalled();
    heardOnce('Drashti words reader');
  });

  it("a PDF copy's geometry: it is refused with its own words, as on any exit", async () => {
    const made = new PdfPrintGeometry().normalize(
      new Uint8Array(16),
      [{} as never],
      { width: 1, height: 1 },
      new AbortController().signal,
    );
    const child = last();
    fatal(child);
    await expect(made).rejects.toThrow('The printed PDF could not retain its exact geometry.');
    heardOnce('Drashti PDF geometry');
  });
});

/** Every .ts file under a folder, tests left out. */
function sources(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return sources(path);
    return name.endsWith('.ts') && !name.endsWith('.test.ts') ? [path] : [];
  });
}

describe('every utility process Main starts', () => {
  // Electron's utilityProcess by any name is a fork that skips the listener: an alias (`utilityProcess as up`, then
  // `up.fork(`), a destructured `fork`, or `electron.utilityProcess`. So only utility-fork.ts may name it at all
  // (hardening's review of forkerrors, NIT-1).
  it('is started by the one fork that hears its fatal error (the performance harnesses included)', () => {
    const direct = sources(__dirname)
      .filter((path) => /\butilityProcess\b/u.test(readFileSync(path, 'utf8')))
      .map((path) => relative(__dirname, path).split(sep).join('/'));
    expect(direct).toEqual(['utility-fork.ts']);
  });
});
