import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROTECT_WIFI_WINDOWS, protectWifiWindows } from './wifi-windows-acl';
import { inspectNativeWifiAccess } from './wifi-windows-acl.test-helper';

/*
 * gate3 (alpha.26): CI's full unit step runs in PowerShell 7, as a Drashti started from a PowerShell 7 prompt
 * does. PowerShell 7 puts its own module folders first in PSModulePath, and every child inherits it; Windows
 * PowerShell then loads 7's Get-Acl and Set-Acl, fails, and every remembered network failed to save. Windows
 * PowerShell is started without PSModulePath, as system/powershell.ts starts it for everything else.
 */

type OnExit = (error: Error | null, stdout: string) => void;
type ExecFile = (file: string, args: string[], options: { env?: NodeJS.ProcessEnv }, done: OnExit) => void;
type ExecFileSync = (file: string, args: string[], options: { env?: NodeJS.ProcessEnv }) => string;

const child = vi.hoisted(() => ({ execFile: vi.fn<ExecFile>(), execFileSync: vi.fn<ExecFileSync>() }));
vi.mock('node:child_process', () => child);

/** Windows' folder on this computer's kind of path: the helper refuses one that is not absolute. */
const root = resolve('/', 'Windows');
const powershell = join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
/** What PowerShell 7 hands its children (its own folders first), in the two spellings an environment may carry. */
const FROM_POWERSHELL_7 = 'X:\\Documents\\PowerShell\\Modules;X:\\Program Files\\PowerShell\\7\\Modules';

const moduleKeys = (env: NodeJS.ProcessEnv | undefined) =>
  Object.keys(env ?? {}).filter((key) => key.toUpperCase() === 'PSMODULEPATH');
/**
 * The values of every variable called `name`, in any case: Windows' names are not case-sensitive, and an environment
 * keeps a name as it was first spelled (CI's full Windows step has no `SystemRoot` spelled so).
 */
const values = (env: NodeJS.ProcessEnv | undefined, name: string) =>
  Object.entries(env ?? {})
    .filter(([key]) => key.toUpperCase() === name.toUpperCase())
    .map(([, value]) => value);

beforeEach(() => {
  child.execFile.mockReset();
  child.execFileSync.mockReset();
  vi.stubEnv('SystemRoot', root);
  vi.stubEnv('PSModulePath', FROM_POWERSHELL_7);
  if (process.platform !== 'win32') vi.stubEnv('PsModulePath', FROM_POWERSHELL_7);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('remembered Wi-Fi: Windows PowerShell never loads PowerShell 7’s modules', () => {
  it('starts Windows PowerShell without PSModulePath, keeping the rest and the path it protects', async () => {
    child.execFile.mockImplementation((_file, _args, _options, done) => {
      done(null, '');
    });
    await protectWifiWindows('placeholder-folder');

    expect(child.execFile).toHaveBeenCalledTimes(1);
    const [file, args, options] = child.execFile.mock.calls[0] ?? [];
    expect(file).toBe(powershell);
    expect(args).toEqual(['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', PROTECT_WIFI_WINDOWS]);
    expect(options).toMatchObject({ windowsHide: true, timeout: 5000, maxBuffer: 8192 });
    expect(moduleKeys(options?.env)).toEqual([]);
    expect(options?.env?.['DRASHTI_WIFI_ACL_PATH']).toBe('placeholder-folder');
    expect(values(options?.env, 'SystemRoot')).toEqual([root]);
  });

  it('the tests’ own access check starts it the same way', () => {
    const facts = { owner: 1, protected: 1, rules: 1, currentFull: 1, otherRules: 0, inherit: 0 };
    child.execFileSync.mockReturnValue(JSON.stringify({ schema: 2, directory: facts, file: facts }));
    expect(inspectNativeWifiAccess('placeholder-folder', 'placeholder-file')).toEqual({
      schema: 2,
      directory: facts,
      file: facts,
    });

    expect(child.execFileSync).toHaveBeenCalledTimes(1);
    const [file, , options] = child.execFileSync.mock.calls[0] ?? [];
    expect(file).toBe(powershell);
    expect(moduleKeys(options?.env)).toEqual([]);
    expect(options?.env?.['DRASHTI_WIFI_ACL_DIR']).toBe('placeholder-folder');
    expect(options?.env?.['DRASHTI_WIFI_ACL_FILE']).toBe('placeholder-file');
    expect(values(options?.env, 'SystemRoot')).toEqual([root]);
  });
});
