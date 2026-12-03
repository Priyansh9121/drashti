import type * as ChildProcess from 'node:child_process';
import { spawn, spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { win32 } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findConverters } from '../import/deck-converters';
import { localName } from '../network/local-name';
import { signedWithDeveloperId } from '../update/installer';

/*
 * The system's own helpers are started by their full path, never by a bare name looked up in PATH or the folder
 * Drashti was started from (sec27c SHOULD-3): reg.exe for whether PowerPoint is there, scutil for this Mac's local
 * name, codesign for whether this Mac app is signed. Each row starts the helper as Drashti does, with the system's
 * process starts seen by the test (nothing is run), and asks which file it named.
 */

vi.mock('node:child_process', async (original) => {
  const real = await original<typeof ChildProcess>();
  return { ...real, spawn: vi.fn(), spawnSync: vi.fn() };
});

afterEach(() => {
  vi.mocked(spawn).mockReset();
  vi.mocked(spawnSync).mockReset();
});

/** The file a start named (its first argument). */
const started = (mock: { mock: { calls: unknown[][] } }) => mock.mock.calls.map((call) => call[0]);

describe('the system’s helpers, by their full path (sec27c SHOULD-3)', () => {
  it('asks Windows’ own reg.exe whether PowerPoint is there', async () => {
    vi.mocked(spawn).mockImplementation(() => {
      const child = new EventEmitter();
      setImmediate(() => child.emit('exit', 0));
      return child as ChildProcess.ChildProcess;
    });
    expect(await findConverters('win32')).toEqual({ keynote: false, powerpoint: true });
    const root = process.env['SystemRoot'] ?? 'C:\\Windows';
    expect(started(vi.mocked(spawn)), 'reg.exe by its full path').toEqual([
      win32.join(root, 'System32', 'reg.exe'),
    ]);
  });

  it('asks the Mac’s own scutil for its local name', () => {
    vi.mocked(spawnSync).mockReturnValue({ status: 0, stdout: 'placeholder-mac\n' } as ReturnType<
      typeof spawnSync
    >);
    expect(localName('darwin')).toBe('placeholder-mac.local');
    expect(started(vi.mocked(spawnSync)), 'scutil by its full path').toEqual(['/usr/sbin/scutil']);
  });

  it('asks the Mac’s own codesign whether this app is signed', () => {
    vi.mocked(spawnSync).mockReturnValue({
      status: 0,
      stdout: '',
      stderr: 'Authority=Developer ID Application',
    } as ReturnType<typeof spawnSync>);
    expect(signedWithDeveloperId('/Applications/Placeholder.app')).toBe(true);
    expect(started(vi.mocked(spawnSync)), 'codesign by its full path').toEqual(['/usr/bin/codesign']);
  });
});
