import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { constants, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/bridge/ipc';
import {
  DEFAULT_LINK_MAX_HEIGHT,
  type LinkHeight,
  type LinkResult,
  type LinkView,
  NOT_TAKEN_REASON,
} from '../../shared/library/links';
import { SIMPLE_MODE_REFUSAL } from '../../shared/controls/mode';
import { lockChannels, refusalFor, refusedNow } from '../ipc/handle';
import { SIMPLE_MODE_LOCKED, simpleModeBounds, simpleModeRefusals } from '../modes/simple-mode';
import { toolEnv, toolFolders } from './youtube-tools';
import { makeDropboxLikeZip, makeZip } from '../import/testing/zip-writer';
import { nodeGet } from './http';
import { LinkService, type LinkServiceDeps, type LinkWorker } from './link-service';
import type { FromWorker, ToWorker } from './protocol';
import { linkWorker } from './worker-logic';
import { ffmpegHere, testFfmpeg } from '../testing/processes/ffmpeg-here';
import { alive, processes } from '../../../tests/e2e/helpers/processes';

/*
 * Import from a Link, the main process's side (Session 25b), with the real
 * download logic run in this process against a local stand-in for Dropbox.
 * Made-up links and placeholder files only (PLAN §6).
 */

const FILE_LINK =
  'https://www.dropbox.com/scl/fi/abc123placeholder/Placeholder%20clip.mp4?rlkey=placeholderkey&dl=0';
const FOLDER_LINK =
  'https://www.dropbox.com/scl/fo/abc123placeholder/def456placeholder?rlkey=placeholderkey&dl=0';
const VIDEO = Buffer.from('placeholder mp4 bytes '.repeat(5000));
/** YouTube's tests: the fake yt-dlp (run by Electron as Node) and Drashti's own FFmpeg for its placeholders. */
const APP = join(__dirname, '..', '..', '..');
const FAKE = join(APP, 'tests', 'e2e', 'helpers', 'shows', 'fake-yt-dlp.cjs');
// The bundled FFmpeg, and on CI's Ubuntu its pinned Linux build (Session 58 CI-1, X15's CI-2).
const FFMPEG = testFfmpeg({ linux: true }, APP);
const ZIP = makeZip([
  { name: 'Placeholder deck.pptx', data: 'placeholder pptx' },
  { name: 'Videos/Placeholder 1080p.mp4', data: VIDEO, deflate: true },
  { name: 'Read me.txt', data: 'placeholder words' },
]);

const probe = vi.hoisted(() => ({
  pause: null as Promise<void> | null,
  denyRemoval: false,
  path: null as string | null,
  removed: false,
}));

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();
  return {
    ...actual,
    async writeFile(...args: Parameters<typeof actual.writeFile>) {
      const [path, data] = args;
      if (
        (probe.pause || probe.denyRemoval) &&
        typeof path === 'string' &&
        data === '' &&
        path.includes('.drashti-download-') &&
        path.endsWith('.part')
      ) {
        probe.path = path;
        if (probe.pause) await probe.pause;
      }
      await actual.writeFile(...args);
    },
    async rm(...args: Parameters<typeof actual.rm>) {
      if (args[0] === probe.path && probe.denyRemoval)
        throw Object.assign(new Error('Placeholder file is still in use.'), { code: 'EBUSY' });
      await actual.rm(...args);
      if (args[0] === probe.path) probe.removed = true;
    },
  };
});

let server: Server | null = null;
let requests = 0;
/** What the stand-in serves for a folder link (the plain zip unless a test says otherwise). */
let folderZip = ZIP;
/** The name the stand-in gives a file link's file (the placeholder clip unless a test says otherwise). */
let fileName = 'Placeholder clip.mp4';

async function standIn(): Promise<string> {
  requests = 0;
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    requests++;
    const url = req.url ?? '';
    if (url.startsWith('/scl/fi/')) {
      res.writeHead(302, { Location: 'https://uc0placeholder.dl.dropboxusercontent.com/cd/0/get/file' });
      res.end();
    } else if (url.startsWith('/cd/0/get/file')) {
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Content-Length': String(VIDEO.length),
        'Content-Disposition': `attachment; filename="${fileName}"`,
      });
      res.end(VIDEO);
    } else if (url.startsWith('/scl/fo/')) {
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="Placeholder folder.zip"',
      });
      res.end(folderZip);
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

afterEach(async () => {
  probe.pause = null;
  probe.denyRemoval = false;
  probe.path = null;
  probe.removed = false;
  folderZip = ZIP;
  fileName = 'Placeholder clip.mp4';
  const s = server;
  server = null;
  if (s) {
    s.closeAllConnections();
    await new Promise((resolve) => s.close(resolve));
  }
});

/** The download logic in this process, answering a little later as a process would. */
function inProcessWorker(): LinkWorker {
  let listener: ((m: FromWorker) => void) | null = null;
  let exit: ((code: number) => void) | null = null;
  const handle = linkWorker(
    (m) => {
      setImmediate(() => listener?.(m));
    },
    { get: nodeGet, freeBytes: () => 100 * 1024 ** 3 },
  );
  return {
    post: (m: ToWorker) => {
      setImmediate(() => {
        handle(m);
      });
    },
    onMessage: (l) => (listener = l),
    onExit: (l) => (exit = l),
    kill: () => {
      handle({ type: 'stop' });
      exit?.(0);
    },
  };
}

/** Lets a test deliver a worker event and act before any following file-system work settles. */
function controlledWorkers() {
  const workers: { messages: ToWorker[]; send(message: FromWorker): void }[] = [];
  const spawn = (): LinkWorker => {
    const messages: ToWorker[] = [];
    let receive: (message: FromWorker) => void = () => {
      throw new Error('Worker has no listener');
    };
    workers.push({ messages, send: (message) => receive(message) });
    return {
      post: (message) => {
        messages.push(message);
      },
      onMessage: (listener) => {
        receive = listener;
      },
      onExit: () => undefined,
      kill: () => undefined,
    };
  };
  return { workers, spawn };
}

interface Harness {
  service: LinkService;
  folder: string;
  logs: string[];
  imported: string[][];
  views: LinkView[];
  air: { on: boolean };
  record: string;
  /** The library's stored highest video quality. */
  stored: { maxHeight: LinkHeight };
}

async function harness(over: Partial<LinkServiceDeps> = {}): Promise<Harness> {
  const origin = await standIn();
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'drashti-links-')));
  const folder = join(root, 'Saved here');
  mkdirSync(folder);
  const logs: string[] = [];
  const imported: string[][] = [];
  const views: LinkView[] = [];
  const air = { on: false };
  const record = join(root, 'link-downloads.json');
  const stored: { maxHeight: LinkHeight } = { maxHeight: DEFAULT_LINK_MAX_HEIGHT };
  const service = new LinkService({
    spawn: inProcessWorker,
    onAir: () => air.on,
    freeBytes: () => 100 * 1024 ** 3,
    freeBytesAsync: (folder) => Promise.resolve(over.freeBytes?.(folder) ?? 100 * 1024 ** 3),
    defaultFolder: join(root, 'Drashti downloads'),
    lastFolder: { get: () => folder, set: () => undefined },
    pickFolder: () => Promise.resolve(null),
    importFiles: (paths) => {
      imported.push(paths);
      return Promise.resolve({ ok: true, runId: 'run-placeholder' });
    },
    changed: (view) => views.push(view),
    log: (_level, message) => logs.push(message),
    record,
    workDir: join(root, 'Link downloads'),
    maxHeight: {
      get: () => stored.maxHeight,
      set: (height) => {
        stored.maxHeight = height;
      },
    },
    route: { testOrigin: origin, guard: true },
    pollMs: 20,
    ...over,
  });
  return { service, folder, logs, imported, views, air, record, stored };
}

async function until(check: () => boolean, ms = 10_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
}

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile())
    .map((e) =>
      join(e.parentPath, e.name)
        .slice(dir.length + 1)
        .split(/[\\/]/u)
        .join('/'),
    )
    .sort();

