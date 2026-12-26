import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type * as NodeHttp from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Authenticode, SignatureReader, SquirrelUpdater } from './installer';
import { macInstaller, samePublisher, windowsInstaller, windowsSignatures } from './installer';

// The Mac's feed (below): the file it serves held by the test, and its server closed by it. Both as they are
// otherwise.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof NodeFs>();
  return { ...fs, createReadStream: vi.fn(fs.createReadStream) };
});
vi.mock('node:http', async (original) => {
  const http = await original<typeof NodeHttp>();
  return { ...http, createServer: vi.fn(http.createServer) };
});

/* Windows: a signed Drashti installs only an update signed by the same publisher (made-up names only). */

const PUBLISHER =
  'CN=Placeholder Mandir Software, O=Placeholder Mandir Software, L=Sydney, S=New South Wales, C=AU';
const RENEWED = 'CN=Placeholder Mandir Software, O=Placeholder Mandir Software, C=AU, SERIALNUMBER=123';
const SOMEONE_ELSE = 'CN=Placeholder Other Publisher, O=Placeholder Other Publisher, C=AU';

function reader(files: Record<string, Authenticode>): SignatureReader {
  const of = (file: string) => files[file] ?? { valid: false, subject: null, status: 'NotSigned' };
  return { read: (file) => Promise.resolve(of(file)), readSync: of };
}

function installer(own: Authenticode | null, update: Authenticode) {
  const ran: string[] = [];
  const files: Record<string, Authenticode> = { 'C:\\update.exe': update };
  if (own) files['C:\\Drashti.exe'] = own;
  const i = windowsInstaller({
    self: own ? 'C:\\Drashti.exe' : null,
    signatures: reader(files),
    run: (file) => ran.push(file),
    sha512Of: () => CHECKED,
  });
  return { i, ran };
}

const signed = (subject: string): Authenticode => ({ valid: true, subject, status: 'Valid' });

/** The SHA-512 the update's release names, and the stand-in's answer for its file's bytes (D5). */
const CHECKED = 'placeholder-release-sha512';

