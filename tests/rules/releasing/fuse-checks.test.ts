import { FuseV1Options, FuseVersion, flipFuses } from '@electron/fuses';
import electron from 'electron';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as fuseChecks from '../../../scripts/fuse-checks.mjs';
import { fusesAsWanted, runAsNodeRefused } from '../../../scripts/fuse-checks.mjs';

/*
 * A packaged Drashti's fuses (Sessions 31–36, REL-7), and the proof that it no longer runs as Node. The
 * Electron the repository builds with is as Electron ships it: a script runs in it as Node, and its fuses
 * say so (what the installer check refused before electron-builder.yml turned them off). A copy of the file
 * that holds the fuses, flipped as electron-builder.yml says, reads as a packaged Drashti's must.
 *
 * B7a: a packaged Drashti checks its own archive (app.asar) against the hash electron-builder writes into the app,
 * and loads the app only from it. The installed check starts each app once with one digit of the archive's first
 * file hash changed: it must not start (scripts/fuse-checks.mjs archiveRefused, scripts/check-installers.mjs).
 */

/** The Electron binary (in unit tests, `electron` is its path), and the file holding its fuses (copied). */
const binary = electron as unknown as string;
const fuseFile =
  process.platform === 'darwin'
    ? join(dirname(binary), '..', 'Frameworks', 'Electron Framework.framework', 'Electron Framework')
    : binary;

/** electron-builder.yml's electronFuses, read as the fuses @electron/fuses flips (but those in `leaveOut`). */
function configuredFuses(leaveOut: readonly string[] = []): Record<number, boolean> {
  const yml = readFileSync(join(__dirname, '..', '..', '..', 'electron-builder.yml'), 'utf8');
  const block = /^electronFuses:\n((?: {2}.*\n)+)/mu.exec(yml)?.[1] ?? '';
  const said = (key: string) => {
    const m = new RegExp(`^ {2}${key}: (true|false)$`, 'mu').exec(block);
    return m ? m[1] === 'true' : undefined;
  };
  const fuses: Record<number, boolean> = {};
  for (const [key, fuse] of [
    ['runAsNode', FuseV1Options.RunAsNode],
    ['enableNodeOptionsEnvironmentVariable', FuseV1Options.EnableNodeOptionsEnvironmentVariable],
    ['enableNodeCliInspectArguments', FuseV1Options.EnableNodeCliInspectArguments],
    ['grantFileProtocolExtraPrivileges', FuseV1Options.GrantFileProtocolExtraPrivileges],
    ['enableEmbeddedAsarIntegrityValidation', FuseV1Options.EnableEmbeddedAsarIntegrityValidation],
    ['onlyLoadAppFromAsar', FuseV1Options.OnlyLoadAppFromAsar],
  ] as const) {
    if (leaveOut.includes(key)) continue;
    const value = said(key);
    if (value !== undefined) fuses[fuse] = value;
  }
  return fuses;
}

describe('a packaged Drashti’s fuses (REL-7)', () => {
  it('the Electron as it ships runs a script as Node, and its fuses say so', async () => {
    const { PATH, HOME, SystemRoot, TEMP, TMP } = process.env;
    const ran = await runAsNodeRefused(binary, [], { PATH, HOME, SystemRoot, TEMP, TMP }, 60_000);
    expect(ran).toEqual({ ok: false, why: 'ELECTRON_RUN_AS_NODE=1 still runs it as Node: the script ran' });
    // Read through the binary (inside a Mac's .app, @electron/fuses finds the framework that holds them).
    const fuses = await fusesAsWanted(binary);
    expect(fuses.ok).toBe(false);
    expect(fuses.why).toContain('running as Node (ELECTRON_RUN_AS_NODE) is still on');
  }, 120_000);

  it('flipped as electron-builder.yml says, its fuses are as a packaged Drashti’s must be', async () => {
    const copy = join(mkdtempSync(join(tmpdir(), 'drashti-fuses-')), 'electron-fuses');
    copyFileSync(fuseFile, copy);
    await flipFuses(copy, { version: FuseVersion.V1, ...configuredFuses() });
    expect(await fusesAsWanted(copy)).toEqual({
      ok: true,
      why: "its fuses: running as Node, NODE_OPTIONS and --inspect off; file:// pages' privileges kept; app.asar checked against its hash, and the app loaded only from it",
    });
  }, 120_000);

  it('flipped without the archive’s two fuses, it is refused, naming each', async () => {
    const copy = join(mkdtempSync(join(tmpdir(), 'drashti-fuses-')), 'electron-fuses');
    copyFileSync(fuseFile, copy);
    await flipFuses(copy, {
      version: FuseVersion.V1,
      ...configuredFuses(['enableEmbeddedAsarIntegrityValidation', 'onlyLoadAppFromAsar']),
    });
    const fuses = await fusesAsWanted(copy);
    expect(fuses.ok).toBe(false);
    expect(fuses.why).toContain('the check of app.asar against the hash the app carries is off');
    expect(fuses.why).toContain('loading the app only from app.asar is off');
  }, 120_000);
});

/**
 * A stand-in app.asar: the Pickle prefix, then its header (JSON) naming one file and its hash, then the file. Named
 * without .asar: these tests run in Electron, whose fs takes a .asar path for an archive to look inside.
 */