describe('Import from a Link: Dropbox', () => {
  it('keeps Stop available while checking the saved folder, and does not start a stopped download', async () => {
    const { workers, spawn } = controlledWorkers();
    const { service } = await harness({ spawn });
    let release = (): void => undefined;
    probe.pause = new Promise<void>((resolve) => {
      release = resolve;
    });

    try {
      expect(service.start(FILE_LINK, false, false).ok).toBe(true);
      workers[0]?.send({ type: 'looked', name: 'Placeholder clip.mp4', size: VIDEO.length, zip: false });
      await until(() => probe.path !== null);
      expect(probe.path).toEqual(expect.any(String));
      expect(workers).toHaveLength(1);
      expect(service.view().phase).toBe('looking');
      expect(service.stop()).toMatchObject({ ok: true, view: { phase: 'stopped' } });
      release();
      await until(() => probe.removed);
      expect(workers).toHaveLength(1);
      expect(service.view()).toMatchObject({ phase: 'stopped', saved: null });
    } finally {
      release();
      service.close();
    }
  });

  it('uses the saved folder when the probe writes and its removal is temporarily refused', async () => {
    probe.denyRemoval = true;
    const { service, folder, record } = await harness();
    try {
      expect(service.start(FILE_LINK, false, false).ok).toBe(true);
      await until(() => ['done', 'failed'].includes(service.view().phase));
      expect(service.view()).toMatchObject({ phase: 'done', folderFallback: false, saved: { folder } });
      expect(probe.path).toEqual(expect.any(String));
      expect(JSON.parse(readFileSync(record, 'utf8'))).toEqual([probe.path]);
      expect(readFileSync(join(folder, 'Placeholder clip.mp4'))).toEqual(VIDEO);
    } finally {
      service.close();
    }
  });

  it.each(['missing', 'unwritable'] as const)(
    'saves in the usual folder when the saved folder is %s',
    async (problem) => {
      const root = mkdtempSync(join(tmpdir(), 'drashti-link-fallback-'));
      const previous = join(root, 'Previous downloads');
      const fallback = join(root, 'Drashti downloads');
      if (problem === 'unwritable') writeFileSync(previous, 'placeholder');
      let remembered = previous;
      const { service } = await harness({
        defaultFolder: fallback,
        lastFolder: {
          get: () => remembered,
          set: (folder) => {
            remembered = folder;
          },
        },
      });

      expect(service.start(FILE_LINK, false, false).ok).toBe(true);
      await until(() => ['done', 'failed'].includes(service.view().phase));
      expect(service.view()).toMatchObject({
        phase: 'done',
        folderFallback: true,
        saved: { folder: fallback },
      });
      expect(files(fallback)).toEqual(['Placeholder clip.mp4']);
      expect(remembered).toBe(previous);
      if (problem === 'missing') expect(existsSync(previous)).toBe(false);
      else {
        expect(readFileSync(previous, 'utf8')).toBe('placeholder');
        rmSync(previous);
      }
      mkdirSync(previous);

      expect(service.start(FILE_LINK, false, false).ok).toBe(true);
      await until(() => service.view().phase === 'done');
      expect(service.view()).toMatchObject({ folderFallback: false, saved: { folder: previous } });
      expect(files(previous)).toEqual(['Placeholder clip.mp4']);
      expect(files(fallback)).toEqual(['Placeholder clip.mp4']);
    },
  );

  it('passes the saved original to the import with a cap without waiting for the link fitter', async () => {
    let fitCalls = 0;
    const imported: { paths: string[]; maxHeight?: number }[] = [];
    const h = await harness({
      fitVideo: () => {
        fitCalls++;
        return Promise.resolve({ ok: true, copy: null });
      },
      importFiles: (paths, maxHeight?: number) => {
        imported.push({ paths, maxHeight });
        return Promise.resolve({ ok: true, runId: 'run-placeholder' });
      },
    });

    expect(h.service.start(FILE_LINK, false, false).ok).toBe(true);
    await until(() => h.service.view().phase === 'done');
    expect(fitCalls).toBe(0);
    expect(imported).toEqual([{ paths: [join(h.folder, 'Placeholder clip.mp4')], maxHeight: 1080 }]);
  });

  it('turns an automatic download setup exception into a retryable failure', async () => {
    const { workers, spawn } = controlledWorkers();
    const h = await harness({
      spawn,
      freeBytes: () => {
        throw new Error('placeholder setup exception');
      },
    });
    expect(h.service.start(FILE_LINK, false, false).ok).toBe(true);
    expect(workers).toHaveLength(1);
    expect(() =>
      workers[0]?.send({ type: 'looked', name: 'Placeholder clip.mp4', size: VIDEO.length, zip: false }),
    ).not.toThrow();
    await until(() => h.service.view().phase === 'failed');
    expect(h.service.view()).toMatchObject({
      message: 'Drashti couldn’t start the download. Try again.',
      retryable: true,
    });
    expect(h.logs.join(' ')).not.toContain('placeholder setup exception');
  });

  it('does not accept Stop once a completed download is being saved for import', async () => {
    const { workers, spawn } = controlledWorkers();
    const h = await harness({ spawn });
    expect(h.service.start(FILE_LINK, false, false).ok).toBe(true);
    workers[0]?.send({ type: 'looked', name: 'Placeholder clip.mp4', size: VIDEO.length, zip: false });
    await until(() => workers[1]?.messages.some((message) => message.type === 'download') === true);
    const job = workers[1]?.messages.find((message) => message.type === 'download');
    if (!job) throw new Error('The automatic download did not start');
    writeFileSync(job.part, VIDEO);
    workers[1]?.send({ type: 'downloaded', name: 'Placeholder clip.mp4', bytes: VIDEO.length, zip: false });
    expect(h.service.stop().ok).toBe(false);
    await until(() => h.service.view().phase === 'done');
    expect(files(h.folder)).toEqual(['Placeholder clip.mp4']);
    expect(h.imported).toEqual([[join(h.folder, 'Placeholder clip.mp4')]]);
  });

  it('imports a pasted folder immediately, including its PDFs and pictures, into the open playlist’s import run', async () => {
    folderZip = makeDropboxLikeZip([
      { path: 'Opening.mp4', data: VIDEO },
      { path: 'Week 1/Placeholder.pdf', data: 'placeholder pdf' },
      { path: 'Placeholder.JPG', data: 'placeholder picture' },
      { path: 'Read me.txt', data: 'placeholder words' },
    ]);
    const made: string[] = [];
    const h = await harness({
      folderPlaylist: ({ name }) => {
        made.push(name);
        return { id: 'folder-playlist', name };
      },
    });
    const { service } = h;
    expect(service.start(FOLDER_LINK, false, true).ok).toBe(true);
    await until(() => service.view().phase === 'done');
    expect(service.view()).toMatchObject({
      kind: 'dropbox',
      waiting: [],
      playlist: null,
      notTaken: [{ name: 'Read me.txt', reason: NOT_TAKEN_REASON }],
      runId: 'run-placeholder',
    });
    // X07 (C): saved only if a link takes it in or keeps it waiting.
    expect(files(h.folder).filter((f) => f.endsWith('Read me.txt'))).toEqual([]);
    expect(h.imported).toHaveLength(1);
    expect(h.imported[0]?.map((path) => path.split(/[\\/]/u).at(-1)).sort()).toEqual([
      'Opening.mp4',
      'Placeholder.JPG',
      'Placeholder.pdf',
    ]);
    expect(made).toEqual([]);
  });

  it('saves a folder link’s files in a folder of their own, and imports only the PowerPoint and the MP4', async () => {
    const h = await harness();
    expect(h.service.look('dropbox', FOLDER_LINK).ok).toBe(true);
    await until(() => h.service.view().phase === 'looked');
    expect(h.service.view().look).toEqual({ shape: 'folder', name: 'Placeholder folder', size: null });
    expect(h.service.download().ok).toBe(true);
    await until(() => h.service.view().phase === 'done');
    const view = h.service.view();
    expect(view.saved?.folder).toBe(join(h.folder, 'Placeholder folder'));
    // X07 (C): the text file is left out of the folder, and still said in Not taken.
    expect(view.saved?.files.sort()).toEqual(['Placeholder deck.pptx', 'Videos/Placeholder 1080p.mp4']);
    expect(view.notTaken).toEqual([
      {
        name: 'Read me.txt',
        reason: 'Not a PowerPoint file (.pptx), an MP4 video or a sound, so it was not imported.',
      },
    ]);
    expect(h.imported).toEqual([
      [
        join(h.folder, 'Placeholder folder', 'Placeholder deck.pptx'),
        join(h.folder, 'Placeholder folder', 'Videos', 'Placeholder 1080p.mp4'),
      ],
    ]);
    expect(view.runId).toBe('run-placeholder');
    // Only the unpacked folder is left: no zip, no part-file, no work folder.
    expect(readdirSync(h.folder)).toEqual(['Placeholder folder']);
    expect(files(h.folder)).toEqual([
      'Placeholder folder/Placeholder deck.pptx',
      'Placeholder folder/Videos/Placeholder 1080p.mp4',
    ]);
  });

  it('unpacks a folder zipped as Dropbox zips it (a "/" entry, loose parts, data descriptors) and imports it', async () => {
    folderZip = makeDropboxLikeZip([
      { path: 'Opening.mp4', data: VIDEO },
      { path: 'Week 1/Decks/Placeholder deck.pptx', data: 'placeholder pptx' },
      { path: 'Week 1/Videos/Deep/પ્રવચન 1.mp4', data: VIDEO },
      { path: 'Week 2/Read me.txt', data: 'placeholder words' },
    ]);
    const h = await harness();
    h.service.look('dropbox', FOLDER_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'done' || h.service.view().phase === 'failed');
    expect(h.service.view().message ?? '').not.toMatch(/leave/u);
    expect(h.service.view().phase).toBe('done');
    expect(files(join(h.folder, 'Placeholder folder'))).toEqual([
      'Opening.mp4',
      'Week 1/Decks/Placeholder deck.pptx',
      'Week 1/Videos/Deep/પ્રવચન 1.mp4',
    ]);
    expect(h.service.view().notTaken).toEqual([{ name: 'Week 2/Read me.txt', reason: NOT_TAKEN_REASON }]);
    expect(h.imported[0]?.length).toBe(3);
  });

  it('makes a folder one playlist; its PDFs and pictures wait for the one button (Session 26c)', async () => {
    folderZip = makeDropboxLikeZip([
      { path: 'Opening.mp4', data: VIDEO },
      { path: 'Week 1/Katha.pptx', data: 'placeholder pptx' },
      { path: 'Week 1/Handout.pdf', data: 'placeholder pdf' },
      { path: 'Darshan.JPG', data: 'placeholder picture' },
      { path: 'Read me.txt', data: 'placeholder words' },
    ]);
    const made: { name: string; runId: string; files: { path: string; relative: string }[] }[] = [];
    const later: { playlistId: string; files: { path: string; relative: string }[] }[] = [];
    const h = await harness({
      folderPlaylist: (input) => {
        made.push(input);
        return { id: 'pl-1', name: 'Placeholder folder' };
      },
      addToFolderPlaylist: (input) => {
        later.push(input);
        return input.files.length;
      },
    });
    h.service.look('dropbox', FOLDER_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'done');
    const view = h.service.view();
    expect(view.waiting).toEqual(['Darshan.JPG', 'Week 1/Handout.pdf']);
    expect(view.notTaken.map((n) => n.name)).toEqual(['Read me.txt']);
    expect(view.playlist).toEqual({ id: 'pl-1', name: 'Placeholder folder' });
    expect(made).toHaveLength(1);
    expect(made[0]?.name).toBe('Placeholder folder');
    expect(made[0]?.files.map((f) => f.relative).sort()).toEqual(['Opening.mp4', 'Week 1/Katha.pptx']);
    // Only the decks and videos went to the import by themselves.
    expect(h.imported[0]?.length).toBe(2);
    // The button: the waiting ones, imported and put in the playlist.
    expect((await h.service.addWaiting()).ok).toBe(true);
    expect(h.imported[1]?.map((p) => p.split(/[\\/]/u).slice(-2).join('/')).sort()).toEqual([
      'Placeholder folder/Darshan.JPG',
      'Week 1/Handout.pdf',
    ]);
    expect(later[0]?.playlistId).toBe('pl-1');
    expect(h.service.view()).toMatchObject({ waiting: [], waitingAdded: 2, phase: 'done' });
    expect((await h.service.addWaiting()).ok).toBe(false);
  });

  it('logs which rule refused an unpack, as a short code and never a name', async () => {
    folderZip = makeZip([
      { name: 'Fine.mp4', data: 'x' },
      { name: '../Placeholder secret name.mp4', data: 'y' },
    ]);
    const h = await harness();
    h.service.look('dropbox', FOLDER_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'failed');
    expect(h.service.view().message).toMatch(/would leave the folder/u);
    expect(h.logs).toContain('Links: a Dropbox download stopped (unpack: leave)');
    expect(h.logs.join('\n')).not.toContain('secret');
  });

  it('saves a file link under Dropbox’s name, never over a file already there', async () => {
    const h = await harness();
    mkdirSync(h.folder, { recursive: true });
    writeFileSync(join(h.folder, 'Placeholder clip.mp4'), 'already here');
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    expect(h.service.view().look).toEqual({
      shape: 'file',
      name: 'Placeholder clip.mp4',
      size: VIDEO.length,
    });
    h.service.download();
    await until(() => h.service.view().phase === 'done');
    expect(readFileSync(join(h.folder, 'Placeholder clip.mp4'), 'utf8')).toBe('already here');
    expect(readFileSync(join(h.folder, 'Placeholder clip (2).mp4')).equals(VIDEO)).toBe(true);
    expect(h.service.view().saved).toEqual({ folder: h.folder, files: ['Placeholder clip (2).mp4'] });
    expect(h.imported).toEqual([[join(h.folder, 'Placeholder clip (2).mp4')]]);
  });

  it('saves no file link of a kind it does not take in, and fetches none of it (X07, C)', async () => {
    fileName = 'Placeholder setup.exe';
    const h = await harness();
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    expect(h.service.view().look?.name).toBe('Placeholder setup.exe');
    const asked = requests;
    expect(h.service.download()).toMatchObject({ ok: false, message: NOT_TAKEN_REASON });
    await new Promise((r) => setTimeout(r, 100));
    expect(requests).toBe(asked);
    expect(h.service.view().phase).toBe('looked');
    expect(readdirSync(h.folder)).toEqual([]);
    expect(h.imported).toEqual([]);
  });

  it('a pasted file link of a kind it does not take in fails in the same words, never fetched (X07, C)', async () => {
    const { workers, spawn } = controlledWorkers();
    const h = await harness({ spawn });
    const fetched = () => workers.some((w) => w.messages.some((message) => message.type === 'download'));
    expect(h.service.start(FILE_LINK, false, false).ok).toBe(true);
    workers[0]?.send({ type: 'looked', name: 'Placeholder notes.docx', size: VIDEO.length, zip: false });
    // Ends at once, refused by its name before any download: a download asked of a worker stops the wait too.
    await until(() => ['failed', 'done'].includes(h.service.view().phase) || fetched());
    expect(fetched()).toBe(false);
    expect(h.service.view()).toMatchObject({ phase: 'failed', message: NOT_TAKEN_REASON, retryable: false });
    expect(readdirSync(h.folder)).toEqual([]);
    expect(h.imported).toEqual([]);
  });

  it('the window’s Download of a file link of a kind it does not take in fetches none of it (X07, C)', async () => {
    fileName = 'Placeholder setup.exe';
    const h = await harness();
    // The window checks the link as it is pasted, then its Download starts the download.
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    const asked = requests;
    expect(h.service.start(FILE_LINK, false, false).ok).toBe(true);
    await until(() => ['failed', 'done'].includes(h.service.view().phase));
    await new Promise((r) => setTimeout(r, 100));
    expect(requests).toBe(asked);
    expect(h.service.view()).toMatchObject({ phase: 'failed', message: NOT_TAKEN_REASON, retryable: false });
    expect(readdirSync(h.folder)).toEqual([]);
    expect(h.imported).toEqual([]);
  });

  it('keeps nothing of a file whose name, once downloaded, is of a kind it does not take in (X07, C)', async () => {
    const { workers, spawn } = controlledWorkers();
    const h = await harness({ spawn });
    expect(h.service.start(FILE_LINK, false, false).ok).toBe(true);
    workers[0]?.send({ type: 'looked', name: 'Placeholder clip.mp4', size: VIDEO.length, zip: false });
    await until(() => workers[1]?.messages.some((message) => message.type === 'download') === true);
    const job = workers[1]?.messages.find((message) => message.type === 'download');
    if (!job) throw new Error('The automatic download did not start');
    writeFileSync(job.part, VIDEO);
    workers[1]?.send({
      type: 'downloaded',
      name: 'Placeholder clip.mp4.lnk',
      bytes: VIDEO.length,
      zip: false,
    });
    await until(() => ['failed', 'done'].includes(h.service.view().phase));
    expect(h.service.view()).toMatchObject({ phase: 'failed', message: NOT_TAKEN_REASON, retryable: false });
    expect(existsSync(job.part)).toBe(false);
    expect(readdirSync(h.folder)).toEqual([]);
    expect(h.imported).toEqual([]);
  });

  it('still saves a file link that is a PDF or a picture, as before (X07, C)', async () => {
    fileName = 'Placeholder handout.pdf';
    const h = await harness();
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    expect(h.service.download().ok).toBe(true);
    await until(() => h.service.view().phase === 'done');
    expect(files(h.folder)).toEqual(['Placeholder handout.pdf']);
  });

  it('marks a file link’s file as from the internet before it takes its name (X07, B)', async () => {
    const marked: { path: string; there: boolean }[] = [];
    const h = await harness({
      markFromInternet: (file) => {
        marked.push({ path: file, there: existsSync(file) });
        return Promise.resolve(true);
      },
    });
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'done');
    expect(marked).toHaveLength(1);
    expect(marked[0]?.there).toBe(true);
    expect(dirname(marked[0]?.path ?? '')).toBe(h.folder);
    expect(basename(marked[0]?.path ?? '')).toMatch(/^\.drashti-download-.+\.part$/u);
    expect(files(h.folder)).toEqual(['Placeholder clip.mp4']);
  });

  it('saves the file all the same when its mark cannot be written (X07, B)', async () => {
    const h = await harness({
      markFromInternet: () => Promise.reject(new Error('Placeholder: no streams on this disk')),
    });
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'done' || h.service.view().phase === 'failed');
    expect(h.service.view().phase).toBe('done');
    expect(files(h.folder)).toEqual(['Placeholder clip.mp4']);
    expect(h.imported).toEqual([[join(h.folder, 'Placeholder clip.mp4')]]);
  });

  it('waits while the stream is on air or recording, asking nothing of Dropbox, then carries on', async () => {
    const h = await harness();
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    const asked = requests;
    h.air.on = true;
    h.service.download();
    await until(() => h.service.view().phase === 'waiting');
    expect(h.service.view().waitingFor).toMatch(/on air or recording/u);
    await new Promise((r) => setTimeout(r, 200));
    expect(requests).toBe(asked);
    h.air.on = false;
    await until(() => h.service.view().phase === 'done');
    expect(h.imported).toHaveLength(1);
    expect(h.logs.join('\n')).toMatch(/waits while the stream is on air or recording/u);
  });

  it('waits to check Dropbox metadata while on air, then checks after the stream stops', async () => {
    const h = await harness();
    h.air.on = true;
    expect(h.service.look('dropbox', FILE_LINK).ok).toBe(true);
    expect(h.service.view().waitingFor).toMatch(/on air or recording/u);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(requests).toBe(0);
    expect(h.service.view().look).toBeNull();
    h.air.on = false;
    await until(() => h.service.view().phase === 'looked');
    expect(h.service.view().look).toEqual({
      shape: 'file',
      name: 'Placeholder clip.mp4',
      size: VIDEO.length,
    });
  });

  it('stops when told, keeping nothing', async () => {
    const h = await harness();
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.air.on = true;
    h.service.download();
    await until(() => h.service.view().phase === 'waiting');
    h.service.stop();
    expect(h.service.view().phase).toBe('stopped');
    expect(h.service.view().message).toMatch(/Nothing was kept/u);
    await new Promise((r) => setTimeout(r, 50));
    expect(existsSync(h.folder) ? readdirSync(h.folder) : []).toEqual([]);
    expect(h.imported).toEqual([]);
  });

  it('stopping also clears a work folder made the moment before (not yet in the record)', async () => {
    const h = await harness();
    h.service.look('dropbox', FOLDER_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.air.on = true;
    h.service.download();
    await until(() => h.service.view().phase === 'waiting');
    // As the download process makes it, just before Stop: its message never arrives.
    mkdirSync(join(h.folder, '.drashti-unpacking-placeholder'));
    writeFileSync(join(h.folder, '.drashti-unpacking-placeholder', 'half.mp4'), 'x');
    writeFileSync(join(h.folder, 'keep me.mp4'), 'already here');
    h.service.stop();
    await until(() => !existsSync(join(h.folder, '.drashti-unpacking-placeholder')));
    expect(readdirSync(h.folder)).toEqual(['keep me.mp4']);
  });

  it('refuses to start when the size known up front would leave less than 2 GB free', async () => {
    const h = await harness({ freeBytes: () => 2 * 1024 ** 3 + 1000 });
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    const r = h.service.download();
    expect(r.ok).toBe(false);
    expect(r.ok ? '' : r.message).toMatch(/2 GB free/u);
    expect(h.service.view().phase).toBe('looked');
  });

  it('refuses a second link while a download is going on', async () => {
    const h = await harness();
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.air.on = true;
    h.service.download();
    await until(() => h.service.view().phase === 'waiting');
    const r = h.service.look('dropbox', FOLDER_LINK);
    expect(r.ok ? '' : r.message).toMatch(/download is going on/u);
    h.service.stop();
  });

  it('logs the kind, the sizes and the outcome only: never the link, a name or the folder', async () => {
    const h = await harness();
    h.service.look('dropbox', FOLDER_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'done');
    const log = h.logs.join('\n');
    expect(log).toMatch(/Dropbox/u);
    for (const secret of [
      'abc123placeholder',
      'placeholderkey',
      'Placeholder',
      'Saved here',
      'Read me',
      'dropbox.com',
    ])
      expect(log).not.toContain(secret);
  });

  it('makes a video above 1080p a 1080p copy first (step 4): the copy is imported, the original stays', async () => {
    const asked: string[] = [];
    let waitSaid = false;
    const h = await harness({
      fitVideo: async (path, outDir, maxHeight, report) => {
        asked.push(path);
        expect(maxHeight).toBe(1080);
        report('the stream is on air or recording', null);
        waitSaid = true;
        report(null, 0.5);
        const copy = join(outDir, 'Placeholder 1080p.mp4');
        mkdirSync(outDir, { recursive: true });
        writeFileSync(copy, 'placeholder 1080p copy');
        return Promise.resolve({ ok: true, copy });
      },
    });
    h.service.look('dropbox', FOLDER_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'done');
    const video = join(h.folder, 'Placeholder folder', 'Videos', 'Placeholder 1080p.mp4');
    expect(asked).toEqual([video]);
    expect(waitSaid).toBe(true);
    expect(h.views.some((v) => v.phase === 'converting' && v.waitingFor !== null)).toBe(true);
    // The PowerPoint as it is; the video's copy, not the original.
    expect(h.imported[0]?.[0]).toBe(join(h.folder, 'Placeholder folder', 'Placeholder deck.pptx'));
    expect(h.imported[0]?.[1]).toMatch(/Link downloads/u);
    expect(h.service.view().fitted).toEqual(['Videos/Placeholder 1080p.mp4']);
    // The original is untouched in the folder, and the copy is gone once the import has taken it.
    expect(readFileSync(video).equals(VIDEO)).toBe(true);
    expect(
      existsSync(join(h.folder, '..', 'Link downloads'))
        ? readdirSync(join(h.folder, '..', 'Link downloads'))
        : [],
    ).toEqual([]);
  });

  it('lists a video it could not make 1080p as not taken, and imports the rest', async () => {
    const h = await harness({
      fitVideo: () => Promise.resolve({ ok: false, message: 'FFmpeg could not make it 1080p.' }),
    });
    h.service.look('dropbox', FOLDER_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'done');
    expect(h.imported).toEqual([[join(h.folder, 'Placeholder folder', 'Placeholder deck.pptx')]]);
    expect(h.service.view().notTaken.map((n) => n.name)).toEqual([
      'Read me.txt',
      'Videos/Placeholder 1080p.mp4',
    ]);
    expect(h.service.view().notTaken[1]?.reason).toMatch(
      /above 1080p.*could not make it 1080p.*not imported/u,
    );
  });

  it('clears part-files and work folders a crash left behind, and nothing else', async () => {
    const root = mkdtempSync(join(tmpdir(), 'drashti-links-'));
    const part = join(root, '.drashti-download-1.part');
    const work = join(root, '.drashti-unpacking-abc');
    const other = join(root, 'keep me.mp4');
    writeFileSync(part, 'x');
    mkdirSync(work);
    writeFileSync(other, 'y');
    const record = join(root, 'link-downloads.json');
    writeFileSync(record, JSON.stringify([part, work, other]));
    await harness({ record });
    expect(readdirSync(root)).toEqual(['keep me.mp4']);
  });
});