describe('the Windows installer and signatures (Session 14)', () => {
  it('a signed Drashti installs an update from the same publisher, a renewed certificate too', async () => {
    for (const subject of [PUBLISHER, RENEWED]) {
      const { i, ran } = installer(signed(PUBLISHER), signed(subject));
      expect(await i.prepare('C:\\update.exe', '1.0.1')).toEqual({ ok: true });
      expect(i.atQuit('C:\\update.exe', CHECKED)).toEqual({ ok: true });
      expect(ran).toEqual(['C:\\update.exe']);
    }
  });

  it('refuses one signed by someone else, saying so, and never runs it', async () => {
    const { i, ran } = installer(signed(PUBLISHER), signed(SOMEONE_ELSE));
    const prepared = await i.prepare('C:\\update.exe', '1.0.1');
    expect(prepared.ok).toBe(false);
    expect(!prepared.ok && prepared.message).toContain(
      'signed by someone else (Placeholder Other Publisher)',
    );
    expect(i.atQuit('C:\\update.exe', CHECKED).ok).toBe(false);
    expect(ran).toEqual([]);
  });

  it('refuses one with no signature, or one Windows does not find valid', async () => {
    for (const update of [
      { valid: false, subject: null, status: 'NotSigned' },
      { valid: false, subject: PUBLISHER, status: 'HashMismatch' },
    ]) {
      const { i, ran } = installer(signed(PUBLISHER), update);
      const prepared = await i.prepare('C:\\update.exe', '1.0.1');
      expect(!prepared.ok && prepared.message).toContain('no valid signature');
      expect(i.atQuit('C:\\update.exe', CHECKED).ok).toBe(false);
      expect(ran).toEqual([]);
    }
  });

  it('checks again just before it runs: a file changed after the say-so is refused', async () => {
    const files: Record<string, Authenticode> = {
      'C:\\Drashti.exe': signed(PUBLISHER),
      'C:\\update.exe': signed(PUBLISHER),
    };
    const ran: string[] = [];
    const i = windowsInstaller({
      self: 'C:\\Drashti.exe',
      signatures: reader(files),
      run: (f) => ran.push(f),
      sha512Of: () => CHECKED,
    });
    expect(await i.prepare('C:\\update.exe', '1.0.1')).toEqual({ ok: true });
    files['C:\\update.exe'] = signed(SOMEONE_ELSE);
    expect(i.atQuit('C:\\update.exe', CHECKED).ok).toBe(false);
    expect(ran).toEqual([]);
  });

  it('an unsigned Drashti (or one not packaged) stays as it was: it installs the checked file', async () => {
    for (const own of [
      null,
      { valid: false, subject: null, status: 'NotSigned' },
      // Answered, but not valid: by the owner's option A (sec27c SHOULD-8), only an unread signature is refused.
      { valid: false, subject: PUBLISHER, status: 'NotTrusted' },
    ]) {
      const { i, ran } = installer(own, { valid: false, subject: null, status: 'NotSigned' });
      expect(await i.prepare('C:\\update.exe', '1.0.1')).toEqual({ ok: true });
      expect(i.atQuit('C:\\update.exe', CHECKED)).toEqual({ ok: true });
      expect(ran).toEqual(['C:\\update.exe']);
    }
  });

  it('installs nothing while its own signature could not be read, says why, and asks again (sec27c SHOULD-8)', async () => {
    // The owner's words (option A, 3 Dec), as they are.
    const unread = {
      ok: false,
      message:
        'Drashti couldn’t check its own signature, so it didn’t install this update. It will try again; if this keeps happening, download the update from the Drashti website.',
    };
    const files: Record<string, Authenticode> = {
      'C:\\Drashti.exe': { valid: false, subject: null, status: 'unreadable' },
      'C:\\update.exe': signed(PUBLISHER),
    };
    const ran: string[] = [];
    const i = windowsInstaller({
      self: 'C:\\Drashti.exe',
      signatures: reader(files),
      run: (f) => ran.push(f),
      sha512Of: () => CHECKED,
    });
    expect(await i.prepare('C:\\update.exe', '1.0.1')).toMatchObject(unread);
    expect(i.atQuit('C:\\update.exe', CHECKED)).toMatchObject(unread);
    expect(ran).toEqual([]);
    // Not kept: once it can be read, the update goes as for any signed Drashti.
    files['C:\\Drashti.exe'] = signed(PUBLISHER);
    expect(await i.prepare('C:\\update.exe', '1.0.1')).toEqual({ ok: true });
    expect(i.atQuit('C:\\update.exe', CHECKED)).toEqual({ ok: true });
    expect(ran).toEqual(['C:\\update.exe']);
  });

  it('compares the name and organisation, quoted or not, never an empty name', () => {
    expect(
      samePublisher(
        'CN="Placeholder, Software", O="Placeholder, Software"',
        'O="Placeholder, Software", CN="Placeholder, Software", C=AU',
      ),
    ).toBe(true);
    expect(samePublisher('CN=Placeholder Software, O=One', 'CN=Placeholder Software, O=Two')).toBe(false);
    expect(samePublisher('CN=Placeholder Software', 'CN=Placeholder Software')).toBe(true);
    expect(samePublisher('O=Placeholder', 'O=Placeholder')).toBe(false);
  });
});

/*
 * What runs is the bytes its release names (D5, sec27c §5). An installer is checked by its path, and Windows may raise
 * it to an admin (UAC): whoever can change the file between the say-so and the run (the signature read at quit takes
 * a while) must not have other bytes started. So its SHA-512 is taken once more, last, just before it runs.
 */
