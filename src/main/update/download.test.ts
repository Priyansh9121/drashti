import { createHash } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  constants,
  createWriteStream,
  existsSync,
  fstatSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import type * as NodeFs from 'node:fs';
import { rm } from 'node:fs/promises';
import type * as NodeFsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { RateGate } from '../app/rate-gate';
import { downloadFile, type DownloadOptions } from './download';

/*
 * An update's answer not read to its end is let go of, once, whatever stops the download (alpha.27 dlleak;
 * n4's stream sweep, LEAK #4). Otherwise its connection stays open, paused, until the server gives up on it.
 * Each answer here is made by the test, its body never ended (the server holds the rest), and counts how
 * often it is let go of.
 */

// The file a download writes, seen by the test (a disk that fails part way), removals (a link put back at a name the
// moment it is removed), and the .part's open, its check and its close (how it is opened; a check that fails);
// otherwise as they are.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof NodeFs>();
  return {
    ...fs,
    createWriteStream: vi.fn(fs.createWriteStream),
    rmSync: vi.fn(fs.rmSync),
    openSync: vi.fn(fs.openSync),
    fstatSync: vi.fn(fs.fstatSync),
    closeSync: vi.fn(fs.closeSync),
  };
});

const body = Buffer.alloc(10_000, 8);
const sha = (b: Buffer) => createHash('sha512').update(b).digest('base64');

/** An answer with these parts and more to come, and how many times its body was let go of. */
function answer(status: number, parts: Buffer[]) {
  const seen = { letGo: 0 };
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(new Uint8Array(part));
    },
    cancel() {
      seen.letGo++;
    },
  });
  return { response: new Response(stream, { status }), seen };
}

function options(response: Response, over: Partial<DownloadOptions> = {}): DownloadOptions {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-dl-'));
  return {
    url: 'http://127.0.0.1:9/files/placeholder.zip',
    dest: join(dir, 'placeholder.zip'),
    size: body.length,
    sha512: sha(body),
    fetch: () => Promise.resolve(response),
    rate: new RateGate(100 * 1024 * 1024),
    gate: () => Promise.resolve(),
    cancelled: () => false,
    progress: () => undefined,
    ...over,
  };
}

/*
 * A disk that fails while the server's next part is awaited (robust27 R27-2): the download stops at once, with the
 * disk's words, and lets the answer go, rather than waiting for a part a stalled server never sends (the fetch's
 * own 10 s limit ends when the answer's headers come). Its letting go is never waited for, and a refusal of it is
 * never left uncaught. Each row's first part is taken at once (below the stream's mark, so no wait for room), and
 * its write fails only once the next read waits. What happened is read before the server is let end its answer, so
 * a download still waiting fails by what it shows, not by a time limit; the part's removal is the test's (no disk).
 */
vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof NodeFsPromises>();
  return { ...fs, rm: vi.fn(fs.rm) };
});