describe('the highest video quality (Session 25c)', () => {
  it('starts at 1080p, is kept with the library’s settings, and is said in the log', async () => {
    const h = await harness();
    expect(h.service.view().maxHeight).toBe(1080);
    const r = h.service.setMaxHeight(2160);
    expect(r.ok).toBe(true);
    expect(h.stored.maxHeight).toBe(2160);
    expect(h.service.view().maxHeight).toBe(2160);
    expect(h.views.at(-1)?.maxHeight).toBe(2160);
    expect(h.logs).toContain('Links: the highest video quality is now 2160p (4K)');
  });

  it('is read back from the library when Drashti starts', async () => {
    const h = await harness({ maxHeight: { get: () => 4320, set: () => undefined } });
    expect(h.service.view().maxHeight).toBe(4320);
  });

  it('refuses a quality that is not offered, and any change while a download is going on', async () => {
    const h = await harness();
    for (const bad of [720, 1081, '2160', null]) {
      const r = h.service.setMaxHeight(bad);
      expect(r.ok).toBe(false);
      expect(r.ok ? '' : r.message).toContain('Choose 1080p, 1440p, 2160p (4K) or 4320p (8K)');
    }
    expect(h.stored.maxHeight).toBe(1080);
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.air.on = true;
    h.service.download();
    expect(h.service.view().phase).toBe('waiting');
    const busy = h.service.setMaxHeight(1440);
    expect(busy.ok).toBe(false);
    expect(busy.ok ? '' : busy.message).toContain('once the download');
    expect(h.stored.maxHeight).toBe(1080);
    h.service.stop();
  });

  it('is anyone’s in Pro Mode (Session 54, E5: roles are gone), and Simple Mode’s window’s too since Session 56 (From a Link…, whole); never a phone’s or Companion’s in Simple Mode', () => {
    expect(SIMPLE_MODE_LOCKED).not.toContain(IPC.links.setMaxHeight);
    const sound = () => ({ chosen: null, devices: [], state: 'default' as const, checked: true });
    let simple = true;
    lockChannels(
      () => simple,
      simpleModeRefusals(sound),
      simpleModeBounds(() => ({
        playlistId: null,
        playlistOf: () => null,
        holdsMedia: () => false,
        holdsPresentation: () => false,
        kindOf: () => null,
        listsMedia: () => false,
        listsPresentation: () => false,
      })),
    );
    // The window's request, with its height.
    expect(refusalFor(IPC.links.setMaxHeight, [2160])).toBeUndefined();
    // A request with none of the window's arguments (a phone's, Companion's) is refused.
    expect(refusedNow(IPC.links.setMaxHeight)).toBe(true);
    expect(refusalFor(IPC.links.setMaxHeight)?.()).toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
    simple = false;
    expect(refusedNow(IPC.links.setMaxHeight)).toBe(false);
    expect(refusalFor(IPC.links.setMaxHeight)).toBeUndefined();
  });

  it('is what a Dropbox video taller than it is made: at 2160p a 2160p video needs no copy', async () => {
    const asked: number[] = [];
    const h = await harness({
      fitVideo: (_path, _outDir, maxHeight) => {
        asked.push(maxHeight);
        // As ConvertService.fitHeight answers: no copy when the video is that tall or less.
        return Promise.resolve({ ok: true, copy: maxHeight >= 2160 ? null : 'unused' });
      },
    });
    h.service.setMaxHeight(2160);
    h.service.look('dropbox', FOLDER_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'done');
    expect(asked).toEqual([2160]);
    expect(h.service.view().fitted).toEqual([]);
    expect(h.imported[0]?.[1]).toBe(join(h.folder, 'Placeholder folder', 'Videos', 'Placeholder 1080p.mp4'));
  });
});