describe('the Windows installer runs only the bytes its release names, hashed last (D5)', () => {
  // The words already said when an admin's say-so finds the file changed (update-service.ts), as they are.
  const FILE_CHANGED = 'The downloaded file has changed since it was checked: download it again.';
  const OTHER_BYTES = 'placeholder-other-bytes';

  /** A Windows installer whose update's SHA-512, read now, is `hashes`' (none: it cannot be read). */
  function hashed(own: Authenticode | null, hashes: Record<string, string>, whileSignatureRead?: () => void) {
    const ran: string[] = [];
    const files: Record<string, Authenticode> = { 'C:\\update.exe': signed(PUBLISHER) };
    if (own) files['C:\\Drashti.exe'] = own;
    const signatures = reader(files);
    const i = windowsInstaller({
      self: own ? 'C:\\Drashti.exe' : null,
      signatures: {
        read: (file) => signatures.read(file),
        readSync: (file) => {
          if (file === 'C:\\update.exe') whileSignatureRead?.();
          return signatures.readSync(file);
        },
      },
      run: (file) => ran.push(file),
      sha512Of: (file) => {
        const hash = hashes[file];
        if (hash === undefined) throw Object.assign(new Error('placeholder: not there'), { code: 'ENOENT' });
        return hash;
      },
    });
    return { i, ran };
  }

  it('runs it when its bytes are still those its release names (a control)', async () => {
    for (const own of [signed(PUBLISHER), null]) {
      const { i, ran } = hashed(own, { 'C:\\update.exe': CHECKED });
      expect(await i.prepare('C:\\update.exe', '1.0.1')).toEqual({ ok: true });
      expect(i.atQuit('C:\\update.exe', CHECKED)).toEqual({ ok: true });
      expect(ran).toEqual(['C:\\update.exe']);
    }
  });

  it('refuses a file whose bytes changed after the say-so, for a signed Drashti or not, and never runs it', async () => {
    for (const own of [signed(PUBLISHER), null]) {
      const hashes = { 'C:\\update.exe': CHECKED };
      const { i, ran } = hashed(own, hashes);
      expect(await i.prepare('C:\\update.exe', '1.0.1')).toEqual({ ok: true });
      hashes['C:\\update.exe'] = OTHER_BYTES;
      expect(i.atQuit('C:\\update.exe', CHECKED)).toEqual({ ok: false, message: FILE_CHANGED });
      expect(ran).toEqual([]);
    }
  });

  it('hashes it last: bytes changed while Windows reads its signature are refused', () => {
    const hashes = { 'C:\\update.exe': CHECKED };
    const { i, ran } = hashed(signed(PUBLISHER), hashes, () => {
      hashes['C:\\update.exe'] = OTHER_BYTES;
    });
    expect(i.atQuit('C:\\update.exe', CHECKED)).toEqual({ ok: false, message: FILE_CHANGED });
    expect(ran).toEqual([]);
  });

  it('refuses a file it cannot read at quit, saying so, and never throws', () => {
    for (const own of [signed(PUBLISHER), null]) {
      const { i, ran } = hashed(own, {});
      let answer: unknown;
      try {
        answer = i.atQuit('C:\\update.exe', CHECKED);
      } catch {
        answer = 'it threw';
      }
      expect(answer).toEqual({ ok: false, message: FILE_CHANGED });
      expect(ran).toEqual([]);
    }
  });

  it('hashes the file itself by default, in pieces, as its release did', () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-installer-'));
    try {
      const file = join(dir, 'placeholder-setup.exe');
      // More than one piece, the last a part one.
      const bytes = Buffer.alloc(3 * 1024 * 1024 + 5, 9);
      bytes[bytes.length - 1] = 1;
      writeFileSync(file, bytes);
      const release = createHash('sha512').update(bytes).digest('base64');
      const ran: string[] = [];
      const i = windowsInstaller({ self: null, signatures: {} as never, run: (f) => ran.push(f) });
      expect(i.atQuit(file, release)).toEqual({ ok: true });
      writeFileSync(file, Buffer.alloc(bytes.length, 9));
      expect(i.atQuit(file, release)).toEqual({ ok: false, message: FILE_CHANGED });
      expect(ran).toEqual([file]);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });
});