describe('a disk that fails while the server’s next part is awaited (robust27 R27-2)', () => {
  it.each([
    ['lets go at once', () => undefined],
    ['never says it has let go', () => new Promise<void>(() => undefined)],
    ['refuses to let go', () => Promise.reject(new Error('placeholder words: the server would not let go'))],
  ])('stops at once with the disk’s words and lets the answer go (the server %s)', async (_how, letGo) => {
    let server!: ReadableStreamDefaultController<Uint8Array>;
    let letGoes = 0;
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          server = controller;
          controller.enqueue(new Uint8Array(body.subarray(0, 1000)));
        },
        cancel() {
          letGoes++;
          return letGo();
        },
      }),
    );
    let fail!: (error: Error) => void;
    const disk = new Writable({
      highWaterMark: 64 * 1024,
      write(_chunk, _encoding, done) {
        fail = done;
      },
    });
    vi.mocked(createWriteStream).mockReturnValueOnce(disk as unknown as ReturnType<typeof createWriteStream>);
    vi.mocked(rm).mockClear().mockResolvedValueOnce(undefined);
    const uncaught: unknown[] = [];
    const hear = (reason: unknown) => {
      uncaught.push(reason);
    };
    process.on('unhandledRejection', hear);
    try {
      const o = options(response);
      let outcome = 'downloading';
      const settled = downloadFile(o).then(
        () => {
          outcome = 'arrived';
        },
        (error: unknown) => {
          outcome = String((error as { code?: unknown }).code);
        },
      );
      const turn = () => new Promise<void>((resolve) => setImmediate(resolve));
      await turn();
      // The first part is written; the next read waits for the server.
      expect(fail).toBeTypeOf('function');
      fail(Object.assign(new Error('placeholder words: the disk said no'), { code: 'ENOSPC' }));
      await turn();
      await turn();
      const before = {
        outcome,
        letGoes,
        partRemoved: vi.mocked(rm).mock.calls.some(([path]) => path === `${o.dest}.part`),
        uncaught: uncaught.length,
      };
      // The server's end, so a download still waiting (as before robust27 R27-2) settles too.
      if (letGoes === 0) server.close();
      await settled;
      expect(before).toEqual({ outcome: 'disk', letGoes: 1, partRemoved: true, uncaught: 0 });
    } finally {
      process.off('unhandledRejection', hear);
    }
  });
});

describe('an update’s answer not read to its end (alpha.27 dlleak; stream sweep LEAK #4)', () => {
  it('is let go of when the server refused (its status), before any of it is read', async () => {
    const { response, seen } = answer(503, [body.subarray(0, 100)]);
    await expect(downloadFile(options(response))).rejects.toMatchObject({ code: 'http' });
    expect(seen.letGo).toBe(1);
  });

  it('is let go of when it is bigger than its release says, part way', async () => {
    const { response, seen } = answer(200, [body.subarray(0, 6000), body.subarray(0, 6000)]);
    const o = options(response);
    await expect(downloadFile(o)).rejects.toMatchObject({ code: 'size' });
    expect(seen.letGo).toBe(1);
    // What was written stays, to carry on from (as before).
    expect(existsSync(`${o.dest}.part`)).toBe(true);
  });

  it('is let go of once when the download is stopped part way', async () => {
    const { response, seen } = answer(200, [body.subarray(0, 1000), body.subarray(1000, 2000)]);
    // Asked before the answer (not yet), then after its first part (stopped).
    let asked = 0;
    const o = options(response, { cancelled: () => ++asked > 1 });
    await expect(downloadFile(o)).rejects.toMatchObject({ code: 'cancelled' });
    expect(seen.letGo).toBe(1);
  });

  it('is let go of once when the disk fails under it', async () => {
    const { response, seen } = answer(200, [body.subarray(0, 1000), body.subarray(1000, 2000)]);
    const disk = new Writable({
      highWaterMark: 1,
      write(_chunk, _encoding, done) {
        setImmediate(() => {
          done(Object.assign(new Error('placeholder words: the disk said no'), { code: 'ENOSPC' }));
        });
      },
    });
    vi.mocked(createWriteStream).mockReturnValueOnce(disk as unknown as ReturnType<typeof createWriteStream>);
    const o = options(response);
    await expect(downloadFile(o)).rejects.toMatchObject({ code: 'disk' });
    expect(seen.letGo).toBe(1);
    expect(existsSync(`${o.dest}.part`)).toBe(false);
  });
});

/*
 * The ".part" a download carries on from is only ever a plain file of its own (sec27c SHOULD-4). Whoever can put
 * something at its name (a link to another file, a second name of another file, a link to a file not there yet) must
 * not have the download cut short, append to or make the file it leads to: the checksum throws bad bytes away, but it
 * cannot undo a write made elsewhere. Each row's server has the whole update and answers a range as asked.
 */
