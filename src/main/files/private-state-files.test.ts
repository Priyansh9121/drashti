import {
  chmodSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ASKED_FILE, AskedFile } from '../access/service';
import { ACCESS_FILE, AccessStore, storedAccess } from '../access/store';
import { ChatStore } from '../chat/chat-store';
import { ErrorReports } from '../error-reports/service';
import { NodeStore } from '../node-mode/node-state';
import { loadIdentity } from '../nodes/identity';
import { type SecureStorage, StreamKeyStore } from '../stream/key-store';

/*
 * The secrets Drashti keeps in its data folder (the security audit's SEC-3, X08) are each written beside their file,
 * then moved into place, and must be readable by this computer's user only (0600) once there:
 * - this computer's way in (access.json: the grant's secret);
 * - Main's identity for its nodes (node-link/identity.json: the link's private key);
 * - a node's pairing (node.json: its token to Main);
 * - the stream keys, events out's addresses and YouTube's sign-in (each encrypted, in a file of its own);
 * - automatic error reports' state (state.json: the report secret);
 * - and, private though not secrets, the Gmail asked for from this computer (access-request.json) and the day's chat
 *   (chat/today.json: its messages, and its phones' tokens' hashes), kept as it goes and as Drashti quits.
 * A write's `mode` sets only a file it makes. A file already at the name it writes beside (left by a power cut
 * between the two steps, or by a data folder copied without its modes) kept its own, wider mode, took the secret,
 * and carried both into place. A link there had the secret written wherever it pointed. Each is now made new by the
 * write itself, owner-only before a byte of the secret is in it.
 *
 * The modes are checked on POSIX only: on Windows Node's mode sets only the read-only flag, and the data folder's own
 * permissions (the user's %APPDATA%) decide who can read these files. The one step X08 adds there, removing a file
 * left at the name it writes beside before writing, is checked on every OS: one that is a second name (a hard link)
 * for a file elsewhere was written into, and that file took the secret.
 */

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-private-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** Words, made when the test runs: nothing here is a real secret, or looks like one. */
const words = (...parts: string[]) => parts.join('-');

/** A stand-in for safeStorage: reversible, never the plain text on disk. */
const storage: SecureStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from([...Buffer.from(s, 'utf8')].map((b) => b ^ 0x5a)),
  decryptString: (b) => Buffer.from([...b].map((x) => x ^ 0x5a)).toString('utf8'),
};

interface Writer {
  /** Where the secret is kept. */
  file: () => string;
  /** The name it is written to first. */
  beside: () => string;
  /** Write it, through the store's own code. */
  write: () => void | Promise<void>;
}

/** The day's chat as Drashti keeps it, `later` deciding when what changed is written as it goes. */
const chat = (later: (run: () => void) => void) => {
  const store = new ChatStore({
    file: join(dir, 'chat', 'today.json'),
    now: () => Date.UTC(2026, 11, 3, 10, 0),
    timeZone: 'UTC',
    later,
    log: () => undefined,
  });
  store.load();
  store.add({ id: 'placeholder-phone', name: 'Placeholder' }, 'Placeholder words');
  return store;
};

