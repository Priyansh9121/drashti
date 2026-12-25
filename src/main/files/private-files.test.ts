import type * as Fs from 'node:fs';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ASKED_FILE } from '../access/service';
import { ACCESS_FILE } from '../access/store';
import { narrowPrivateFiles, PRIVATE_FILES } from './private-files';

/*
 * The secrets in the data folder (X08, SEC-3) are written owner-only (state-file.ts writePrivateState). One written
 * before that, or a data folder copied without its modes, can still be readable by others, and some are written only
 * once (Main's identity for its nodes). So at each start, on a Mac (and any POSIX system), each of them that others
 * can read is made this user's only (0600). It never stops the start, and the log says only which kind was narrowed,
 * never a path. On Windows Node's mode is only the read-only flag, and the data folder's own permissions decide: it
 * does nothing there.
 *
 * The same secret can sit beside its file too (motion's review, NIT-1): a write's own file a crash left (`.writing`,
 * `.tmp`, `.quitting`), or a copy set aside as unreadable (`<name>.unreadable-<date>.json`). They are narrowed as
 * well, and nothing else in their folder is. One that cannot be narrowed (another user's, after a copy as root) stays
 * as it is, and the log says so by its kind (NIT-2).
 *
 * The library's copy from before an upgrade (`drashti.sqlite.v<N>.bak`, openDatabase) holds the library as it was then,
 * a stream key its address ended with included (the oldbak memo). Each one beside the library is narrowed too; copies
 * the operator kept in Backups/ are theirs, and are left as they are.
 */

/**
 * chmod as Node does it, or refused as for a file this user does not own, or on a file removed the moment before
 * (F15: gone between its look and its narrowing; Node's own ENOENT).
 */
const refuse = vi.hoisted(() => ({ chmod: false, goneFirst: false }));
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof Fs>();
  return {
    ...real,
    chmodSync: (...args: Parameters<typeof Fs.chmodSync>) => {
      if (refuse.chmod) throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' });
      if (refuse.goneFirst) real.rmSync(args[0]);
      real.chmodSync(...args);
    },
  };
});

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-narrow-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const modeOf = (file: string) => (lstatSync(file).mode & 0o777).toString(8);
const pathOf = (parts: readonly string[]) => join(dir, ...parts);
const LEFT = 'left from before';

/**
 * A secret's folder as Drashti makes it, this user's only (F8 B): these rows count the files' lines alone. A folder
 * others can open is narrowed and said by a line of its own (private-folders.test.ts).
 */
const OWN_FOLDER = { recursive: true, mode: 0o700 } as const;

function place(parts: readonly string[], mode: number): string {
  const file = pathOf(parts);
  mkdirSync(dirname(file), OWN_FOLDER);
  writeFileSync(file, LEFT);
  chmodSync(file, mode);
  return file;
}

