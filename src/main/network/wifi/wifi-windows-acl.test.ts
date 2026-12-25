import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WifiCredentialStore, WIFI_PRIVATE_DIR } from './wifi-credential-store';
import { standInSecureStorage } from './wifi-secure-storage.test-helper';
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
    expect(options).toMatchObject({ windowsHide: true, timeout: 10_000, maxBuffer: 8192 });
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

/*
 * D26: the protect's PowerShell may take as long as everything else Drashti starts it for (system/powershell.ts's
 * 10 s), not 5 s: a busy Windows PC can take seconds to start it, and every remembered network then failed to save.
 * A protect that still fails, by the limit or by its own error, keeps nothing of the new details, and the user sees
 * today's error; a network remembered before stays as it was.
 */
describe('remembered Wi-Fi: the protect’s PowerShell limit (D26)', () => {
  /** What execFile answers when its limit ends a child: killed, with the signal it sent. */
  const timedOut = () =>
    Object.assign(new Error('Command failed: placeholder'), { killed: true, signal: 'SIGTERM', code: null });

  it('lets PowerShell take 6 s to start and protect, within its 10 s limit', async () => {
    vi.useFakeTimers();
    try {
      child.execFile.mockImplementation((_file, _args, options, done) => {
        const limit = (options as { timeout?: number }).timeout;
        let stop: ReturnType<typeof setTimeout> | undefined;
        const finished = setTimeout(() => {
          clearTimeout(stop);
          done(null, '');
        }, 6_000);
        if (limit)
          stop = setTimeout(() => {
            clearTimeout(finished);
            done(timedOut(), '');
          }, limit);
      });
      const outcome = protectWifiWindows('placeholder-folder').then(
        () => 'protected',
        () => 'stopped by its limit',
      );
      await vi.advanceTimersByTimeAsync(6_000);
      expect(await outcome).toBe('protected');
    } finally {
      vi.useRealTimers();
    }
  });

  describe.each([
    ['times out', timedOut],
    ['fails', () => Object.assign(new Error('Command failed: placeholder'), { code: 1 })],
  ])('a protect that %s', (_name, failure) => {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    let data = '';
    beforeEach(() => {
      data = mkdtempSync(join(tmpdir(), 'drashti-wifi-limit-'));
      Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
    });
    afterEach(() => {
      if (platform) Object.defineProperty(process, 'platform', platform);
      rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    });

    it.each([
      ['the folder', 3],
      ['the still-empty file', 4],
    ])(
      'of %s fails closed: today’s error, nothing new kept, the earlier network kept',
      async (_what, failing) => {
        let calls = 0;
        child.execFile.mockImplementation((_file, _args, _options, done) => {
          calls++;
          done(calls === failing ? failure() : null, '');
        });
        const { storage } = standInSecureStorage();
        const earlier = {
          ssid: 'Placeholder earlier Wi-Fi',
          password: 'placeholder-earlier-password',
          authentication: 'WPA' as const,
          hidden: false,
        };
        const store = new WifiCredentialStore(data, storage);
        expect(await store.save(earlier, () => null)).toEqual({ ok: true, details: earlier });
        const changed = { ...earlier, ssid: 'Placeholder new Wi-Fi', password: 'placeholder-new-password' };
        expect(await store.save(changed, () => null)).toEqual({
          ok: false,
          message:
            'The Wi-Fi details could not be read or saved privately on this computer. You can forget them and try again.',
        });
        expect(calls).toBe(failing);
        expect(readdirSync(join(data, WIFI_PRIVATE_DIR)), 'nothing new kept').toEqual(['details.json']);
        expect(await new WifiCredentialStore(data, storage).read()).toEqual({ ok: true, details: earlier });
      },
    );
  });
});