describe.skipIf(!ffmpegHere(FFMPEG))('YouTube (Session 25c), with the fake yt-dlp', () => {
  /** The link service with YouTube's programs: the fake yt-dlp, told what to do. */
  async function youtube(config: Record<string, unknown> = {}, over: Partial<LinkServiceDeps> = {}) {
    const log = join(mkdtempSync(join(tmpdir(), 'drashti-fake-log-')), 'fake.log');
    // yt-dlp's process each time it starts, as the service tells its process list.
    const tools: number[] = [];
    const h = await harness({
      children: {
        started: (pid) => {
          tools.push(pid);
        },
        ended: () => undefined,
      },
      ...over,
      youtubeLaunch: (work) => ({
        ok: true,
        launch: {
          command: process.execPath,
          prefix: [FAKE],
          env: {
            ...toolEnv(toolFolders(work), process.platform),
            ELECTRON_RUN_AS_NODE: '1',
            DRASHTI_FAKE_YT_DLP_CONFIG: JSON.stringify({ log, steps: 4, stepMs: 20, ...config }),
          },
          deno: 'deno',
          ffmpeg: FFMPEG,
          // Normal, not the lowest Drashti's own yt-dlp runs at: other tests beside these keep CI's Windows busy at
          // normal priority, which starved the fake for 10 s and more (Session 59; youtube-run.test.ts pins the lowest).
          priority: constants.priority.PRIORITY_NORMAL,
        },
      }),
    });
    return { ...h, fakeLog: log, tools };
  }
  /** A process's priority and the processor time it has had, as the system says (for a CI log). */
  const priorityOf = (pid: number) => {
    if (process.platform !== 'win32')
      return spawnSync('ps', ['-o', 'pid=,nice=,time=', '-p', String(pid)], {
        encoding: 'utf8',
      }).stdout.trim();
    const env = { ...process.env };
    delete env['PSModulePath'];
    return spawnSync(
      `${process.env['SystemRoot'] ?? 'C:\\Windows'}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`,
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Get-Process -Id ${String(pid)} -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id) $($_.PriorityClass) $([int]$_.TotalProcessorTime.TotalMilliseconds) ms of processor time" }`,
      ],
      { encoding: 'utf8', env },
    ).stdout.trim();
  };
  const LINK = 'https://youtu.be/AAAAAAAAAAA?si=placeholderShare';
  const starts = (log: string) =>
    (existsSync(log) ? readFileSync(log, 'utf8') : '')
      .split('\n')
      .filter((l) => l.startsWith('start download'));
  /**
   * Whether these processes have ended: by number at once, as a rule. A number still taken is asked of the system,
   * which says when the process with it started: one started after `seen` (when these were seen running) is
   * another, as Windows gives a gone process's number to another within seconds (tests/e2e/helpers/processes.ts; Session
   * 59: CI's Windows, with FFmpeg tests running beside these).
   */
  const ended = (pids: number[], seen: number) => {
    const left = pids.filter(alive);
    if (left.length === 0) return true;
    const asked = Date.now();
    const now = processes();
    if (Date.now() - asked > 1000)
      console.info(`Asking the system for its processes took ${String(Date.now() - asked)} ms`);
    if (now.length === 0) return false;
    // Another process started after these were seen running, and not after now: a start the clock cannot place
    // counts as theirs.
    const at = Date.now();
    const same = now.filter((p) => left.includes(p.pid) && !(p.started > seen && p.started <= at));
    if (same.length === 0)
      console.info(`Process numbers ${left.join(', ')}, taken again by other processes once these had ended`);
    return same.length === 0;
  };
  /**
   * Waits for these processes to end: by number alone for the first 3 s (one taskkill ended can still show for a
   * moment, and asking the system is slow on a busy computer), then as `ended` knows them. One still running after
   * 10 s is named.
   */
  const allEnded = async (pids: number[], seen: number) => {
    const from = Date.now();
    for (;;) {
      if (!pids.some(alive)) return;
      const waited = Date.now() - from;
      if (waited >= 3000 && ended(pids, seen)) return;
      if (waited >= 10_000) {
        const left = processes().filter((p) => pids.includes(p.pid));
        throw new Error(`Still running 10 s on (seen running at ${String(seen)}): ${JSON.stringify(left)}`);
      }
      await new Promise((r) => setTimeout(r, waited >= 3000 ? 500 : 10));
    }
  };
  /** Says each step of a test that took over 2 s, and when it ended (CI's busy Windows: where a slow test's time goes). */
  const pace = (name: string) => {
    const from = Date.now();
    let last = from;
    return (step: string) => {
      const now = Date.now();
      if (now - last > 2000)
        console.info(`${name}: "${step}" took ${String(now - last)} ms (${String(now - from)} ms in)`);
      last = now;
    };
  };
  /**
   * As `until`, and when it gives up it says what the service shows and logged and what the fake yt-dlp noted, so a
   * CI log tells a slow start from a failed one (Session 59: CI's Windows, with FFmpeg tests running beside these).
   */
  const untilShown = async (
    h: { service: LinkService; logs: string[]; fakeLog: string; tools: number[] },
    check: () => boolean,
    ms?: number,
  ) => {
    const from = Date.now();
    try {
      await until(check, ms);
    } catch (error) {
      const fake = existsSync(h.fakeLog)
        ? readFileSync(h.fakeLog, 'utf8').trim().split('\n').join(' | ')
        : '-';
      throw new Error(
        `${String(error)} after ${String(Date.now() - from)} ms. The service: ${JSON.stringify(h.service.view())}. ` +
          `It logged: ${h.logs.join(' | ')}. The fake noted: ${fake}. yt-dlp's processes: ` +
          h.tools.map((pid) => `${String(pid)}: ${priorityOf(pid) || 'gone'}`).join(', '),
        { cause: error },
      );
    }
  };

  it('automatically downloads at the highest offered quality up to 1080p, even with an old 2160p setting', async () => {
    const h = await youtube();
    h.service.setMaxHeight(2160);
    expect(h.service.start(LINK, false, false).ok).toBe(true);
    await until(() => h.service.view().phase === 'done', 60_000);
    expect(h.service.view()).toMatchObject({ kind: 'youtube', choice: { type: 'mp4', height: 1080 } });
    expect(files(h.folder)).toEqual(['Placeholder video.mp4']);
    expect(h.stored.maxHeight).toBe(2160);
  });

  it('automatically downloads YouTube as audio when the operator pastes from Audio', async () => {
    const h = await youtube();
    expect(h.service.start(LINK, true, false).ok).toBe(true);
    await until(() => h.service.view().phase === 'done', 60_000);
    expect(h.service.view()).toMatchObject({ kind: 'youtube', choice: { type: 'mp3', height: null } });
    expect(files(h.folder)).toEqual(['Placeholder video.mp3']);
  });

  it.each(['youtube', 'dropbox'] as const)(
    'keeps %s cleanup on its accepted canonical folder when a display alias is rebound',
    async (kind) => {
      const root = realpathSync(mkdtempSync(join(tmpdir(), 'drashti-link-alias-')));
      const accepted = join(root, 'accepted'),
        rebound = join(root, 'rebound'),
        alias = join(root, 'alias');
      mkdirSync(accepted);
      mkdirSync(rebound);
      symlinkSync(accepted, alias, process.platform === 'win32' ? 'junction' : 'dir');
      let marked = false,
        held = true;
      const over: Partial<LinkServiceDeps> = {
        lastFolder: { get: () => alias, set: () => undefined },
        onAir: () => marked && held,
        markFromInternet: () => {
          marked = true;
          return Promise.resolve(true);
        },
      };
      const h = kind === 'youtube' ? await youtube({}, over) : await harness(over);
      try {
        expect(h.service.start(kind === 'youtube' ? LINK : FILE_LINK, kind === 'youtube', false).ok).toBe(
          true,
        );
        await until(
          () => h.service.view().phase === 'importing' && h.service.view().waitingFor !== null,
          60_000,
        );
        const owned = readdirSync(accepted).find((name) => name.startsWith('.drashti-'));
        expect(owned).toBeTypeOf('string');
        if (!owned) throw new Error('No owned download');
        unlinkSync(alias);
        symlinkSync(rebound, alias, process.platform === 'win32' ? 'junction' : 'dir');
        const replacement = join(rebound, owned);
        const sentinel = kind === 'youtube' ? join(replacement, 'download.mp3') : replacement;
        if (kind === 'youtube') mkdirSync(replacement);
        writeFileSync(sentinel, 'operator rebound sentinel');
        held = false;
        await until(() => h.service.view().phase === 'failed', 60_000);
        expect(existsSync(sentinel)).toBe(true);
        expect(readFileSync(sentinel, 'utf8')).toBe('operator rebound sentinel');
        expect(existsSync(join(accepted, owned))).toBe(false);
        expect(h.imported).toEqual([]);
      } finally {
        held = false;
        h.service.close();
        // Detach the fixture junction before recursively removing its sibling targets.
        if (lstatSync(alias, { throwIfNoEntry: false })) unlinkSync(alias);
        rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      }
    },
  );

  it('preserves a replacement workspace and withdraws its cleanup record when its owned directory identity is lost', async () => {
    const replacement: { workspace?: string; error?: unknown } = {};
    const h = await youtube(
      {},
      {
        markFromInternet: (file) => {
          if (
            basename(file) === 'download.mp3' &&
            replacement.workspace === undefined &&
            replacement.error === undefined
          ) {
            // The real producer has closed, and the completed source is being marked. Publication
            // has not opened its reader yet: Windows can replace this directory in this actual window.
            const work = dirname(file);
            try {
              renameSync(work, `${work}.moved`);
              mkdirSync(work);
              writeFileSync(join(work, 'download.mp3'), 'operator workspace replacement');
              replacement.workspace = work;
            } catch (error) {
              // Main deliberately tolerates mark failures; keep a fixture failure visible to this test.
              replacement.error = error;
            }
          }
          return Promise.resolve(true);
        },
      },
    );
    try {
      expect(h.service.start(LINK, true, false).ok).toBe(true);
      await until(() => replacement.workspace !== undefined || replacement.error !== undefined, 60_000);
      if (replacement.error !== undefined)
        throw new Error('The workspace replacement fixture failed.', { cause: replacement.error });
      const work = replacement.workspace;
      if (!work) throw new Error('No owned workspace');
      const sentinel = join(work, 'download.mp3');
      await until(() => h.service.view().phase === 'failed' || h.service.view().phase === 'done', 60_000);
      expect(h.imported, 'a replacement workspace must never be imported').toEqual([]);
      await until(() => h.service.view().phase === 'failed', 60_000);
      expect(readFileSync(sentinel, 'utf8')).toBe('operator workspace replacement');
      const recorded: unknown = existsSync(h.record) ? JSON.parse(readFileSync(h.record, 'utf8')) : [];
      expect(recorded).not.toContain(work);
      expect(h.imported).toEqual([]);
    } finally {
      h.service.close();
    }
  });

  it.each(['finish', 'close'] as const)(
    'preserves an operator destination written during MP3 marking on %s',
    async (outcome) => {
      let folder = '';
      let close: () => void = () => undefined;
      let replaced = false;
      const sentinel = 'operator replacement during marking';
      const h = await youtube(
        {},
        {
          markFromInternet: (file) => {
            if (basename(file) === 'download.mp3') {
              writeFileSync(join(folder, 'Placeholder video.mp3'), sentinel);
              replaced = true;
              if (outcome === 'close') close();
            }
            return Promise.resolve(true);
          },
        },
      );
      folder = h.folder;
      close = () => {
        h.service.close();
      };
      expect(h.service.start(LINK, true, false).ok).toBe(true);
      await until(() => ['done', 'stopped'].includes(h.service.view().phase), 60_000);
      expect(replaced).toBe(true);
      const target = join(h.folder, 'Placeholder video.mp3');
      expect(existsSync(target)).toBe(true);
      expect(readFileSync(target, 'utf8')).toBe(sentinel);
      if (outcome === 'finish') {
        expect(files(h.folder)).toEqual(['Placeholder video (2).mp3', 'Placeholder video.mp3']);
        expect(h.imported).toEqual([[join(h.folder, 'Placeholder video (2).mp3')]]);
      } else {
        expect(files(h.folder)).toEqual(['Placeholder video.mp3']);
        expect(h.imported).toEqual([]);
      }
    },
  );

  it('does not start importing an MP3 after links close during caption marking, and truthfully keeps its completed media', async () => {
    let close: () => void = () => undefined;
    let closed = false;
    const formats = [{ ext: 'vtt', url: 'https://captions.invalid/placeholder?lang=en' }];
    const h = await youtube(
      { subtitles: { en: formats } },
      {
        markFromInternet: (file) => {
          if (basename(file).startsWith('caption-')) {
            closed = true;
            close();
          }
          return Promise.resolve(true);
        },
      },
    );
    close = () => {
      h.service.close();
    };
    expect(h.service.start(LINK, true, false).ok).toBe(true);
    await until(() => ['done', 'stopped'].includes(h.service.view().phase), 60_000);
    expect(closed).toBe(true);
    expect(h.imported).toEqual([]);
    expect(existsSync(join(h.folder, 'Placeholder video.mp3'))).toBe(true);
    expect(h.service.view()).toMatchObject({ phase: 'stopped', runId: null });
    expect(h.service.view().message).not.toMatch(/nothing.*kept/iu);
  });

  /** Checked first, as the link window does: its Quality shows once the check is done. */
  const looked = async (h: { service: LinkService }) => {
    h.service.reset();
    h.service.look('youtube', LINK);
    await until(() => h.service.view().phase === 'looked');
  };

  it('takes the quality chosen in the window (alpha.24): a height the video offers, above 1080p too, or an MP3 bitrate', async () => {
    const h = await youtube({ heights: [360, 720, 1080, 1440, 2160] });
    await looked(h);
    expect(h.service.start(LINK, false, false, { quality: 720 }).ok).toBe(true);
    await untilShown(h, () => h.service.view().phase === 'done', 60_000);
    expect(h.service.view().choice).toEqual({ type: 'mp4', height: 720 });
    expect(readFileSync(h.fakeLog, 'utf8')).toMatch(/^done mp4 720$/mu);
    expect(h.logs.join('\n')).toMatch(/a YouTube video download starts \(MP4, 720p, about [\d.]+ [KMG]B\)/u);
    // Above 1080p when chosen: the paste's 1080p is only where the choice begins.
    await looked(h);
    expect(h.service.start(LINK, false, false, { quality: 1440 }).ok).toBe(true);
    await untilShown(h, () => h.service.view().phase === 'done', 60_000);
    expect(h.service.view().choice).toEqual({ type: 'mp4', height: 1440 });
    expect(readFileSync(h.fakeLog, 'utf8')).toMatch(/^done mp4 1440$/mu);
    // The sound, at the bitrate chosen (from Audio's window).
    await looked(h);
    expect(h.service.start(LINK, true, false, { quality: 128 }).ok).toBe(true);
    await untilShown(h, () => h.service.view().phase === 'done', 60_000);
    expect(h.service.view().choice).toEqual({ type: 'mp3', height: null, kbps: 128 });
    expect(readFileSync(h.fakeLog, 'utf8')).toMatch(/^done mp3 128K$/mu);
    expect(h.logs.join('\n')).toMatch(
      /a YouTube video download starts \(MP3 at 128 kbps, about [\d.]+ [KMG]B\)/u,
    );
    expect(files(h.folder)).toEqual([
      'Placeholder video (2).mp4',
      'Placeholder video.mp3',
      'Placeholder video.mp4',
    ]);
  });

  it('an upright video (a phone’s, a Short) begins at its 1080p, 1080 × 1920, named by its short side; the old 1080p setting allows it (hunt S3-2)', async () => {
    const h = await youtube({ heights: [640, 854, 1280, 1920], portrait: true });
    await looked(h);
    expect(h.service.view().look?.video?.heights.map((x) => [x.height, x.side])).toEqual([
      [1920, 1080],
      [1280, 720],
      [854, 480],
      [640, 360],
    ]);
    expect(h.logs.join('\n')).toContain('Links: looked at a YouTube video link (up to 1080p)');
    // A Download with no choice: its 1080p, yt-dlp asked for its real height.
    expect(h.service.start(LINK, false, false).ok).toBe(true);
    await untilShown(h, () => h.service.view().phase === 'done', 60_000);
    expect(h.service.view().choice).toEqual({ type: 'mp4', height: 1920 });
    expect(readFileSync(h.fakeLog, 'utf8')).toMatch(/^done mp4 1920$/mu);
    expect(h.logs.join('\n')).toMatch(/a YouTube video download starts \(MP4, 1080p, about [\d.]+ [KMG]B\)/u);
    // The checked Download with a choice (links.download), under the old setting's 1080p: its 1080p is allowed.
    await looked(h);
    expect(h.service.view().maxHeight).toBe(1080);
    const r = h.service.download({ type: 'mp4', height: 1920 });
    expect(r.ok ? '' : r.message).toBe('');
    await untilShown(h, () => h.service.view().phase === 'done', 60_000);
    expect(h.service.view().choice).toEqual({ type: 'mp4', height: 1920 });
    expect(files(h.folder)).toEqual(['Placeholder video (2).mp4', 'Placeholder video.mp4']);
  });

  it('refuses in words a quality the video does not offer, keeping the check; nothing starts until one it offers', async () => {
    const h = await youtube({ heights: [360, 720] });
    await looked(h);
    const say = (r: LinkResult) => (r.ok ? '' : r.message);
    expect(say(h.service.start(LINK, false, false, { quality: 1080 }))).toBe(
      'That quality is not offered by this video. Choose another under Quality.',
    );
    expect(say(h.service.start(LINK, true, false, { quality: 320 }))).toBe(
      'Choose Best, 192 kbps or 128 kbps for the sound.',
    );
    for (const odd of ['high', 7.5, -360, Number.NaN, 1e9])
      expect(say(h.service.start(LINK, false, false, { quality: odd }))).toBe(
        'Choose a quality for the download.',
      );
    expect(h.service.view().phase).toBe('looked');
    expect(starts(h.fakeLog)).toEqual([]);
    expect(h.service.start(LINK, false, false, { quality: 360 }).ok).toBe(true);
    await untilShown(h, () => h.service.view().phase === 'done', 60_000);
    expect(h.service.view().choice).toEqual({ type: 'mp4', height: 360 });
  });

  it('looks, refuses a download above the setting, then saves under the title, with no tick asked', async () => {
    const h = await youtube();
    h.service.look('youtube', LINK);
    await until(() => h.service.view().phase === 'looked');
    const look = h.service.view().look;
    expect(look?.name).toBe('Placeholder video');
    expect(look?.video?.heights.map((x) => x.height)).toEqual([4320, 2160, 1440, 1080, 720]);
    // The qualities offered, never above the setting; no tick (the owner, 6 Nov 2026: the sanstha approves Drashti).
    const say = (r: ReturnType<LinkService['download']>) => (r.ok ? '' : r.message);
    expect(say(h.service.download())).toContain('Choose MP4 (the video) or MP3 (its sound only).');
    expect(say(h.service.download({ type: 'mp4', height: 2160 }))).toContain(
      'Above 1080p, the highest video quality allowed',
    );
    expect(say(h.service.download({ type: 'mp4', height: 999 }))).toContain('qualities this video offers');
    expect(h.service.view().phase).toBe('looked');
    expect(h.service.download({ type: 'mp4', height: 1080 }).ok).toBe(true);
    expect(h.service.view().choice).toEqual({ type: 'mp4', height: 1080 });
    await until(() => h.service.view().phase === 'done', 30_000);
    expect(files(h.folder)).toEqual(['Placeholder video.mp4']);
    expect(h.imported).toEqual([[join(h.folder, 'Placeholder video.mp4')]]);
    // The same video again, as MP3, then MP4: never over a file already there.
    for (const type of ['mp3', 'mp4'] as const) {
      h.service.reset();
      h.service.look('youtube', LINK);
      await until(() => h.service.view().phase === 'looked');
      expect(h.service.download({ type, height: type === 'mp4' ? 720 : null }).ok).toBe(true);
      await until(() => h.service.view().phase === 'done', 30_000);
    }
    expect(files(h.folder)).toEqual([
      'Placeholder video (2).mp4',
      'Placeholder video.mp3',
      'Placeholder video.mp4',
    ]);
    // No hidden work folder left in the folder, and Drashti's own work folders are empty.
    expect(readdirSync(h.folder).filter((n) => n.startsWith('.'))).toEqual([]);
    expect(readdirSync(join(h.folder, '..', 'Link downloads'))).toEqual([]);
  });

  it('marks the saved video as from the internet before it takes its name (X07, B)', async () => {
    const marked: { path: string; there: boolean }[] = [];
    const h = await youtube(
      {},
      {
        markFromInternet: (file) => {
          marked.push({ path: file, there: existsSync(file) });
          return Promise.resolve(true);
        },
      },
    );
    h.service.look('youtube', LINK);
    await until(() => h.service.view().phase === 'looked');
    expect(h.service.download({ type: 'mp4', height: 1080 }).ok).toBe(true);
    await until(() => h.service.view().phase === 'done', 30_000);
    expect(marked).toHaveLength(1);
    expect(marked[0]?.there).toBe(true);
    expect(marked[0]?.path).not.toBe(join(h.folder, 'Placeholder video.mp4'));
    expect(files(h.folder)).toEqual(['Placeholder video.mp4']);
  });

  it('keeps no file under the video’s name, and says nothing, when links close while it is marked (partclose)', async () => {
    let release = (): void => undefined;
    const marked: string[] = [];
    const h = await youtube(
      {},
      {
        markFromInternet: (file) => {
          marked.push(file);
          return new Promise((resolve) => {
            release = () => resolve(true);
          });
        },
      },
    );
    h.service.look('youtube', LINK);
    await until(() => h.service.view().phase === 'looked');
    expect(h.service.download({ type: 'mp4', height: 1080 }).ok).toBe(true);
    // Within the test's own 20 s, so a failure is the expect's, not a timeout.
    await until(() => marked.length === 1 || h.service.view().phase === 'done', 15_000).catch(
      () => undefined,
    );
    expect(marked, 'the video is marked').toHaveLength(1);
    h.service.close();
    release();
    await until(() => readdirSync(h.folder).length === 0).catch(() => undefined);
    expect(readdirSync(h.folder), 'the downloads folder').toEqual([]);
    expect(h.views.filter((view) => view.phase === 'failed')).toEqual([]);
    expect(h.imported).toEqual([]);
  });

  it('leaves Links stopped, saying nothing was kept, when links close mid-save of a video: a new look is taken (partclose)', async () => {
    let release = (): void => undefined;
    const marked: string[] = [];
    const h = await youtube(
      {},
      {
        markFromInternet: (file) => {
          marked.push(file);
          return new Promise((resolve) => {
            release = () => resolve(true);
          });
        },
      },
    );
    h.service.look('youtube', LINK);
    await until(() => h.service.view().phase === 'looked');
    expect(h.service.download({ type: 'mp4', height: 1080 }).ok).toBe(true);
    // Within the test's own 20 s, so a failure is the expect's, not a timeout.
    await until(() => marked.length === 1 || h.service.view().phase === 'done', 15_000).catch(
      () => undefined,
    );
    expect(marked, 'the video is marked').toHaveLength(1);
    h.service.close();
    release();
    await until(() => h.service.view().phase !== 'importing').catch(() => undefined);
    expect(h.service.view()).toMatchObject({
      phase: 'stopped',
      message: 'Stopped. Nothing was kept.',
      waitingFor: null,
      progress: null,
      retryable: false,
    });
    expect(h.service.look('youtube', LINK).ok, 'a new look').toBe(true);
  });

  it('saves a later video as before once links were closed (the access stop keeps Drashti running; partclose)', async () => {
    const h = await youtube();
    h.service.close();
    h.service.look('youtube', LINK);
    await until(() => h.service.view().phase === 'looked');
    expect(h.service.download({ type: 'mp4', height: 1080 }).ok).toBe(true);
    // Within the test's own 20 s, so a failure is the expect's, not a timeout.
    await until(() => h.service.view().phase === 'done' || h.service.view().phase === 'failed', 15_000).catch(
      () => undefined,
    );
    expect(h.service.view().phase).toBe('done');
    expect(files(h.folder)).toEqual(['Placeholder video.mp4']);
  });

  it('logs the kind, the sizes and the outcome only: never the link, the id, the title or a file name', async () => {
    const h = await youtube({ title: 'Placeholder secret title' });
    h.service.look('youtube', LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download({ type: 'mp4', height: 720 });
    await untilShown(h, () => h.service.view().phase === 'done', 18_000);
    const log = h.logs.join('\n');
    expect(log).toContain('Links: looked at a YouTube video link (up to 4320p (8K))');
    expect(log).toMatch(/Links: a YouTube video download starts \(MP4, 720p, about [\d.]+ [KMG]B\)/u);
    for (const secret of [
      'AAAAAAAAAAA',
      'youtu',
      'placeholderShare',
      'Placeholder secret title',
      '.mp4',
      h.folder,
    ])
      expect(log).not.toContain(secret);
  });

  it('waits while on air, never starting yt-dlp; stops one going (its child too), then carries on', async () => {
    // The first run waits at 5,000 bytes, so going on air always finds it part-way (Session 59: on CI's Windows
    // under load, the hold once came after the whole 1.8 s download had finished and removed its part-file).
    const step = pace('waits while on air');
    const h = await youtube({ steps: 30, stepMs: 60, pauseAt: 5000 });
    step('made');
    h.service.look('youtube', LINK);
    await until(() => h.service.view().phase === 'looked');
    step('looked');
    h.air.on = true;
    h.service.download({ type: 'mp4', height: 720 });
    expect(h.service.view().phase).toBe('waiting');
    await new Promise((r) => setTimeout(r, 300));
    expect(starts(h.fakeLog)).toEqual([]);
    h.air.on = false;
    await untilShown(h, () => (h.service.view().progress?.done ?? 0) > 3000);
    step('started off air');
    const seen = Date.now();
    h.air.on = true;
    await until(() => h.service.view().phase === 'waiting');
    step('waiting again');
    const [first] = starts(h.fakeLog).map((l) => l.split(' '));
    const pid = Number(first?.[4]);
    const child = Number(first?.[6]);
    await allEnded([pid, child], seen);
    step('yt-dlp ended');
    h.air.on = false;
    await until(() => h.service.view().phase === 'done', 60_000);
    step('done');
    expect(starts(h.fakeLog)).toHaveLength(2);
    expect(readFileSync(h.fakeLog, 'utf8')).toMatch(/^resume \d+$/mu);
    expect(files(h.folder)).toEqual(['Placeholder video.mp4']);
  });

  it('a look waits while on air, never starting yt-dlp; one going stops (its child too), then looks again', async () => {
    const step = pace('a look waits while on air');
    const h = await youtube({ lookMs: 1500 });
    step('made');
    const looks = () =>
      (existsSync(h.fakeLog) ? readFileSync(h.fakeLog, 'utf8') : '')
        .split('\n')
        .filter((l) => l.startsWith('start look'))
        .map((l) => l.split(' '));
    h.air.on = true;
    expect(h.service.look('youtube', LINK).ok).toBe(true);
    expect(h.service.view().phase).toBe('looking');
    expect(h.service.view().waitingFor).toMatch(/on air or recording/u);
    await new Promise((r) => setTimeout(r, 300));
    expect(looks()).toEqual([]);
    // Off air: it looks. On air again while it looks: yt-dlp and its child stop, and it waits.
    h.air.on = false;
    await untilShown(h, () => looks().length === 1);
    step('looking off air');
    const seen = Date.now();
    expect(h.service.view().waitingFor).toBeNull();
    h.air.on = true;
    await until(() => h.service.view().waitingFor !== null);
    step('waiting again');
    const [first] = looks();
    await allEnded([Number(first?.[4]), Number(first?.[6])], seen);
    step('yt-dlp ended');
    await new Promise((r) => setTimeout(r, 300));
    expect(h.service.view().phase).toBe('looking');
    expect(looks()).toHaveLength(1);
    // Off air: it looks again, and the details come.
    h.air.on = false;
    await until(() => h.service.view().phase === 'looked', 30_000);
    step('looked');
    expect(h.service.view().waitingFor).toBeNull();
    expect(h.service.view().look?.name).toBe('Placeholder video');
    expect(looks()).toHaveLength(2);
    const log = h.logs.join('\n');
    expect(log).toContain('Links: looking at a YouTube link waits while the stream is on air or recording');
    expect(log).toContain('Links: looking at the YouTube link carries on');
  });

  it('a quit stops yt-dlp and all it started, and leaves no part-file', async () => {
    const step = pace('a quit stops yt-dlp');
    const h = await youtube({ steps: 200, stepMs: 60 });
    step('made');
    h.service.look('youtube', LINK);
    await until(() => h.service.view().phase === 'looked');
    step('looked');
    h.service.download({ type: 'mp4', height: 720 });
    await until(() => (h.service.view().progress?.done ?? 0) > 1000);
    step('downloading');
    const seen = Date.now();
    expect(readdirSync(h.folder).some((n) => n.startsWith('.drashti-youtube-'))).toBe(true);
    h.service.close();
    step('closed');
    const [first] = starts(h.fakeLog).map((l) => l.split(' '));
    await allEnded([Number(first?.[4]), Number(first?.[6])], seen);
    step('yt-dlp ended');
    expect(readdirSync(h.folder)).toEqual([]);
  });

  it('a quit goes on when the stopped programs still hold their work folder (Windows): the next start clears it', async () => {
    const workDir = join(mkdtempSync(join(tmpdir(), 'drashti-tools-work-')), 'Link downloads');
    const h = await youtube({ steps: 200, stepMs: 60 }, { workDir });
    h.service.look('youtube', LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download({ type: 'mp4', height: 720 });
    await until(() => (h.service.view().progress?.done ?? 0) > 1000);
    const seen = Date.now();
    // Its work folder cannot be removed yet, as on Windows the moment after its programs were stopped.
    chmodSync(workDir, 0o555);
    try {
      expect(() => {
        h.service.close();
      }).not.toThrow();
    } finally {
      chmodSync(workDir, 0o755);
    }
    const [first] = starts(h.fakeLog).map((l) => l.split(' '));
    await allEnded([Number(first?.[4]), Number(first?.[6])], seen);
    expect(readdirSync(h.folder)).toEqual([]);
    // The next start clears it: at once, or once it can when Windows still holds it a moment after its programs
    // ended (Session 59: that start threw EPERM; a start never fails on it now, below).
    await harness({ workDir });
    await until(() => !existsSync(workDir) || readdirSync(workDir).length === 0, 10_000);
  });

  it('says plainly why a video cannot be had, and when YouTube’s programs are missing', async () => {
    const h = await youtube({ live: 'is_live' });
    h.service.look('youtube', LINK);
    await until(() => h.service.view().phase === 'idle' && h.service.view().message !== null);
    expect(h.service.view().message).toBe('That is a live stream still going. Download it after it ends.');
    const missing = await harness({
      youtubeLaunch: () => ({ ok: false, message: 'Drashti’s copy of yt-dlp or Deno is missing.' }),
    });
    const r = missing.service.look('youtube', LINK);
    expect(r.ok ? '' : r.message).toBe('Drashti’s copy of yt-dlp or Deno is missing.');
  });
});