/*
 * Room for the update (alpha.31). Windows' installer takes the old Drashti away before it unpacks the new one, so a
 * drive that fills on the way would leave no Drashti: it is asked before the say-so stands.
 */
describe('the Windows installer has room before it may install', () => {
  const MB = 1024 * 1024;
  const dir = mkdtempSync(join(tmpdir(), 'drashti-installer-'));
  const update = join(dir, 'placeholder-setup.exe');
  // Unpacked it is taken as three times its size: 1 MB here, so 3 MB for each whole copy.
  writeFileSync(update, Buffer.alloc(MB));
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  /** Drashti on drive C, the temporary folder on `temp`'s, and what is free by a drive's letter (none: it does not answer). */
  function room(free: Record<string, number>, temp = 'C:', own: Authenticode | null = null) {
    const self = 'C:\\Placeholder\\Drashti\\Drashti.exe';
    const ran: string[] = [];
    const i = windowsInstaller({
      self,
      signatures: reader({ ...(own ? { [self]: own } : {}), [update]: signed(PUBLISHER) }),
      run: (file) => ran.push(file),
      temp: `${temp}\\Placeholder\\Temp`,
      freeBytes: (folder) => {
        const bytes = free[folder.slice(0, 1).toUpperCase()];
        if (bytes === undefined) throw Object.assign(new Error('placeholder: no answer'), { code: 'EIO' });
        return bytes;
      },
    });
    return { prepared: i.prepare(update, '1.0.1'), ran };
  }

  it('one drive for both needs the packed files and two whole copies, for a signed Drashti or not', async () => {
    for (const own of [null, signed(PUBLISHER)]) {
      expect(await room({ C: 7 * MB }, 'C:', own).prepared).toEqual({ ok: true });
      const { prepared, ran } = room({ C: 7 * MB - 1024 * 512 }, 'C:', own);
      expect(await prepared).toEqual({
        ok: false,
        message:
          'Drive C has 6.5 MB free, and this update needs 7.0 MB to install. Free up some space, then choose it again.',
        cause: 'not enough free space: 6.5 MB, 7.0 MB needed',
      });
      expect(ran).toEqual([]);
      // The downloaded file stays, to choose again.
      expect(existsSync(update)).toBe(true);
    }
  });

  it('knows one drive by its letter, written large or small', async () => {
    expect((await room({ C: 6 * MB }, 'c:').prepared).ok).toBe(false);
  });

  it('two drives each need their own part, and the one that is short is named', async () => {
    expect(await room({ C: 3 * MB, D: 4 * MB }, 'D:').prepared).toEqual({ ok: true });
    expect(await room({ C: 90 * MB, D: 3 * MB }, 'D:').prepared).toMatchObject({
      ok: false,
      message: expect.stringContaining('Drive D has 3.0 MB free, and this update needs 4.0 MB') as string,
    });
    expect(await room({ C: 2 * MB, D: 90 * MB }, 'D:').prepared).toMatchObject({
      ok: false,
      message: expect.stringContaining('Drive C has 2.0 MB free, and this update needs 3.0 MB') as string,
    });
  });

  it('a drive that cannot be asked refuses nothing, and the other one still counts', async () => {
    expect(await room({}).prepared).toEqual({ ok: true });
    expect(await room({ C: 3 * MB }, 'D:').prepared).toEqual({ ok: true });
    expect((await room({ C: 2 * MB }, 'D:').prepared).ok).toBe(false);
  });

  it('one signed by someone else is refused for that, whatever is free', async () => {
    const prepared = await room({ C: 0 }, 'C:', signed(SOMEONE_ELSE)).prepared;
    expect(!prepared.ok && prepared.message).toContain('signed by someone else');
  });
});