describe.skipIf(process.platform === 'win32')(
  'at each start, a secret in the data folder that others can read is made this user’s only (X08; not on Windows: its folder’s permissions decide)',
  () => {
    it.each(PRIVATE_FILES)(
      '%s: readable by others (0644) becomes 0600, and its words are kept',
      (kind, parts) => {
        const file = place(parts, 0o644);
        const lines: string[] = [];
        expect(narrowPrivateFiles(dir, (line) => lines.push(line))).toBe(1);
        expect(modeOf(file)).toBe('600');
        expect(readFileSync(file, 'utf8')).toBe(LEFT);
        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain(kind);
        // The kind only: never the folder, the file's name or what is in it.
        for (const said of [dir, ...parts, LEFT]) expect(lines[0]).not.toContain(said);
      },
    );

    it('every bit others or the group have is taken (0640, 0604, 0666, 0755), and they are all narrowed at once', () => {
      const modes = [0o640, 0o604, 0o666, 0o755];
      const files = PRIVATE_FILES.map(([, parts], i) => place(parts, modes[i % modes.length] ?? 0o644));
      const lines: string[] = [];
      expect(narrowPrivateFiles(dir, (line) => lines.push(line))).toBe(PRIVATE_FILES.length);
      for (const file of files) expect(modeOf(file)).toBe('600');
      expect(lines).toHaveLength(PRIVATE_FILES.length);
    });

    it('one already this user’s only, or not there, is left alone and nothing is said', () => {
      const [first, second] = PRIVATE_FILES;
      if (!first || !second) throw new Error('the list is empty');
      const file = place(first[1], 0o600);
      const lines: string[] = [];
      expect(narrowPrivateFiles(dir, (line) => lines.push(line))).toBe(0);
      expect(modeOf(file)).toBe('600');
      expect(() => lstatSync(pathOf(second[1]))).toThrow();
      expect(lines).toEqual([]);
    });

    it('a link or a folder in a secret’s place is not followed or changed', () => {
      const [first, second] = PRIVATE_FILES;
      if (!first || !second) throw new Error('the list is empty');
      const elsewhere = join(dir, 'elsewhere.txt');
      writeFileSync(elsewhere, LEFT);
      chmodSync(elsewhere, 0o644);
      mkdirSync(dirname(pathOf(first[1])), OWN_FOLDER);
      symlinkSync(elsewhere, pathOf(first[1]));
      mkdirSync(pathOf(second[1]), OWN_FOLDER);
      chmodSync(pathOf(second[1]), 0o755);
      const lines: string[] = [];
      expect(narrowPrivateFiles(dir, (line) => lines.push(line))).toBe(0);
      expect(modeOf(elsewhere)).toBe('644');
      expect(modeOf(pathOf(second[1]))).toBe('755');
      expect(lines).toEqual([]);
    });

    it.each(PRIVATE_FILES)(
      '%s: a copy beside it (left by a crash, or set aside as unreadable) is narrowed too, and nothing else there',
      (kind, parts) => {
        const file = pathOf(parts);
        const ext = extname(file);
        const stem = basename(file, ext);
        const copies = [
          `${file}.writing`,
          `${file}.tmp`,
          `${file}.quitting`,
          join(dirname(file), `${stem}.unreadable-2026-12-03 04-30${ext}`),
          join(dirname(file), `${stem}.unreadable-2026-12-03 04-30 2${ext}`),
        ];
        const others = [join(dirname(file), `${stem}-other${ext}`), `${file}.old`];
        mkdirSync(dirname(file), OWN_FOLDER);
        for (const f of [...copies, ...others]) {
          writeFileSync(f, LEFT);
          chmodSync(f, 0o644);
        }
        const lines: string[] = [];
        expect(narrowPrivateFiles(dir, (line) => lines.push(line))).toBe(copies.length);
        for (const f of copies) expect(modeOf(f)).toBe('600');
        for (const f of others) expect(modeOf(f)).toBe('644');
        expect(lines).toHaveLength(copies.length);
        for (const line of lines) {
          expect(line).toContain(kind);
          for (const said of [dir, ...parts, LEFT, 'unreadable', '.writing', '.tmp', '.quitting'])
            expect(line).not.toContain(said);
        }
      },
    );

    it('one it cannot make this user’s only stays as it is, and the log says so by its kind, never a path', () => {
      const [first] = PRIVATE_FILES;
      if (!first) throw new Error('the list is empty');
      const file = place(first[1], 0o644);
      const lines: string[] = [];
      refuse.chmod = true;
      try {
        expect(narrowPrivateFiles(dir, (line) => lines.push(line))).toBe(0);
      } finally {
        refuse.chmod = false;
      }
      expect(modeOf(file)).toBe('644');
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain(first[0]);
      expect(lines[0]).toContain('could not be made');
      for (const said of [dir, ...first[1], LEFT]) expect(lines[0]).not.toContain(said);
    });

    // F15: removed between its look and its narrowing (an app writing it anew, someone tidying): nothing is left
    // that others can read, so it is left with no line, never said to be one that could not be made this user's.
    it('one gone between its look and its narrowing is left as gone, with no line', () => {
      const [first] = PRIVATE_FILES;
      if (!first) throw new Error('the list is empty');
      const file = place(first[1], 0o644);
      const lines: string[] = [];
      refuse.goneFirst = true;
      try {
        expect(narrowPrivateFiles(dir, (line) => lines.push(line))).toBe(0);
      } finally {
        refuse.goneFirst = false;
      }
      expect(lines).toEqual([]);
      expect(existsSync(file)).toBe(false);
    });

    it('the library’s copies from before an upgrade beside it are narrowed too, and nothing else of the library is', () => {
      // `.new`: a fresh copy a start left half done when it stopped part way (oldbak-fresh; the lead's condition).
      const copies = ['drashti.sqlite.v94.bak', 'drashti.sqlite.v1.bak', 'drashti.sqlite.v94.bak.new'].map(
        (name) => place([name], 0o644),
      );
      const others = [
        ['drashti.sqlite'],
        ['drashti.sqlite-wal'],
        ['drashti.sqlite.v94.bak.old'],
        ['drashti.sqlite.vX.bak'],
        ['other.sqlite.v94.bak'],
        ['Backups', 'Before restore 2026-12-03 04-30', 'drashti.sqlite.v93.bak'],
      ].map((parts) => place(parts, 0o644));
      const elsewhere = place(['elsewhere.txt'], 0o644);
      symlinkSync(elsewhere, pathOf(['drashti.sqlite.v95.bak']));
      const lines: string[] = [];
      expect(narrowPrivateFiles(dir, (line) => lines.push(line))).toBe(copies.length);
      for (const file of copies) {
        expect(modeOf(file)).toBe('600');
        expect(readFileSync(file, 'utf8')).toBe(LEFT);
      }
      for (const file of [...others, elsewhere]) expect(modeOf(file)).toBe('644');
      expect(lines).toHaveLength(copies.length);
      for (const line of lines) {
        expect(line).toContain('the library’s copy from before an upgrade');
        for (const said of [dir, 'drashti', 'sqlite', '.bak', 'v94', 'v1', LEFT])
          expect(line).not.toContain(said);
      }
    });

    it('never stops the start: a data folder that cannot be read is no narrowing, and no throw', () => {
      expect(narrowPrivateFiles(join(dir, 'not-there'), () => undefined)).toBe(0);
    });
  },
);