describe('a start with something still held (Session 59)', () => {
  /**
   * Holds a folder as programs stopped a moment ago can still hold theirs (Windows): there, a program running in it;
   * elsewhere, the folder made read-only. Gives back how to let go.
   */
  async function hold(dir: string): Promise<() => Promise<void>> {
    if (process.platform !== 'win32') {
      chmodSync(dir, 0o555);
      return () => {
        chmodSync(dir, 0o755);
        return Promise.resolve();
      };
    }
    const program = spawn(
      process.execPath,
      ['-e', "process.stdout.write('running'); setInterval(() => undefined, 1000)"],
      { cwd: dir, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', 'pipe', 'ignore'] },
    );
    // It holds the folder once it runs, which it says: 'spawn' comes before its start has made the folder its own
    // (Session 59: on CI's Windows under load, the start then emptied the folder at once).
    await new Promise<void>((resolve, reject) => {
      program.stdout.once('data', () => {
        resolve();
      });
      program.once('error', reject);
      program.once('exit', (code) => {
        reject(new Error(`the program holding the folder ended (${String(code)})`));
      });
    });
    return async () => {
      const ended = new Promise<void>((resolve) => {
        program.once('exit', () => {
          resolve();
        });
      });
      program.kill();
      await ended;
    };
  }

  it('the links start even when their work folder cannot be emptied yet: it is emptied once nothing holds it', async () => {
    // Session 59's whole Windows unit suite: the next start met the work folder still held by the programs stopped a
    // moment before, and the service's constructor threw EPERM, so the links could not start.
    const workDir = join(mkdtempSync(join(tmpdir(), 'drashti-tools-work-')), 'Link downloads');
    const tools = join(workDir, 'youtube-placeholder');
    mkdirSync(tools, { recursive: true });
    writeFileSync(join(tools, 'placeholder.part'), 'placeholder');
    const letGo = await hold(tools);
    let h: Harness;
    try {
      h = await harness({ workDir });
    } finally {
      await letGo();
    }
    expect(h.service.view().phase).toBe('idle');
    expect(h.logs.join('\n')).toContain('Links: the work folder could not be emptied yet');
    // Let go: what was in it is removed in the background, with nothing asked of anyone.
    await until(() => !existsSync(tools), 15_000);
  });

  it('nor when a leftover the last quit could not remove is still held: it stays in the record until it is gone', async () => {
    const root = mkdtempSync(join(tmpdir(), 'drashti-leftover-'));
    const leftover = join(
      root,
      'Placeholder saved here',
      '.drashti-youtube-00000000-0000-4000-8000-000000000000',
    );
    mkdirSync(leftover, { recursive: true });
    writeFileSync(join(leftover, 'placeholder.part'), 'placeholder');
    const record = join(root, 'link-downloads.json');
    writeFileSync(record, JSON.stringify([leftover]));
    const letGo = await hold(leftover);
    let h: Harness;
    try {
      h = await harness({ record });
      // While it is held it stays in the record, so a quit now still leaves it to the next start.
      expect(JSON.parse(readFileSync(record, 'utf8'))).toEqual([leftover]);
    } finally {
      await letGo();
    }
    expect(h.service.view().phase).toBe('idle');
    expect(h.logs.join('\n')).toContain('Links: a download’s leftover could not be removed yet');
    await until(() => !existsSync(leftover), 15_000);
    await until(() => !existsSync(record) || !readFileSync(record, 'utf8').includes('.drashti-youtube-'));
  });
});

describe('the playlist a download went into last (Session 54, F1)', () => {
  it('is kept with the library’s settings and said in the view, so the dialog offers it first', async () => {
    const saved: { id: string | null } = { id: 'placeholder-playlist-before' };
    const h = await harness({
      lastPlaylist: {
        get: () => saved.id,
        set: (id) => {
          saved.id = id;
        },
      },
    });
    expect(h.service.view().lastPlaylist).toBe('placeholder-playlist-before');
    expect(h.service.setPlaylist('placeholder-playlist-after').ok).toBe(true);
    expect(saved.id).toBe('placeholder-playlist-after');
    expect(h.service.view().lastPlaylist).toBe('placeholder-playlist-after');
    expect(h.views.at(-1)?.lastPlaylist).toBe('placeholder-playlist-after');
    // Another link keeps it.
    expect(h.service.reset().ok).toBe(true);
    expect(h.service.view().lastPlaylist).toBe('placeholder-playlist-after');
    // Only a playlist's id is kept.
    for (const wrong of [null, 7, '', 'x'.repeat(201)]) expect(h.service.setPlaylist(wrong).ok).toBe(false);
    expect(saved.id).toBe('placeholder-playlist-after');
  });

  it('is none until a download goes into one', async () => {
    const h = await harness();
    expect(h.service.view().lastPlaylist).toBeNull();
  });

  it('is every person’s in Pro Mode; in Simple Mode a playlist, never a template or a folder (Session 56: From a Link… goes into the open one)', () => {
    expect(SIMPLE_MODE_LOCKED).not.toContain(IPC.links.setPlaylist);
    let simple = true;
    const kinds: Record<string, 'playlist' | 'folder' | 'template'> = {
      'placeholder-one': 'playlist',
      'placeholder-other': 'playlist',
      'placeholder-folder': 'folder',
      'placeholder-template': 'template',
    };
    lockChannels(
      () => simple,
      simpleModeRefusals(() => ({ chosen: null, devices: [], state: 'default' as const, checked: true })),
      simpleModeBounds(() => ({
        playlistId: 'placeholder-one',
        playlistOf: () => null,
        holdsMedia: () => false,
        holdsPresentation: () => false,
        kindOf: (id) => kinds[id] ?? null,
        listsMedia: () => false,
        listsPresentation: () => false,
      })),
    );
    expect(refusalFor(IPC.links.setPlaylist, ['placeholder-one'])).toBeUndefined();
    expect(refusalFor(IPC.links.setPlaylist, ['placeholder-other'])).toBeUndefined();
    for (const id of ['placeholder-folder', 'placeholder-template', 'placeholder-none'])
      expect(refusalFor(IPC.links.setPlaylist, [id])?.(), id).toEqual({
        ok: false,
        message: SIMPLE_MODE_REFUSAL,
      });
    // A request with none of the window's arguments (a phone's, Companion's) is refused.
    expect(refusedNow(IPC.links.setPlaylist)).toBe(true);
    simple = false;
    expect(refusedNow(IPC.links.setPlaylist)).toBe(false);
  });
});

/*
 * U19: a folder link's zip carries Windows' mark of a file from the internet before it is unpacked, as a file link's
 * file does before it takes its name (X07, B); the unpack marks each file it makes (unzip.ts). A mark that cannot be
 * written never fails a save, and a stop while it is written keeps nothing of the folder.
 */
describe('a folder link’s zip marked as from the internet (U19)', () => {
  it('is marked before it is unpacked', async () => {
    const marked: { path: string; there: boolean }[] = [];
    const h = await harness({
      markFromInternet: (file) => {
        marked.push({ path: file, there: existsSync(file) });
        return Promise.resolve(true);
      },
    });
    h.service.look('dropbox', FOLDER_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'done' || h.service.view().phase === 'failed');
    expect(h.service.view().phase).toBe('done');
    expect(marked).toHaveLength(1);
    expect(marked[0]?.there).toBe(true);
    expect(dirname(marked[0]?.path ?? '')).toBe(h.folder);
    expect(basename(marked[0]?.path ?? '')).toMatch(/^\.drashti-download-.+\.part$/u);
  });

  it('is unpacked all the same when its mark cannot be written', async () => {
    const h = await harness({
      markFromInternet: () => Promise.reject(new Error('Placeholder: no streams on this disk')),
    });
    h.service.look('dropbox', FOLDER_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'done' || h.service.view().phase === 'failed').catch(
      () => undefined,
    );
    expect(h.service.view().phase).toBe('done');
    expect(h.imported).toHaveLength(1);
  });

  it('keeps nothing of a folder stopped while its zip is marked, not even a zip the mark made anew', async () => {
    let release = (): void => undefined;
    const marked: string[] = [];
    const h = await harness({
      markFromInternet: (file) => {
        marked.push(file);
        return new Promise((resolve) => {
          release = () => resolve(true);
        });
      },
    });
    h.service.look('dropbox', FOLDER_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => marked.length === 1 || h.service.view().phase === 'done').catch(() => undefined);
    expect(marked, 'the zip is marked').toHaveLength(1);
    const zip = marked[0] ?? '';
    expect(h.service.stop().ok).toBe(true);
    await until(() => !existsSync(zip));
    // On NTFS, writing the mark's stream on a file removed meanwhile makes the file anew (empty).
    writeFileSync(zip, '');
    release();
    await until(() => !existsSync(zip)).catch(() => undefined);
    expect(existsSync(zip), 'the zip the mark made anew').toBe(false);
    expect(h.service.view().phase).toBe('stopped');
    expect(readdirSync(h.folder)).toEqual([]);
  });
});

describe('a download Drashti closes while its file is marked (partclose)', () => {
  /** Whether the record of part-files names `path` (none at all names nothing). */
  const recorded = (record: string, path: string): boolean => {
    try {
      return (JSON.parse(readFileSync(record, 'utf8')) as unknown[]).includes(path);
    } catch {
      return false;
    }
  };

  /** A file link downloaded to its .part, whose mark waits until `release`. */
  async function markWaits(
    before: (h: Harness) => void = () => undefined,
  ): Promise<{ h: Harness; part: string; release: () => void }> {
    let release = (): void => undefined;
    const marked: string[] = [];
    const h = await harness({
      markFromInternet: (file) => {
        marked.push(file);
        return new Promise((resolve) => {
          release = () => resolve(true);
        });
      },
    });
    before(h);
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => marked.length === 1 || h.service.view().phase === 'done').catch(() => undefined);
    expect(marked, 'the .part is marked').toHaveLength(1);
    return { h, part: marked[0] ?? '', release: () => release() };
  }

  it('keeps nothing under the download’s name, and imports nothing, when the mark makes the .part anew', async () => {
    const { h, part, release } = await markWaits();
    h.service.close();
    expect(existsSync(part), 'the .part, removed at the close').toBe(false);
    // On NTFS, writing the mark's stream on a file removed meanwhile makes the file anew (empty).
    writeFileSync(part, '');
    release();
    await until(() => readdirSync(h.folder).length === 0 && !recorded(h.record, part)).catch(() => undefined);
    expect(readdirSync(h.folder), 'the downloads folder').toEqual([]);
    expect(h.imported).toEqual([]);
    expect(h.views.filter((view) => view.phase === 'failed')).toEqual([]);
    expect(recorded(h.record, part), 'the .part in the record once its mark has settled').toBe(false);
    expect(existsSync(h.record), 'the record, once nothing is left in it').toBe(false);
  });

  it('says nothing, and leaves no file under the download’s name, when the .part is not made anew', async () => {
    const { h, part, release } = await markWaits();
    h.service.close();
    release();
    await until(() => readdirSync(h.folder).length === 0 && !recorded(h.record, part)).catch(() => undefined);
    expect(readdirSync(h.folder), 'the downloads folder').toEqual([]);
    expect(h.views.filter((view) => view.phase === 'failed')).toEqual([]);
    expect(h.imported).toEqual([]);
  });

  it('keeps the .part in the record through a quit while it is marked: the next start removes one made anew', async () => {
    const { h, part, release } = await markWaits();
    try {
      h.service.close();
      expect(recorded(h.record, part), 'the .part in the record after the quit').toBe(true);
      // The quit's process ends before the mark is written; on NTFS that write made the file anew (empty).
      writeFileSync(part, '');
      await harness({ record: h.record });
      expect(existsSync(part), 'the .part made anew, after the next start').toBe(false);
    } finally {
      release();
    }
  });

  it('keeps no record of a folder’s zip whose mark had settled before the quit', async () => {
    const { workers, spawn } = controlledWorkers();
    const h = await harness({ spawn, markFromInternet: () => Promise.resolve(true) });
    expect(h.service.start(FOLDER_LINK, false, false).ok).toBe(true);
    workers[0]?.send({ type: 'looked', name: 'Placeholder folder', size: ZIP.length, zip: true });
    await until(() => workers[1]?.messages.some((message) => message.type === 'download') === true);
    const job = workers[1]?.messages.find((message) => message.type === 'download');
    if (!job) throw new Error('The automatic download did not start');
    writeFileSync(job.part, ZIP);
    workers[1]?.send({ type: 'downloaded', name: 'Placeholder folder.zip', bytes: ZIP.length, zip: true });
    await until(() => workers[1]?.messages.some((message) => message.type === 'unpack') === true);
    h.service.close();
    expect(existsSync(job.part), 'the zip, removed at the quit').toBe(false);
    expect(existsSync(h.record), 'the record after the quit').toBe(false);
  });

  it('keeps no record of a folder’s zip once its mark, in flight at the close, has settled', async () => {
    let release = (): void => undefined;
    const marked: string[] = [];
    const h = await harness({
      markFromInternet: (file) => {
        marked.push(file);
        return new Promise((resolve) => {
          release = () => resolve(true);
        });
      },
    });
    h.service.look('dropbox', FOLDER_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => marked.length === 1 || h.service.view().phase === 'done').catch(() => undefined);
    expect(marked, 'the zip is marked').toHaveLength(1);
    const zip = marked[0] ?? '';
    h.service.close();
    expect(recorded(h.record, zip), 'the zip in the record after the close').toBe(true);
    // On NTFS, writing the mark's stream on a file removed meanwhile makes the file anew (empty).
    writeFileSync(zip, '');
    release();
    await until(() => !existsSync(zip) && !recorded(h.record, zip)).catch(() => undefined);
    expect(existsSync(zip), 'the zip the mark made anew').toBe(false);
    expect(recorded(h.record, zip), 'the zip in the record once its mark has settled').toBe(false);
    expect(readdirSync(h.folder)).toEqual([]);
  });

  it('never touches a file the operator already had under the download’s name', async () => {
    const own = 'the operator’s own placeholder clip';
    const { h, part, release } = await markWaits((h) => {
      writeFileSync(join(h.folder, 'Placeholder clip.mp4'), own);
    });
    h.service.close();
    release();
    await until(() => readdirSync(h.folder).length === 1 && !recorded(h.record, part)).catch(() => undefined);
    expect(readdirSync(h.folder), 'the downloads folder').toEqual(['Placeholder clip.mp4']);
    expect(readFileSync(join(h.folder, 'Placeholder clip.mp4'), 'utf8')).toBe(own);
    expect(h.imported).toEqual([]);
  });

  it('keeps a folder’s zip in the record through a stop and then a quit while it is marked', async () => {
    let release = (): void => undefined;
    const marked: string[] = [];
    const h = await harness({
      markFromInternet: (file) => {
        marked.push(file);
        return new Promise((resolve) => {
          release = () => resolve(true);
        });
      },
    });
    try {
      h.service.look('dropbox', FOLDER_LINK);
      await until(() => h.service.view().phase === 'looked');
      h.service.download();
      await until(() => marked.length === 1 || h.service.view().phase === 'done').catch(() => undefined);
      expect(marked, 'the zip is marked').toHaveLength(1);
      const zip = marked[0] ?? '';
      expect(h.service.stop().ok).toBe(true);
      await until(() => !existsSync(zip));
      h.service.close();
      expect(recorded(h.record, zip), 'the zip in the record after the stop and the quit').toBe(true);
      // The quit's process ends before the mark is written; on NTFS that write made the file anew (empty).
      writeFileSync(zip, '');
      await harness({ record: h.record });
      expect(existsSync(zip), 'the zip made anew, after the next start').toBe(false);
    } finally {
      release();
    }
  });

  it('leaves Links stopped, saying nothing was kept, when links close mid-save: a new look is taken', async () => {
    const { h, release } = await markWaits();
    h.service.close();
    release();
    await until(() => h.service.view().phase !== 'importing').catch(() => undefined);
    expect(h.service.view()).toMatchObject({
      phase: 'stopped',
      message: 'Stopped. Nothing was kept.',
      waitingFor: null,
      progress: null,
      retryable: false,
    });
    expect(h.service.look('dropbox', FILE_LINK).ok, 'a new look').toBe(true);
    await until(() => h.service.view().phase === 'looked').catch(() => undefined);
    expect(h.service.view().phase).toBe('looked');
  });

  it('saves a later download as before once links were closed (the access stop keeps Drashti running)', async () => {
    const h = await harness();
    h.service.close();
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    expect(h.service.download().ok).toBe(true);
    await until(() => h.service.view().phase === 'done' || h.service.view().phase === 'failed').catch(
      () => undefined,
    );
    expect(h.service.view().phase).toBe('done');
    expect(files(h.folder)).toEqual(['Placeholder clip.mp4']);
    expect(h.imported).toEqual([[join(h.folder, 'Placeholder clip.mp4')]]);
  });
});