describe('the Mac installer without a Developer ID (QA24-SIGN-1)', () => {
  it('says what is true of an ad hoc copy and of one signed with Drashti’s own certificate alike', async () => {
    const updater: SquirrelUpdater = {
      setFeedURL: () => undefined,
      checkForUpdates: () => undefined,
      on: () => undefined,
      removeAllListeners: () => undefined,
    };
    const i = macInstaller(() => false, updater);
    expect(i.mode).toBe('by-hand');
    // Own-signed copies are signed, so never "not signed": what both lack is an Apple Developer ID.
    expect(await i.prepare('/placeholder/Drashti-update.zip', '1.0.1')).toEqual({
      ok: false,
      message:
        'This copy of Drashti is not signed with an Apple Developer ID, so a Mac cannot install the update by itself: quit Drashti, open the downloaded file and drag Drashti into Applications.',
    });
  });
});

/*
 * The feed a signed Mac's Squirrel reads the update from, on this computer only (alpha.27 pipeclose;
 * n-splitter-fd-sweep.md finding 9): a read of the update that stops part way must not leave the file open
 * for as long as Drashti runs.
 */
describe('the Mac installer’s feed', () => {
  it('lets go of the update’s file when Squirrel stops reading it part way', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-installer-'));
    const zip = join(dir, 'Drashti-update.zip');
    writeFileSync(zip, Buffer.alloc(4096, 0x5a));
    // What Squirrel is told: the feed's address, and how to say it gave up.
    const told: { feed?: string; failed?: (error: unknown) => void } = {};
    const updater: SquirrelUpdater = {
      setFeedURL: ({ url }) => {
        told.feed = url;
      },
      checkForUpdates: () => undefined,
      on: (event, listener) => {
        if (event === 'error') told.failed = listener;
      },
      removeAllListeners: () => undefined,
    };
    const file = new PassThrough();
    vi.mocked(createReadStream).mockReturnValueOnce(file as unknown as ReturnType<typeof createReadStream>);
    file.write(Buffer.alloc(1024, 0x5a));
    const preparing = macInstaller(() => true, updater).prepare(zip, '1.0.1');
    const feed = vi.mocked(createServer).mock.results.at(-1)?.value as Server;
    try {
      const feedUrl = await vi.waitFor(() => {
        expect(told.feed).toBeDefined();
        return told.feed ?? '';
      });
      const status = await new Promise<number | undefined>((resolve, reject) => {
        const req = request(new URL('/update.zip', feedUrl), (res) => {
          // Squirrel stops reading after the update's first part.
          res.destroy();
          resolve(res.statusCode);
        });
        req.on('error', reject);
        req.end();
      });
      expect(status).toBe(200);
      await vi.waitFor(() => {
        expect(file.destroyed).toBe(true);
      });
    } finally {
      file.destroy();
      told.failed?.(new Error('placeholder words: the test is over'));
      await preparing;
      feed.closeAllConnections();
      await new Promise((resolve) => feed.close(resolve));
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });

  it('ends its answer when the update’s file can’t be read, not with an error nothing catches', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-installer-'));
    const zip = join(dir, 'Drashti-update.zip');
    writeFileSync(zip, Buffer.alloc(4096, 0x5a));
    const told: { feed?: string; failed?: (error: unknown) => void } = {};
    const updater: SquirrelUpdater = {
      setFeedURL: ({ url }) => {
        told.feed = url;
      },
      checkForUpdates: () => undefined,
      on: (event, listener) => {
        if (event === 'error') told.failed = listener;
      },
      removeAllListeners: () => undefined,
    };
    const file = new PassThrough();
    vi.mocked(createReadStream).mockReturnValueOnce(file as unknown as ReturnType<typeof createReadStream>);
    file.write(Buffer.alloc(1024, 0x5a));
    const preparing = macInstaller(() => true, updater).prepare(zip, '1.0.1');
    const feed = vi.mocked(createServer).mock.results.at(-1)?.value as Server;
    // How Squirrel's read of the update ended: whole, or cut short by the feed.
    let ended: 'whole' | 'cut short' | undefined;
    try {
      const feedUrl = await vi.waitFor(() => {
        expect(told.feed).toBeDefined();
        return told.feed ?? '';
      });
      const req = request(new URL('/update.zip', feedUrl), (res) => {
        // The disk fails after the update's first part.
        res.once('data', () => {
          file.destroy(new Error('placeholder words: the disk said no'));
        });
        res.on('error', () => undefined);
        res.once('close', () => {
          ended = res.complete ? 'whole' : 'cut short';
        });
        res.resume();
      });
      req.on('error', () => undefined);
      req.end();
      await vi.waitFor(() => {
        expect(ended).toBe('cut short');
      });
    } finally {
      file.destroy();
      told.failed?.(new Error('placeholder words: the test is over'));
      await preparing;
      feed.closeAllConnections();
      await new Promise((resolve) => feed.close(resolve));
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });

  // hardening's review of pipeclose, NIT-1: the size was read where nothing catches a throw.
  it('answers once, not with an error nothing catches, when the update’s file is gone', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-installer-'));
    const zip = join(dir, 'Drashti-update.zip');
    writeFileSync(zip, Buffer.alloc(4096, 0x5a));
    const told: { feed?: string; failed?: (error: unknown) => void } = {};
    const updater: SquirrelUpdater = {
      setFeedURL: ({ url }) => {
        told.feed = url;
      },
      checkForUpdates: () => undefined,
      on: (event, listener) => {
        if (event === 'error') told.failed = listener;
      },
      removeAllListeners: () => undefined,
    };
    const preparing = macInstaller(() => true, updater).prepare(zip, '1.0.1');
    const feed = vi.mocked(createServer).mock.results.at(-1)?.value as Server;
    // What Squirrel was answered.
    const answered: number[] = [];
    try {
      const feedUrl = await vi.waitFor(() => {
        expect(told.feed).toBeDefined();
        return told.feed ?? '';
      });
      rmSync(zip);
      const req = request(new URL('/update.zip', feedUrl), (res) => {
        answered.push(res.statusCode ?? 0);
        res.resume();
      });
      req.on('error', () => undefined);
      req.end();
      await vi.waitFor(() => {
        expect(answered).toEqual([404]);
      });
    } finally {
      told.failed?.(new Error('placeholder words: the test is over'));
      await preparing;
      feed.closeAllConnections();
      await new Promise((resolve) => feed.close(resolve));
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });
});