const WRITERS: readonly (readonly [name: string, writer: Writer])[] = [
  [
    'this computer’s way in (access.json)',
    {
      file: () => join(dir, ACCESS_FILE),
      beside: () => join(dir, `${ACCESS_FILE}.writing`),
      write: () => {
        new AccessStore(dir).save(
          storedAccess({
            grant: { gmail: 'placeholder.user@example.com', grantId: 'a'.repeat(32), secret: 'b'.repeat(64) },
            computerId: 'c'.repeat(64),
            owner: false,
            since: 1_000,
          }),
        );
      },
    },
  ],
  [
    'Main’s identity for its nodes (node-link/identity.json)',
    {
      file: () => join(dir, 'node-link', 'identity.json'),
      beside: () => join(dir, 'node-link', 'identity.json.writing'),
      write: () => {
        const made = loadIdentity(dir, 'Placeholder Mac', { log: () => undefined, retryMs: 5 });
        expect(made.ok).toBe(true);
      },
    },
  ],
  [
    'a node’s pairing (node.json)',
    {
      file: () => join(dir, 'node.json'),
      beside: () => join(dir, 'node.json.writing'),
      write: () => {
        new NodeStore(dir).write({
          main: {
            id: 'placeholder-main',
            name: 'Placeholder Mac',
            certPem: 'placeholder certificate',
            fingerprint: 'f'.repeat(64),
            addresses: ['192.0.2.10'],
            port: 4000,
          },
          token: words('placeholder', 'node', 'pairing', 'words'),
          node: { id: 'placeholder-node', name: 'Placeholder node' },
          screens: [],
          pairedAt: '2026-12-03T00:00:00.000Z',
        });
      },
    },
  ],
  [
    'the stream keys (stream-keys.json; events out and YouTube keep theirs the same way)',
    {
      file: () => join(dir, 'stream-keys.json'),
      beside: () => join(dir, 'stream-keys.json.tmp'),
      write: () => {
        const kept = new StreamKeyStore(join(dir, 'stream-keys.json'), storage).set(
          'placeholder-profile',
          words('made', 'up', 'stream', 'key'),
        );
        expect(kept).toEqual({ ok: true });
      },
    },
  ],
  [
    'automatic error reports’ state (state.json)',
    {
      file: () => join(dir, 'state.json'),
      beside: () => join(dir, 'state.json.tmp'),
      write: () => {
        const reports = new ErrorReports({
          dir,
          now: () => 100_000,
          owner: () => true,
          onAir: () => false,
          letIn: () => true,
          send: () => Promise.resolve(true),
        });
        expect(
          reports.configure({
            endpoint: 'https://script.google.com/macros/s/placeholder-install/exec',
            installId: 'b'.repeat(32),
            secret: 'd'.repeat(64),
          }),
        ).toBe(true);
      },
    },
  ],
  [
    'the Gmail asked for from this computer (access-request.json)',
    {
      file: () => join(dir, ASKED_FILE),
      beside: () => join(dir, `${ASKED_FILE}.writing`),
      write: () => {
        new AskedFile(dir).write('placeholder.user@example.com');
      },
    },
  ],
  [
    'the day’s chat, kept as it goes (chat/today.json)',
    {
      file: () => join(dir, 'chat', 'today.json'),
      beside: () => join(dir, 'chat', 'today.json.writing'),
      write: () =>
        chat((run) => {
          run();
        }).settled(),
    },
  ],
  [
    'the day’s chat, kept as Drashti quits (chat/today.json)',
    {
      file: () => join(dir, 'chat', 'today.json'),
      beside: () => join(dir, 'chat', 'today.json.quitting'),
      write: () => {
        chat(() => undefined).flush();
      },
    },
  ],
];

const modeOf = (file: string) => lstatSync(file).mode & 0o777;
const LEFT = 'left from before';

describe('on every OS, Windows included, a file left at the name a secret is written beside is removed first (X08)', () => {
  it.each(WRITERS)(
    '%s: one that is a second name for a file elsewhere is not written into, and nothing is left beside',
    async (_n, w) => {
      mkdirSync(join(w.beside(), '..'), { recursive: true });
      const elsewhere = join(dir, 'elsewhere.txt');
      writeFileSync(elsewhere, LEFT);
      // A hard link: the same file under the name it writes beside. Any OS lets its user make one, no rights needed.
      linkSync(elsewhere, w.beside());
      await w.write();
      expect(readFileSync(elsewhere, 'utf8')).toBe(LEFT);
      expect(lstatSync(w.file()).isFile()).toBe(true);
      expect(readFileSync(w.file(), 'utf8')).not.toBe(LEFT);
      expect(() => lstatSync(w.beside())).toThrow();
    },
  );
});

describe.skipIf(process.platform === 'win32')(
  'secrets in the data folder stay this computer’s user’s only once moved into place (SEC-3, X08; not on Windows: its folder’s permissions decide)',
  () => {
    it.each(WRITERS)(
      '%s: a file left at the name it writes beside, readable by all, is not reused',
      async (_n, w) => {
        mkdirSync(join(w.beside(), '..'), { recursive: true });
        // As a power cut between the two steps, or a data folder copied without its modes, leaves it.
        writeFileSync(w.beside(), LEFT);
        chmodSync(w.beside(), 0o644);
        await w.write();
        // Its removal, the mode-free half, is checked on every OS above.
        expect(lstatSync(w.file()).isFile()).toBe(true);
        expect(modeOf(w.file()).toString(8)).toBe('600');
      },
    );

    it.each(WRITERS)(
      '%s: a link left at the name it writes beside is never written through',
      async (_n, w) => {
        mkdirSync(join(w.beside(), '..'), { recursive: true });
        const elsewhere = join(dir, 'elsewhere.txt');
        writeFileSync(elsewhere, LEFT);
        chmodSync(elsewhere, 0o644);
        symlinkSync(elsewhere, w.beside());
        await w.write();
        expect(readFileSync(elsewhere, 'utf8')).toBe(LEFT);
        expect(modeOf(elsewhere).toString(8)).toBe('644');
        expect(lstatSync(w.file()).isFile()).toBe(true);
        expect(modeOf(w.file()).toString(8)).toBe('600');
      },
    );

    it.each(WRITERS)('%s: written new, it is 0600', async (_n, w) => {
      await w.write();
      expect(modeOf(w.file()).toString(8)).toBe('600');
      expect(() => lstatSync(w.beside())).toThrow();
    });
  },
);