describe('a download’s .part, never written through a link (sec27c SHOULD-4)', () => {
  /** What the server was asked for (a range, or all of it), and its answers: 206 for a range, else 200. */
  function server(asked: (string | undefined)[], before?: () => void): DownloadOptions['fetch'] {
    return (_url, init) => {
      before?.();
      const range = init.headers['Range'];
      asked.push(range);
      const from = range === undefined ? 0 : Number(/^bytes=(\d+)-$/u.exec(range)?.[1]);
      return Promise.resolve(
        new Response(new Uint8Array(body.subarray(from)), { status: range ? 206 : 200 }),
      );
    };
  }
  /** A file elsewhere, with bytes of its own, that the download must leave as it is. */
  function elsewhere(bytes: number): { file: string; was: Buffer } {
    const file = join(mkdtempSync(join(tmpdir(), 'drashti-dl-elsewhere-')), 'kept.bin');
    const was = Buffer.alloc(bytes, 7);
    writeFileSync(file, was);
    return { file, was };
  }
  /** How a download ended: "arrived", or its DownloadStopped code (so a row says first what happened elsewhere). */
  const ended = (download: Promise<void>): Promise<string> =>
    download.then(
      () => 'arrived',
      (error: unknown) => String((error as { code?: unknown }).code),
    );
  /** The file elsewhere still holds its own bytes. */
  function untouched(kept: { file: string; was: Buffer }): void {
    expect(readFileSync(kept.file).equals(kept.was), 'the file elsewhere is as it was').toBe(true);
  }
  /** The update arrived whole, as a plain file of its own. */
  function arrived(dest: string): void {
    expect(readFileSync(dest).equals(body)).toBe(true);
    expect(lstatSync(dest).isFile()).toBe(true);
    expect(lstatSync(dest).nlink).toBe(1);
  }

  it('carries on from a plain .part, as before (a control)', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    writeFileSync(`${o.dest}.part`, body.subarray(0, 4000));
    await downloadFile(o);
    expect(asked).toEqual(['bytes=4000-']);
    arrived(o.dest);
  });

  it('starts afresh over a .part bigger than the update, as before (a control)', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    writeFileSync(`${o.dest}.part`, Buffer.alloc(body.length + 500, 3));
    await downloadFile(o);
    expect(asked).toEqual([undefined]);
    arrived(o.dest);
  });

  it('never appends to the file a link at the .part leads to: the link goes, the download starts afresh', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    const kept = elsewhere(3000);
    symlinkSync(kept.file, `${o.dest}.part`, 'file');
    const outcome = await ended(downloadFile(o));
    untouched(kept);
    expect(outcome).toBe('arrived');
    expect(asked).toEqual([undefined]);
    arrived(o.dest);
  });

  it('never cuts short the file a link at the .part leads to (bigger than the update)', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    const kept = elsewhere(body.length + 500);
    symlinkSync(kept.file, `${o.dest}.part`, 'file');
    const outcome = await ended(downloadFile(o));
    untouched(kept);
    expect(outcome).toBe('arrived');
    arrived(o.dest);
  });

  it('never makes the file a link at the .part names, when it is not there yet', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    const nowhere = join(mkdtempSync(join(tmpdir(), 'drashti-dl-elsewhere-')), 'made.bin');
    symlinkSync(nowhere, `${o.dest}.part`, 'file');
    const outcome = await ended(downloadFile(o));
    expect(existsSync(nowhere), 'no file was made elsewhere').toBe(false);
    expect(outcome).toBe('arrived');
    arrived(o.dest);
  });

  it('never appends to another file through a second name of it (a hard link) at the .part', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    const kept = elsewhere(3000);
    linkSync(kept.file, `${o.dest}.part`);
    const outcome = await ended(downloadFile(o));
    untouched(kept);
    expect(outcome).toBe('arrived');
    expect(asked).toEqual([undefined]);
    arrived(o.dest);
  });

  it('never writes through a link put in the .part’s place while the answer comes: the disk fails it', async () => {
    const asked: (string | undefined)[] = [];
    const kept = elsewhere(3000);
    let part = '';
    const o = options(new Response(null), {
      fetch: server(asked, () => {
        rmSync(part);
        symlinkSync(kept.file, part, 'file');
      }),
    });
    part = `${o.dest}.part`;
    writeFileSync(part, body.subarray(0, 4000));
    const outcome = await ended(downloadFile(o));
    untouched(kept);
    expect(outcome).toBe('disk');
    expect(asked).toEqual(['bytes=4000-']);
    // Lead review SHOULD-A1: the name goes (never what it leads to), so the next download starts afresh.
    expect(lstatSync(part, { throwIfNoEntry: false }), 'what was put at the .part went').toBeUndefined();
  });

  it('never appends through a second name of another file put in the .part’s place while the answer comes', async () => {
    const asked: (string | undefined)[] = [];
    const kept = elsewhere(3000);
    let part = '';
    const o = options(new Response(null), {
      fetch: server(asked, () => {
        rmSync(part);
        linkSync(kept.file, part);
      }),
    });
    part = `${o.dest}.part`;
    writeFileSync(part, body.subarray(0, 4000));
    const outcome = await ended(downloadFile(o));
    untouched(kept);
    expect(outcome).toBe('disk');
    expect(asked).toEqual(['bytes=4000-']);
    // Lead review SHOULD-A1: the name goes (never what it leads to), so the next download starts afresh.
    expect(lstatSync(part, { throwIfNoEntry: false }), 'what was put at the .part went').toBeUndefined();
  });

  it('never writes through a link put at the .part’s name again as soon as it goes: the disk fails it', async () => {
    const asked: (string | undefined)[] = [];
    const kept = elsewhere(3000);
    let part = '';
    const linkAgain = () => {
      symlinkSync(kept.file, part, 'file');
    };
    // Whoever put it there puts it back at once: when the answer comes, and after the .part is removed.
    const fs = await vi.importActual<typeof NodeFs>('node:fs');
    vi.mocked(rmSync).mockImplementation((path, options) => {
      fs.rmSync(path, options);
      if (path === part) linkAgain();
    });
    try {
      const o = options(new Response(null), { fetch: server(asked, linkAgain) });
      part = `${o.dest}.part`;
      const outcome = await ended(downloadFile(o));
      untouched(kept);
      expect(outcome).toBe('disk');
    } finally {
      vi.mocked(rmSync).mockReset();
    }
  });

  // Lead review of SHOULD-4 (SHOULD-A1): a .part that cannot be opened for writing (read-only, another user's) went
  // as before, after a disk failure, so the next download started afresh; refused before its stream, it stayed and
  // every download failed the same way, until someone removed it by hand.
  it('lets go of a .part it cannot write to, so the next download starts afresh', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    const part = `${o.dest}.part`;
    writeFileSync(part, body.subarray(0, 4000));
    chmodSync(part, 0o444);
    expect(await ended(downloadFile(o))).toBe('disk');
    expect(existsSync(part), 'the .part went').toBe(false);
    expect(await ended(downloadFile(o)), 'the next download').toBe('arrived');
    expect(asked).toEqual(['bytes=4000-', undefined]);
    arrived(o.dest);
  });

  // reviewer27 NIT-2: the fresh start removes a .part bigger than the update before it makes a new one. POSIX
  // removes a read-only file's name whatever its mode, so only windows-latest gives the system's own answer here:
  // the update arrives, or that download ends 'disk' and the next one arrives.
  it('starts afresh over a read-only .part bigger than the update: it arrives, or the next download does', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    const part = `${o.dest}.part`;
    writeFileSync(part, Buffer.alloc(body.length + 500, 3));
    chmodSync(part, 0o444);
    const first = await ended(downloadFile(o));
    if (first !== 'arrived') {
      expect(first).toBe('disk');
      expect(await ended(downloadFile(o)), 'the next download').toBe('arrived');
    }
    expect(asked[0]).toBeUndefined();
    arrived(o.dest);
  });

  // reviewer27 NIT-2, on every system: the fresh start's removal refused (as Windows may refuse it for a read-only
  // file) is not left to fail every download the same way: the name goes as after any disk failure.
  it('lets go of a .part the fresh start could not remove, so the next download starts afresh', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    const part = `${o.dest}.part`;
    writeFileSync(part, Buffer.alloc(body.length + 500, 3));
    const fs = await vi.importActual<typeof NodeFs>('node:fs');
    vi.mocked(rmSync).mockImplementation((path, options) => {
      if (path === part && fs.existsSync(part))
        throw Object.assign(new Error('placeholder: not removed'), { code: 'EPERM' });
      fs.rmSync(path, options);
    });
    try {
      expect(await ended(downloadFile(o))).toBe('disk');
      expect(existsSync(part), 'the .part went').toBe(false);
      expect(await ended(downloadFile(o)), 'the next download').toBe('arrived');
      expect(asked).toEqual([undefined, undefined]);
      arrived(o.dest);
    } finally {
      vi.mocked(rmSync).mockReset();
    }
  });

  // Lead review NIT-A2: a pipe put in the .part's place would hold Main until something read it, the open being
  // synchronous. A real pipe would hold the test the same way, so the row asks how the .part is opened.
  it('opens the .part carried on from without following a link or waiting on a pipe', async () => {
    const o = options(new Response(null), { fetch: server([]) });
    writeFileSync(`${o.dest}.part`, body.subarray(0, 4000));
    vi.mocked(openSync).mockClear();
    await downloadFile(o);
    const how = vi.mocked(openSync).mock.calls.map(([, flags]) => Number(flags));
    expect(how).toHaveLength(1);
    const posix = process.platform !== 'win32';
    expect((how[0] ?? 0) & constants.O_APPEND).toBe(constants.O_APPEND);
    expect((how[0] ?? 0) & (posix ? constants.O_NOFOLLOW : 0), 'no link followed').toBe(
      posix ? constants.O_NOFOLLOW : 0,
    );
    expect((how[0] ?? 0) & (posix ? constants.O_NONBLOCK : 0), 'no wait on a pipe').toBe(
      posix ? constants.O_NONBLOCK : 0,
    );
  });

  // Lead review SHOULD-A1, while there: the .part opened is closed when its check cannot be made at all.
  it('closes the .part it opened when it cannot be checked', async () => {
    const o = options(new Response(null), { fetch: server([]) });
    writeFileSync(`${o.dest}.part`, body.subarray(0, 4000));
    vi.mocked(openSync).mockClear();
    vi.mocked(closeSync).mockClear();
    vi.mocked(fstatSync).mockImplementationOnce(() => {
      throw Object.assign(new Error('placeholder: the check could not be made'), { code: 'EIO' });
    });
    expect(await ended(downloadFile(o))).toBe('disk');
    const opened = vi.mocked(openSync).mock.results.map((r) => r.value as number);
    expect(opened).toHaveLength(1);
    expect(
      vi.mocked(closeSync).mock.calls.map(([fd]) => fd),
      'the .part opened was closed',
    ).toEqual(opened);
  });
});