describe('the secrets it narrows', () => {
  it('on Windows, nothing is touched', () => {
    const [first] = PRIVATE_FILES;
    if (!first) throw new Error('the list is empty');
    const file = place(first[1], 0o644);
    const copy = place(['drashti.sqlite.v94.bak'], 0o644);
    const before = [modeOf(file), modeOf(copy)];
    const lines: string[] = [];
    expect(narrowPrivateFiles(dir, (line) => lines.push(line), 'win32')).toBe(0);
    expect([modeOf(file), modeOf(copy)]).toEqual(before);
    expect(lines).toEqual([]);
  });

  it('are where Drashti writes them: the access file, the node files, and the three key files and error reports Main makes', () => {
    const main = readFileSync(join(__dirname, '../index.ts'), 'utf8');
    const names = PRIVATE_FILES.map(([, parts]) => parts.join('/'));
    expect(names).toEqual([
      ACCESS_FILE,
      'node-link/identity.json',
      'node.json',
      'node-show.json',
      'stream-keys.json',
      'camera-tls.json',
      'phone-tls/certificate.json',
      'phone-tls/authority-key.json',
      'events-out.json',
      'youtube-sign-in.json',
      'automatic-error-reports/state.json',
      ASKED_FILE,
      'chat/today.json',
    ]);
    for (const file of ['stream-keys.json', 'camera-tls.json', 'events-out.json', 'youtube-sign-in.json'])
      expect(main).toContain(`join(app.getPath('userData'), '${file}')`);
    expect(main).toContain(`dir: join(userDataDir, 'automatic-error-reports')`);
    expect(main).toContain(`file: join(userDataDir, 'chat', 'today.json')`);
    const lock = readFileSync(join(__dirname, '..', 'access', 'behind-the-lock.ts'), 'utf8');
    expect(lock).toContain('asked: new AskedFile(accessDir)');
    expect(lock).toMatch(/: userData;/u);
    expect(readFileSync(join(__dirname, '..', 'nodes', 'identity.ts'), 'utf8')).toContain(
      `{ dir, file: join(dir, 'identity.json')`,
    );
    expect(readFileSync(join(__dirname, '..', 'nodes', 'identity.ts'), 'utf8')).toContain(
      `join(userData, 'node-link')`,
    );
    // The secure phone address's (alpha.28): phone-tls/ in the data folder, as phone-tls.ts names it.
    const phoneTls = readFileSync(join(__dirname, '..', 'network', 'phones', 'phone-tls.ts'), 'utf8');
    expect(phoneTls).toContain(`export const PHONE_TLS_DIR = 'phone-tls';`);
    expect(phoneTls).toContain(`const CERTIFICATE_FILE = 'certificate.json';`);
    expect(phoneTls).toContain(`const AUTHORITY_KEY_FILE = 'authority-key.json';`);
    expect(phoneTls).toContain('this.dir = join(userData, PHONE_TLS_DIR);');
    expect(main).toContain("new PhoneTlsStore(app.getPath('userData'), safeStorage, noSafeStorage)");
    const node = readFileSync(join(__dirname, '..', 'node-mode', 'node-state.ts'), 'utf8');
    expect(node).toContain(`join(dir, 'node.json')`);
    expect(node).toContain(`join(dir, 'node-show.json')`);
    expect(readFileSync(join(__dirname, '..', 'node-mode', 'node-app.ts'), 'utf8')).toContain(
      'new NodeStore(deps.userData)',
    );
    expect(readFileSync(join(__dirname, '..', 'error-reports', 'service.ts'), 'utf8')).toContain(
      `join(d.dir, 'state.json')`,
    );
    // The library's copies from before an upgrade: beside the library, in the data folder, named as Restore moves them.
    expect(main).toContain(`join(app.getPath('userData'), 'drashti.sqlite')`);
    expect(readFileSync(join(__dirname, '..', 'db', 'base', 'database.ts'), 'utf8')).toContain(
      'const backup = `${file}.v${current}.bak`;',
    );
    expect(readFileSync(join(__dirname, '..', 'db', 'base', 'database.ts'), 'utf8')).toContain(
      'const fresh = `${copy}.new`;',
    );
    expect(readFileSync(join(__dirname, '..', 'library', 'backup', 'backup.ts'), 'utf8')).toContain(
      '/^drashti\\.sqlite\\.v\\d+\\.bak$/u',
    );
    // Narrowed at each start, before Main or a node opens anything.
    expect(main).toMatch(/narrowPrivateFiles\(userData, /u);
  });
});
