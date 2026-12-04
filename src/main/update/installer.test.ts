import { createReadStream, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type * as NodeHttp from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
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
  });
  return { i, ran };
}

const signed = (subject: string): Authenticode => ({ valid: true, subject, status: 'Valid' });

describe('the Windows installer and signatures (Session 14)', () => {
  it('a signed Drashti installs an update from the same publisher, a renewed certificate too', async () => {
    for (const subject of [PUBLISHER, RENEWED]) {
      const { i, ran } = installer(signed(PUBLISHER), signed(subject));
      expect(await i.prepare('C:\\update.exe', '1.0.1')).toEqual({ ok: true });
      expect(i.atQuit('C:\\update.exe')).toEqual({ ok: true });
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
    expect(i.atQuit('C:\\update.exe').ok).toBe(false);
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
      expect(i.atQuit('C:\\update.exe').ok).toBe(false);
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
    });
    expect(await i.prepare('C:\\update.exe', '1.0.1')).toEqual({ ok: true });
    files['C:\\update.exe'] = signed(SOMEONE_ELSE);
    expect(i.atQuit('C:\\update.exe').ok).toBe(false);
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
      expect(i.atQuit('C:\\update.exe')).toEqual({ ok: true });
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
    });
    expect(await i.prepare('C:\\update.exe', '1.0.1')).toMatchObject(unread);
    expect(i.atQuit('C:\\update.exe')).toMatchObject(unread);
    expect(ran).toEqual([]);
    // Not kept: once it can be read, the update goes as for any signed Drashti.
    files['C:\\Drashti.exe'] = signed(PUBLISHER);
    expect(await i.prepare('C:\\update.exe', '1.0.1')).toEqual({ ok: true });
    expect(i.atQuit('C:\\update.exe')).toEqual({ ok: true });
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
      rmSync(dir, { recursive: true, force: true });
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
      rmSync(dir, { recursive: true, force: true });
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
      rmSync(dir, { recursive: true, force: true });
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