/*
 * The Updates folder a download writes in is the folder it was, and never a link to another (D3; lead review NIT-A1).
 * Whoever can put a link (on Windows a junction, which needs no rights) at the Updates folder, or at a folder above it
 * while the stream holds the download or the answer comes, must not have the update written, carried on from or
 * removed in the folder it leads to. The download stops as after any disk failure.
 */
describe('the Updates folder a download writes in, never a link (D3; lead review NIT-A1)', () => {
  /** What the server was asked for (a range, or all of it), and its answers: 206 for a range, else 200. */
  function server(asked: (string | undefined)[]): DownloadOptions['fetch'] {
    return (_url, init) => {
      const range = init.headers['Range'];
      asked.push(range);
      const from = range === undefined ? 0 : Number(/^bytes=(\d+)-$/u.exec(range)?.[1]);
      return Promise.resolve(
        new Response(new Uint8Array(body.subarray(from)), { status: range ? 206 : 200 }),
      );
    };
  }
  /** How a download ended: "arrived", or its DownloadStopped code. */
  const ended = (download: Promise<void>): Promise<string> =>
    download.then(
      () => 'arrived',
      (error: unknown) => String((error as { code?: unknown }).code),
    );
  /** What a folder holds: each name with its size. */
  const holds = (folder: string): string[] =>
    readdirSync(folder)
      .map((name) => `${name} ${String(lstatSync(join(folder, name)).size)}`)
      .sort();
  /** A folder of its own for a row, holding `a/updates` and `b/updates`. */
  function folders(): { root: string; a: string; b: string } {
    const root = mkdtempSync(join(tmpdir(), 'drashti-dl-folder-'));
    const a = join(root, 'a');
    const b = join(root, 'b');
    mkdirSync(join(a, 'updates'), { recursive: true });
    mkdirSync(join(b, 'updates'), { recursive: true });
    return { root, a, b };
  }
  /** While the stream holds the download (once): folder a moved away and a link to folder b put at its name. */
  function swapOnce(f: { root: string; a: string; b: string }): () => Promise<void> {
    let swapped = false;
    return () => {
      if (!swapped) {
        swapped = true;
        renameSync(f.a, join(f.root, 'a-moved'));
        symlinkSync(f.b, f.a, 'junction');
      }
      return Promise.resolve();
    };
  }
  /** The same swap at the gate's second call: the answer has come and the .part is open (lead 15:02, dl NIT-1). */
  function swapAtSecond(f: { root: string; a: string; b: string }): () => Promise<void> {
    const swap = swapOnce(f);
    let calls = 0;
    return () => (++calls === 2 ? swap() : Promise.resolve());
  }

  it('is refused when the Updates folder is a link to another folder: nothing asked for, nothing written there', async () => {
    const asked: (string | undefined)[] = [];
    const f = folders();
    const updates = join(f.root, 'updates');
    symlinkSync(join(f.b, 'updates'), updates, 'junction');
    const o = options(new Response(null), { fetch: server(asked), dest: join(updates, 'placeholder.zip') });
    expect(await ended(downloadFile(o))).toBe('disk');
    expect(holds(join(f.b, 'updates')), 'nothing written in the folder the link leads to').toEqual([]);
    expect(asked, 'nothing asked for').toEqual([]);
  });

  it('never carries on from a .part in the folder a link at the Updates folder leads to', async () => {
    const asked: (string | undefined)[] = [];
    const f = folders();
    const updates = join(f.root, 'updates');
    writeFileSync(join(f.b, 'updates', 'placeholder.zip.part'), body.subarray(0, 4000));
    symlinkSync(join(f.b, 'updates'), updates, 'junction');
    const o = options(new Response(null), { fetch: server(asked), dest: join(updates, 'placeholder.zip') });
    expect(await ended(downloadFile(o))).toBe('disk');
    expect(holds(join(f.b, 'updates')), 'the .part there is as it was').toEqual([
      'placeholder.zip.part 4000',
    ]);
    expect(asked, 'nothing asked for').toEqual([]);
  });

  it('is refused when a folder above it becomes a link while the download waits: nothing written there', async () => {
    const asked: (string | undefined)[] = [];
    const f = folders();
    const o = options(new Response(null), {
      fetch: server(asked),
      dest: join(f.a, 'updates', 'placeholder.zip'),
      gate: swapOnce(f),
    });
    expect(await ended(downloadFile(o))).toBe('disk');
    expect(holds(join(f.b, 'updates')), 'nothing written in the folder the link leads to').toEqual([]);
  });

  it('never removes or writes the .part in the folder a link above it leads to, when carrying on', async () => {
    const asked: (string | undefined)[] = [];
    const f = folders();
    writeFileSync(join(f.a, 'updates', 'placeholder.zip.part'), body.subarray(0, 4000));
    const theirs = Buffer.alloc(4000, 7);
    writeFileSync(join(f.b, 'updates', 'placeholder.zip.part'), theirs);
    const o = options(new Response(null), {
      fetch: server(asked),
      dest: join(f.a, 'updates', 'placeholder.zip'),
      gate: swapOnce(f),
    });
    expect(await ended(downloadFile(o))).toBe('disk');
    expect(holds(join(f.b, 'updates')), 'the .part there is as it was').toEqual([
      'placeholder.zip.part 4000',
    ]);
    expect(readFileSync(join(f.b, 'updates', 'placeholder.zip.part')).equals(theirs)).toBe(true);
  });

  // The folder's own real path is what is compared, not the path as written: a link above it that was there from
  // the start (a Mac's /var, a folder moved elsewhere by whoever looks after the computer) is followed as before.
  it('follows a link above the Updates folder that was there from the start, as before (a control)', async () => {
    const asked: (string | undefined)[] = [];
    const f = folders();
    const through = join(f.root, 'through');
    symlinkSync(f.b, through, 'junction');
    const o = options(new Response(null), {
      fetch: server(asked),
      dest: join(through, 'updates', 'placeholder.zip'),
    });
    expect(await ended(downloadFile(o))).toBe('arrived');
    expect(holds(join(f.b, 'updates'))).toEqual([`placeholder.zip ${String(body.length)}`]);
  });

  // Once its .part is open, the download writes through what it opened, but hashes, removes and renames the .part by
  // its path: a folder above it swapped for a link meanwhile must not have that done in the folder it leads to.
  // Not on Windows (lead ruling dlswap-win): there a folder holding an open file cannot be moved (EPERM), so this swap
  // cannot be done once the .part is open; the Windows row below pins that premise.
  const posix = process.platform !== 'win32';
  it.runIf(posix)(
    'never removes the .part in the folder a link above it leads to, once its own is open (lead 15:02, dl NIT-1)',
    async () => {
      const asked: (string | undefined)[] = [];
      const f = folders();
      const theirs = Buffer.alloc(4000, 7);
      writeFileSync(join(f.b, 'updates', 'placeholder.zip.part'), theirs);
      const o = options(new Response(null), {
        fetch: server(asked),
        dest: join(f.a, 'updates', 'placeholder.zip'),
        gate: swapAtSecond(f),
      });
      expect(await ended(downloadFile(o))).toBe('disk');
      expect(holds(join(f.b, 'updates')), 'the .part there is as it was').toEqual([
        'placeholder.zip.part 4000',
      ]);
      expect(readFileSync(join(f.b, 'updates', 'placeholder.zip.part')).equals(theirs)).toBe(true);
    },
  );

  it.runIf(posix)(
    'never takes the .part in the folder a link above it leads to as the update, once its own is open, even with the release’s bytes (lead 15:02, dl NIT-1)',
    async () => {
      const asked: (string | undefined)[] = [];
      const f = folders();
      writeFileSync(join(f.b, 'updates', 'placeholder.zip.part'), body);
      const o = options(new Response(null), {
        fetch: server(asked),
        dest: join(f.a, 'updates', 'placeholder.zip'),
        gate: swapAtSecond(f),
      });
      expect(await ended(downloadFile(o))).toBe('disk');
      expect(holds(join(f.b, 'updates')), 'the .part there is as it was, and no update made of it').toEqual([
        `placeholder.zip.part ${String(body.length)}`,
      ]);
    },
  );

  // The premise the two rows above rest on where they do not run (lead ruling dlswap-win): on Windows, moving the
  // folder above an open .part is refused, so the swap fails and the download goes on in its own folder.
  it.runIf(!posix)(
    'cannot have a folder above it swapped for a link once its .part is open (Windows)',
    async () => {
      const asked: (string | undefined)[] = [];
      const f = folders();
      const swap = swapOnce(f);
      let calls = 0;
      let refused: unknown = null;
      const o = options(new Response(null), {
        fetch: server(asked),
        dest: join(f.a, 'updates', 'placeholder.zip'),
        gate: () => {
          calls += 1;
          if (calls === 2) {
            try {
              void swap();
            } catch (error) {
              refused = error;
            }
          }
          return Promise.resolve();
        },
      });
      expect(await ended(downloadFile(o))).toBe('arrived');
      expect(['EPERM', 'EACCES', 'EBUSY'], 'how moving the folder was refused').toContain(
        (refused as { code?: unknown } | null)?.code,
      );
      expect(holds(join(f.b, 'updates')), 'nothing written in folder b').toEqual([]);
      expect(holds(join(f.a, 'updates'))).toEqual([`placeholder.zip ${String(body.length)}`]);
    },
  );
});