function standInArchive(hash: string | null): string {
  const integrity =
    hash === null ? {} : { integrity: { algorithm: 'SHA256', hash, blockSize: 4_194_304, blocks: [hash] } };
  const header = Buffer.from(
    JSON.stringify({ files: { 'placeholder.txt': { size: 11, offset: '0', ...integrity } } }),
  );
  const prefix = Buffer.alloc(16);
  prefix.writeUInt32LE(4, 0);
  prefix.writeUInt32LE(header.length + 8, 4);
  prefix.writeUInt32LE(header.length + 4, 8);
  prefix.writeUInt32LE(header.length, 12);
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-asar-')), 'app-archive');
  writeFileSync(file, Buffer.concat([prefix, header, Buffer.from('placeholder')]));
  return file;
}

/** The archive's header, read as JSON, and its first file's hash (or why there is none). */
function firstHash(file: string): string {
  const bytes = readFileSync(file);
  let header: { files: Record<string, { integrity?: { hash: string } }> };
  try {
    header = JSON.parse(bytes.subarray(16, 16 + bytes.readUInt32LE(12)).toString('utf8')) as typeof header;
  } catch {
    return '(its header is not JSON)';
  }
  return Object.values(header.files)[0]?.integrity?.hash ?? '(no file hash)';
}

describe('an installed Drashti started with its archive changed (B7a)', () => {
  const { archiveRefused } = fuseChecks;

  for (const first of ['0', '1', 'f']) {
    it(`changes one digit of the archive’s first file hash while it starts, then puts it back (${first}…)`, async () => {
      expect(archiveRefused, 'scripts/fuse-checks.mjs tries a changed archive').toBeTypeOf('function');
      const hash = first + '0'.repeat(63);
      const file = standInArchive(hash);
      const before = readFileSync(file);
      const during: string[] = [];
      const verdict = await archiveRefused(file, () => {
        const now = readFileSync(file);
        expect(now.length, 'the archive’s size while it starts').toBe(before.length);
        expect(now.filter((byte, at) => byte !== before[at]).length, 'bytes changed while it starts').toBe(1);
        during.push(firstHash(file));
        return Promise.resolve({ started: false, log: '' });
      });
      expect(during, 'the first file hash while it starts').toHaveLength(1);
      expect(during[0], 'the first file hash while it starts').not.toBe(hash);
      expect(during[0], 'the first file hash while it starts').toMatch(/^[0-9a-f]{64}$/u);
      expect(verdict.ok, verdict.why).toBe(true);
      expect(readFileSync(file).equals(before), 'the archive, put back').toBe(true);
    });
  }

  it('fails, naming it, when the app still starts with its archive changed; the archive is put back', async () => {
    expect(archiveRefused, 'scripts/fuse-checks.mjs tries a changed archive').toBeTypeOf('function');
    const file = standInArchive('0'.repeat(64));
    const before = readFileSync(file);
    const verdict = await archiveRefused(file, () =>
      Promise.resolve({ started: true, log: 'placeholder log' }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.why).toContain('it still starts with app.asar changed');
    expect(readFileSync(file).equals(before), 'the archive, put back').toBe(true);
  });

  it('puts the archive back when starting it fails', async () => {
    expect(archiveRefused, 'scripts/fuse-checks.mjs tries a changed archive').toBeTypeOf('function');
    const file = standInArchive('0'.repeat(64));
    const before = readFileSync(file);
    await expect(
      archiveRefused(file, () => Promise.reject(new Error('placeholder start failure'))),
    ).rejects.toThrow('placeholder start failure');
    expect(readFileSync(file).equals(before), 'the archive, put back').toBe(true);
  });

  it('starts nothing, and fails, when the archive’s header names no file hash', async () => {
    expect(archiveRefused, 'scripts/fuse-checks.mjs tries a changed archive').toBeTypeOf('function');
    const file = standInArchive(null);
    const before = readFileSync(file);
    let starts = 0;
    const verdict = await archiveRefused(file, () => {
      starts++;
      return Promise.resolve({ started: false, log: '' });
    });
    expect(verdict.ok).toBe(false);
    expect(starts).toBe(0);
    expect(readFileSync(file).equals(before)).toBe(true);
  });

  it('is tried on each installed app after its self-tests (scripts/check-installers.mjs)', () => {
    const script = readFileSync(join(__dirname, '..', '..', '..', 'scripts', 'check-installers.mjs'), 'utf8');
    // Windows, and a Mac's app on its own processor (not under Rosetta).
    expect(script).toMatch(
      /await starts\(f\.name, exe, \[\], installDir\);\n\s+await refusesChangedArchive\(f\.name, exe, \[\], join\(installDir, 'resources', 'app\.asar'\)\);/u,
    );
    expect(script).toMatch(
      /await starts\(f\.name, binary, \[\], app\);\n\s+await refusesChangedArchive\(f\.name, binary, \[\], join\(app, 'Contents', 'Resources', 'app\.asar'\)\);/u,
    );
    // Its verdict is the FFmpeg self-test's, started with the archive changed.
    expect(script).toMatch(
      /async function refusesChangedArchive\(name, command, args, asar\) \{[^}]*record\(\s*name,\s*await archiveRefused\(asar, async \(\) => \{[^}]*selfTest\('ffmpeg', command, args\);\s*return \{ started: ffmpeg\.result !== null, log: ffmpeg\.log \}/u,
    );
  });
});