describe('links closed while the download process works (closeview)', () => {
  /** The phases that keep a download showing as going on, and refuse a new link. */
  const going = ['waiting', 'downloading', 'unpacking', 'converting', 'importing'];
  /** What Stop leaves while the download process works. */
  const stopped = {
    phase: 'stopped',
    waitingFor: null,
    progress: null,
    message: 'Stopped. Nothing was kept.',
    retryable: false,
  };

  /** A link Links downloads by itself, its download process answering only when the test says. */
  async function downloading(link: string, look: FromWorker) {
    const { workers, spawn } = controlledWorkers();
    const h = await harness({ spawn });
    expect(h.service.start(link, false, false).ok).toBe(true);
    workers[0]?.send(look);
    await until(() => workers[1]?.messages.some((message) => message.type === 'download') === true);
    const job = workers[1]?.messages.find((message) => message.type === 'download');
    if (!job) throw new Error('The automatic download did not start');
    return { h, workers, job };
  }

  it('does not leave Links downloading once links close mid-download: a new link is taken', async () => {
    const { h } = await downloading(FILE_LINK, {
      type: 'looked',
      name: 'Placeholder clip.mp4',
      size: VIDEO.length,
      zip: false,
    });
    expect(h.service.view().phase, 'before the close').toBe('downloading');
    h.service.close();
    expect(going, 'the phase after the close').not.toContain(h.service.view().phase);
    expect(h.service.view(), 'as a stop leaves it').toMatchObject(stopped);
    expect(h.service.look('dropbox', FILE_LINK).ok, 'a new look').toBe(true);
  });

  it('does not leave Links waiting for the stream once links close: a new link is taken', async () => {
    const { h } = await downloading(FILE_LINK, {
      type: 'looked',
      name: 'Placeholder clip.mp4',
      size: VIDEO.length,
      zip: false,
    });
    h.air.on = true;
    await until(() => h.service.view().phase === 'waiting').catch(() => undefined);
    expect(h.service.view().phase, 'before the close').toBe('waiting');
    h.service.close();
    expect(going, 'the phase after the close').not.toContain(h.service.view().phase);
    expect(h.service.view(), 'as a stop leaves it').toMatchObject(stopped);
    expect(h.service.look('dropbox', FILE_LINK).ok, 'a new look').toBe(true);
  });

  it('does not leave Links unpacking a folder once links close mid-unpack: a new link is taken', async () => {
    const { h, workers, job } = await downloading(FOLDER_LINK, {
      type: 'looked',
      name: 'Placeholder folder',
      size: ZIP.length,
      zip: true,
    });
    writeFileSync(job.part, ZIP);
    workers[1]?.send({ type: 'downloaded', name: 'Placeholder folder.zip', bytes: ZIP.length, zip: true });
    await until(() => workers[1]?.messages.some((message) => message.type === 'unpack') === true);
    expect(h.service.view().phase, 'before the close').toBe('unpacking');
    h.service.close();
    expect(going, 'the phase after the close').not.toContain(h.service.view().phase);
    expect(h.service.view(), 'as a stop leaves it').toMatchObject(stopped);
    expect(h.service.look('dropbox', FOLDER_LINK).ok, 'a new look').toBe(true);
  });

  it('leaves Links as Stop would once links close mid-look: idle, and a new look is taken', async () => {
    const { workers, spawn } = controlledWorkers();
    const h = await harness({ spawn });
    expect(h.service.look('dropbox', FILE_LINK).ok).toBe(true);
    expect(workers).toHaveLength(1);
    expect(h.service.view().phase, 'before the close').toBe('looking');
    h.service.close();
    expect(h.service.view()).toMatchObject({ phase: 'idle', waitingFor: null, message: null });
    expect(h.service.look('dropbox', FILE_LINK).ok, 'a new look').toBe(true);
  });

  it('leaves a pasted link stopped, as Stop would, once links close mid-look: a new link is taken', async () => {
    const { workers, spawn } = controlledWorkers();
    const h = await harness({ spawn });
    h.air.on = true;
    expect(h.service.start(FILE_LINK, false, false).ok).toBe(true);
    expect(workers).toHaveLength(1);
    expect(h.service.view().phase, 'before the close').toBe('looking');
    expect(h.service.view().waitingFor, 'the wait for the stream, before the close').not.toBeNull();
    h.service.close();
    expect(h.service.view()).toMatchObject({ phase: 'stopped', waitingFor: null, message: null });
    expect(h.service.start(FILE_LINK, false, false).ok, 'a new link').toBe(true);
  });

  it('leaves a save already under way to end by itself: it shows as going on until then', async () => {
    let release = (): void => undefined;
    const marked: string[] = [];
    const h = await harness({
      markFromInternet: (file) => {
        marked.push(file);
        return new Promise((resolve) => {
          release = () => resolve(true);
        });
      },
    });
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => marked.length === 1 || h.service.view().phase === 'done').catch(() => undefined);
    expect(marked, 'the .part is marked').toHaveLength(1);
    try {
      h.service.close();
      expect(h.service.view().phase, 'the save, after the close').toBe('importing');
      expect(h.service.look('dropbox', FILE_LINK).ok, 'a new look while the save ends').toBe(false);
    } finally {
      release();
    }
    await until(() => h.service.view().phase !== 'importing').catch(() => undefined);
    expect(h.service.view()).toMatchObject(stopped);
  });

  it('sends nothing of a folder’s zip to a new look once links close while the zip is marked', async () => {
    const { workers, spawn } = controlledWorkers();
    let release = (): void => undefined;
    const marked: string[] = [];
    const h = await harness({
      spawn,
      markFromInternet: (file) => {
        marked.push(file);
        return new Promise((resolve) => {
          release = () => resolve(true);
        });
      },
    });
    /** Whether the record of part-files names `path`. */
    const listed = (path: string): boolean => {
      try {
        return (JSON.parse(readFileSync(h.record, 'utf8')) as unknown[]).includes(path);
      } catch {
        return false;
      }
    };
    expect(h.service.start(FOLDER_LINK, false, false).ok).toBe(true);
    workers[0]?.send({ type: 'looked', name: 'Placeholder folder', size: ZIP.length, zip: true });
    await until(() => workers[1]?.messages.some((message) => message.type === 'download') === true);
    const job = workers[1]?.messages.find((message) => message.type === 'download');
    if (!job) throw new Error('The automatic download did not start');
    writeFileSync(job.part, ZIP);
    workers[1]?.send({ type: 'downloaded', name: 'Placeholder folder.zip', bytes: ZIP.length, zip: true });
    await until(() => marked.length === 1);
    h.service.close();
    expect(h.service.look('dropbox', FILE_LINK).ok, 'a new look').toBe(true);
    expect(workers, 'the new look’s download process').toHaveLength(3);
    release();
    const unpacked = () => workers[2]?.messages.some((message) => message.type === 'unpack') === true;
    await until(() => unpacked() || !listed(job.part)).catch(() => undefined);
    expect(unpacked(), 'the closed download’s zip, sent to the new look’s process').toBe(false);
    expect(listed(job.part), 'the zip in the record once its mark has settled').toBe(false);
    expect(h.service.view().phase, 'the new look').toBe('looking');
  });
});