describe.runIf(process.platform === 'win32')("Windows' own signature check", () => {
  it('finds no signature on a script just written, and a valid one on a program Microsoft signed', async () => {
    // A kind of file Windows can check (a made-up .exe is "UnknownError", not "NotSigned").
    const file = join(mkdtempSync(join(tmpdir(), 'drashti-sig-')), 'Placeholder unsigned.ps1');
    writeFileSync(file, '# Placeholder script\r\n');
    // Asked and answered (not merely unreadable): no signature.
    expect(await windowsSignatures.read(file)).toEqual({ valid: false, subject: null, status: 'NotSigned' });
    // PowerShell 7 is signed in the file, as an installer is; Windows' own PowerShell (in a catalog) otherwise.
    const pwsh = join(process.env['ProgramFiles'] ?? 'C:\\Program Files', 'PowerShell', '7', 'pwsh.exe');
    const shell = existsSync(pwsh)
      ? pwsh
      : join(
          process.env['SystemRoot'] ?? 'C:\\Windows',
          'System32',
          'WindowsPowerShell',
          'v1.0',
          'powershell.exe',
        );
    expect(windowsSignatures.readSync(shell)).toMatchObject({
      valid: true,
      status: 'Valid',
      subject: expect.stringContaining('O=Microsoft Corporation') as unknown,
    });
  }, 90_000);
});