describe('links closed while a downloaded video is made smaller (closeconvert)', () => {
  /** What the close leaves: stopped, with no words and nothing listed as not taken (lead 17:33, Q2 a). */
  const closed = { phase: 'stopped', message: null, waitingFor: null, progress: null, notTaken: [] };

  /** A fitVideo that makes its copy, or says it was stopped, only when the test says. */
  function heldFit() {
    const held = { finish: (): void => undefined, stop: (): void => undefined };
    const fitVideo: LinkServiceDeps['fitVideo'] = (_path, outDir) =>
      new Promise((resolve) => {
        held.finish = () => {
          const copy = join(outDir, 'Placeholder 1080p.mp4');
          mkdirSync(outDir, { recursive: true });
          writeFileSync(copy, 'placeholder 1080p copy');
          resolve({ ok: true, copy });
        };
        held.stop = () => resolve({ ok: false, message: 'Stopped: Drashti is quitting.' });
      });
    return { held, fitVideo };
  }

  /** The work folder the smaller copies are made in, as left after the close. */
  const workLeft = (h: Harness): string[] => {
    const work = join(h.folder, '..', 'Link downloads');
    return existsSync(work) ? files(work) : [];
  };
  it('imports nothing once links close while a downloaded video is made smaller', async () => {
    let finish = (): void => undefined;
    const h = await harness({
      fitVideo: (_path, outDir) =>
        new Promise((resolve) => {
          finish = () => {
            const copy = join(outDir, 'Placeholder 1080p.mp4');
            mkdirSync(outDir, { recursive: true });
            writeFileSync(copy, 'placeholder 1080p copy');
            resolve({ ok: true, copy });
          };
        }),
    });
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'converting').catch(() => undefined);
    expect(h.service.view().phase, 'before the close').toBe('converting');
    h.service.close();
    finish();
    await until(() => !['converting', 'importing'].includes(h.service.view().phase)).catch(() => undefined);
    expect(h.imported, 'what was imported after the close').toEqual([]);
    expect(h.service.view(), 'as the close leaves it').toMatchObject(closed);
    expect(files(h.folder), 'the download, kept where it was saved').toEqual(['Placeholder clip.mp4']);
    expect(workLeft(h), 'the smaller copy').toEqual([]);
  });

  it('imports nothing of a folder once links close while one of its videos is made smaller', async () => {
    const { held, fitVideo } = heldFit();
    const h = await harness({ fitVideo });
    h.service.look('dropbox', FOLDER_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'converting').catch(() => undefined);
    expect(h.service.view().phase, 'before the close').toBe('converting');
    h.service.close();
    held.finish();
    await until(() => !['converting', 'importing'].includes(h.service.view().phase)).catch(() => undefined);
    expect(h.imported, 'what was imported after the close').toEqual([]);
    expect(h.service.view(), 'as the close leaves it').toMatchObject(closed);
    expect(files(h.folder), 'the folder, kept where it was saved').toContain(
      'Placeholder folder/Videos/Placeholder 1080p.mp4',
    );
    expect(workLeft(h), 'the smaller copy').toEqual([]);
  });

  it('lists nothing as not taken when the close also stops the video being made smaller', async () => {
    const { held, fitVideo } = heldFit();
    const h = await harness({ fitVideo });
    h.service.look('dropbox', FILE_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'converting').catch(() => undefined);
    expect(h.service.view().phase, 'before the close').toBe('converting');
    h.service.close();
    held.stop();
    await until(() => !['converting', 'importing'].includes(h.service.view().phase)).catch(() => undefined);
    expect(h.imported, 'what was imported after the close').toEqual([]);
    expect(h.service.view(), 'as the close leaves it').toMatchObject(closed);
    expect(files(h.folder), 'the download, kept where it was saved').toEqual(['Placeholder clip.mp4']);
  });

  it('leaves a folder’s PDFs and pictures nothing to add once links close while its video is made smaller (NIT-1)', async () => {
    folderZip = makeDropboxLikeZip([
      { path: 'Opening.mp4', data: VIDEO },
      { path: 'Week 1/Handout.pdf', data: 'placeholder pdf' },
    ]);
    const { held, fitVideo } = heldFit();
    const h = await harness({ fitVideo });
    h.service.look('dropbox', FOLDER_LINK);
    await until(() => h.service.view().phase === 'looked');
    h.service.download();
    await until(() => h.service.view().phase === 'converting').catch(() => undefined);
    expect(h.service.view(), 'before the close').toMatchObject({
      phase: 'converting',
      waiting: ['Week 1/Handout.pdf'],
    });
    h.service.close();
    held.finish();
    await until(() => !['converting', 'importing'].includes(h.service.view().phase)).catch(() => undefined);
    // As every other reset leaves Links: nothing waiting, nothing added, no save of record (lead 18:1x).
    expect(h.service.view(), 'as the close leaves it').toMatchObject({
      ...closed,
      waiting: [],
      waitingAdded: null,
      saved: null,
    });
    expect((await h.service.addWaiting()).ok, 'adding the waiting ones after the close').toBe(false);
    expect(h.imported, 'what was imported after the close').toEqual([]);
  });
});
