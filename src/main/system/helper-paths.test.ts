import type * as ChildProcess from 'node:child_process';
import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, win32 } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computerId, type RunFile } from '../access/identity';
import { CONVERT_LIMITS, deckOnWindows, findConverters, withMacSession } from '../import/deck-converters';
import { macProgress } from '../import/deck/progress';
import { killTree, toolEnv, toolFolders } from '../links/youtube-tools';
import { localName } from '../network/local-name';
import { ffmpegCpuSeconds } from '../stream/perf-stream';
import { signedWithDeveloperId, windowsSignatures } from '../update/installer';
import { processFacts, processFactsNow, showsWindowNow, stopProcess } from './leftovers';
import { windowsRoot } from './helper-paths';
import { runPowerShell } from './powershell';

/*
 * The system's own helpers are started by their full path, never by a bare name looked up in PATH or the folder
 * Drashti was started from (sec27c SHOULD-3): reg.exe for whether PowerPoint is there, scutil for this Mac's local
 * name, codesign for whether this Mac app is signed. Each row starts the helper as Drashti does, with the system's
 * process starts seen by the test (nothing is run), and asks which file it named.
 */

vi.mock('node:child_process', async (original) => {
  const real = await original<typeof ChildProcess>();
  return { ...real, spawn: vi.fn(), spawnSync: vi.fn(), execFile: vi.fn(), execFileSync: vi.fn() };
});

afterEach(() => {
  vi.mocked(spawn).mockReset();
  vi.mocked(spawnSync).mockReset();
  vi.mocked(execFile).mockReset();
  vi.mocked(execFileSync).mockReset();
  vi.unstubAllEnvs();
});

/** The file a start named (its first argument). */
const started = (mock: { mock: { calls: unknown[][] } }) => mock.mock.calls.map((call) => call[0]);

/** A started program that has ended, having said `stdout` (as a run() reads it: its exit, then its output closed). */
function answered(stdout: string): ChildProcess.ChildProcess {
  const child = Object.assign(new EventEmitter(), {
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
    kill: () => true,
  });
  setImmediate(() => {
    child.stdout.emit('data', Buffer.from(stdout));
    child.emit('exit', 0);
    child.emit('close', 0);
  });
  return child as unknown as ChildProcess.ChildProcess;
}
const ended = () => answered('');

describe('the system’s helpers, by their full path (sec27c SHOULD-3)', () => {
  it('asks Windows’ own reg.exe whether PowerPoint is there, wherever Windows is (lead review NIT-A2)', async () => {
    vi.stubEnv('SystemRoot', 'D:\\Win');
    vi.mocked(spawn).mockImplementation(() => {
      const child = new EventEmitter();
      setImmediate(() => child.emit('exit', 0));
      return child as ChildProcess.ChildProcess;
    });
    expect(await findConverters('win32')).toEqual({ keynote: false, powerpoint: true });
    expect(started(vi.mocked(spawn)), 'reg.exe by its full path').toEqual(['D:\\Win\\System32\\reg.exe']);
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

/*
 * The rest of the sweep (lead review SHOULD-A1, NIT-A1): every other helper started on a Mac or Linux, by where the
 * system keeps it, and Windows' own folder taken from SystemRoot only when that is a full path on a drive. An empty or
 * relative SystemRoot would name a file in the folder Drashti was started from, and a share's is another computer's:
 * C:\Windows is asked instead. Nothing is run.
 */
describe('every helper by its full path, and Windows’ own folder only when it is one (sec27c SHOULD-3, lead review)', () => {
  /** What each Windows start names, with SystemRoot as given. */
  async function windowsStarts(root: string) {
    vi.stubEnv('SystemRoot', root);
    vi.mocked(spawn).mockImplementation(ended);
    vi.mocked(spawnSync).mockReturnValue({ status: 0 } as ReturnType<typeof spawnSync>);
    const ran: string[] = [];
    const run: RunFile = (file) => {
      ran.push(file);
      return Promise.resolve('    MachineGuid    REG_SZ    placeholder-guid');
    };
    await findConverters('win32');
    await computerId({
      platform: 'win32',
      packaged: true,
      switches: () => undefined,
      run,
      systemRoot: root,
    });
    killTree(4321, 'win32');
    stopProcess({ pid: 4321, startedAt: 0, path: 'placeholder', what: 'conversion', group: false }, 'win32');
    const taskkill = [...started(vi.mocked(spawnSync)), ...started(vi.mocked(execFile))];
    // Windows PowerShell as system/powershell.ts starts it: execFile is seen, nothing is run, no answer comes.
    vi.mocked(execFile).mockClear();
    void runPowerShell('placeholder');
    const reg = started(vi.mocked(spawn));
    const powershell = started(vi.mocked(execFile));
    // Windows PowerShell for an update's signature (installer.ts) and for PowerPoint's deck work (deck-converters.ts),
    // reviewer27's S3 NIT-1: nothing is run, and the deck is a placeholder in a folder of its own.
    vi.mocked(execFile).mockClear();
    vi.mocked(spawnSync).mockClear();
    vi.mocked(spawn).mockClear();
    void windowsSignatures.read('placeholder-update.exe');
    windowsSignatures.readSync('placeholder-update.exe');
    const signature = [...started(vi.mocked(execFile)), ...started(vi.mocked(spawnSync))];
    const work = mkdtempSync(join(tmpdir(), 'drashti-helper-paths-'));
    try {
      writeFileSync(join(work, 'placeholder.pptx'), 'placeholder deck');
      await deckOnWindows({ input: join(work, 'placeholder.pptx') }, work);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
    return {
      reg,
      machineGuid: ran,
      taskkill,
      powershell,
      signature,
      deck: started(vi.mocked(spawn)),
      toolPath: toolEnv(toolFolders('/placeholder-work'), 'win32', { SystemRoot: root })['PATH'],
    };
  }
  /** The same, from Windows' own folder `root`. */
  const from = (root: string) => ({
    reg: [win32.join(root, 'System32', 'reg.exe')],
    machineGuid: [win32.join(root, 'System32', 'reg.exe')],
    taskkill: [join(root, 'System32', 'taskkill.exe'), join(root, 'System32', 'taskkill.exe')],
    powershell: [join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')],
    signature: [
      join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ],
    deck: [join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')],
    toolPath: [join(root, 'System32'), root, join(root, 'System32', 'Wbem')].join(';'),
  });

  it('takes Windows’ own folder from SystemRoot when it is a full path on a drive (D:\\Win)', async () => {
    expect(await windowsStarts('D:\\Win')).toEqual(from('D:\\Win'));
  });

  it.each([
    ['empty', ''],
    ['relative to the folder Drashti was started from', 'Windows'],
    ['relative, from that folder', '.\\Windows'],
    ['a share on another computer', '\\\\placeholder-host\\share\\Windows'],
  ])('never takes a SystemRoot that is %s: C:\\Windows instead', async (_what, root) => {
    expect(await windowsStarts(root)).toEqual(from('C:\\Windows'));
  });

  it('on a Mac or Linux, where only the tests start Windows’ helpers, takes a full path of that computer’s too (their stand-in Windows folder); on Windows, never one without its drive', () => {
    // A computer whose own paths use / (a Mac, Linux): wifi-windows-acl.test.ts and the Wi-Fi store's rows.
    expect(windowsRoot('/placeholder/Windows', '/')).toBe('/placeholder/Windows');
    expect(windowsRoot('D:\\Win', '/')).toBe('D:\\Win');
    expect(windowsRoot('placeholder/Windows', '/')).toBe('C:\\Windows');
    expect(windowsRoot(undefined, '/')).toBe('C:\\Windows');
    // Windows itself: a path from the root of whichever drive is current, either way it is written.
    expect(windowsRoot('/placeholder/Windows', '\\')).toBe('C:\\Windows');
    expect(windowsRoot('\\placeholder\\Windows', '\\')).toBe('C:\\Windows');
    expect(windowsRoot('D:\\Win', '\\')).toBe('D:\\Win');
  });

  /** The leftovers' looks, each answered with nothing (no such process). */
  function leftoversAnswer() {
    vi.mocked(execFile).mockImplementation(((...args: unknown[]) => {
      (args.at(-1) as (error: null, stdout: string) => void)(null, '');
      return new EventEmitter();
    }) as unknown as typeof execFile);
    vi.mocked(execFileSync).mockReturnValue('');
  }

  it('asks the system’s own ps what is still running, on a Mac and on Linux (leftovers, at the next start)', async () => {
    leftoversAnswer();
    await processFacts([4321], 'darwin');
    await processFacts([4321], 'linux');
    expect(started(vi.mocked(execFile))).toEqual(['/bin/ps', '/bin/ps']);
  });

  it('asks the system’s own ps what is still running, at once, on a Mac and on Linux (leftovers, at quit)', () => {
    leftoversAnswer();
    processFactsNow([4321], 'darwin');
    processFactsNow([4321], 'linux');
    expect(started(vi.mocked(execFileSync))).toEqual(['/bin/ps', '/bin/ps']);
  });

  it('asks the Mac’s own osascript which of its PowerPoint or Keynote processes shows a window', () => {
    leftoversAnswer();
    showsWindowNow([4321], 'darwin');
    expect(started(vi.mocked(execFileSync))).toEqual(['/usr/bin/osascript']);
  });

  /**
   * A Keynote session on a Mac (withMacSession) with Keynote not running, every helper stood in by what it is asked:
   * Drashti starts Keynote, it answers, the session hides it, and Keynote quits when asked. Each start, as made.
   */
  async function macSessionStarts(): Promise<[string, string[]][]> {
    let running = false;
    vi.mocked(spawn).mockImplementation(((_file: string, args: string[]) => {
      const script = args.join('\n');
      if (args[0] === '-x') return answered(running ? '4321\n' : '');
      if (args[0] === 'front') return answered('ASN:0x0-0x1001:\n');
      if (args[0] === 'info') return answered('"CFBundleIdentifier"="com.example.placeholder" "pid"=7');
      if (args[0] === '-g') running = true;
      if (script.includes('quit saving no')) {
        running = false;
        return answered('0');
      }
      if (script.includes('to return version')) return answered('Placeholder version');
      return ended();
    }) as unknown as typeof spawn);
    await withMacSession('keynote', 'Placeholder.key', tmpdir(), CONVERT_LIMITS, {}, async (session) => {
      await session.hide();
      return 'placeholder';
    });
    return vi.mocked(spawn).mock.calls.map(([file, args]) => [file, [...(args as string[])]]);
  }

  it.each([
    ['pgrep, for Keynote’s processes', '/usr/bin/pgrep', (args: string[]) => args[0] === '-x'],
    ['lsappinfo, for the app in front', '/usr/bin/lsappinfo', (args: string[]) => args[0] === 'front'],
    ['lsappinfo, for that app’s id', '/usr/bin/lsappinfo', (args: string[]) => args[0] === 'info'],
    ['osascript, for each AppleScript', '/usr/bin/osascript', (args: string[]) => args[0] === '-e'],
    ['osascript, to hide Keynote', '/usr/bin/osascript', (args: string[]) => args[1] === 'JavaScript'],
    ['open, to start Keynote', '/usr/bin/open', (args: string[]) => args[0] === '-g'],
  ])('starts %s by its full path (deck-converters.ts)', async (_site, file, isSite) => {
    const starts = (await macSessionStarts()).filter(([, args]) => isSite(args));
    expect(starts.length, 'started').toBeGreaterThan(0);
    expect([...new Set(starts.map(([started]) => started))]).toEqual([file]);
  });

  it('asks the Mac’s own ps how far a deck’s app has got', async () => {
    vi.mocked(spawn).mockImplementation(ended);
    await macProgress([4321], '/placeholder/none.mov');
    expect(started(vi.mocked(spawn))).toEqual(['/bin/ps']);
  });

  it('asks the system’s own ps how much FFmpeg has used, on a Mac and on Linux (the hand-run performance check)', () => {
    vi.mocked(execFileSync).mockReturnValue('');
    ffmpegCpuSeconds('darwin');
    ffmpegCpuSeconds('linux');
    expect(started(vi.mocked(execFileSync))).toEqual(['/bin/ps', '/bin/ps']);
  });

  it('leaves no helper started by its bare name, and no Windows folder fallen back to by hand, in Drashti’s own code', () => {
    // The system's helpers (macOS's, Linux's and Windows', with or without .exe).
    const helpers = [
      ['pgrep', 'lsappinfo', 'osascript', 'open', 'ps', 'scutil', 'codesign', 'ioreg', 'sw_vers', 'defaults'],
      ['qlmanage', 'nice'],
      ['security', 'launchctl', 'kill', 'pkill', 'killall', 'lsof', 'sysctl', 'diskutil', 'hdiutil', 'ditto'],
      [
        'xdg-open',
        'sh',
        'bash',
        'zsh',
        'reg',
        'taskkill',
        'powershell',
        'pwsh',
        'cmd',
        'where',
        'netsh',
        'tasklist',
      ],
      ['wmic'],
    ].flat();
    const startedBare = new RegExp(
      `\\b(?:spawn|spawnSync|execFile|execFileSync|run|said)\\(\\s*'((?:${helpers.join('|')})(?:\\.exe)?)'`,
      'gu',
    );
    const main = join(__dirname, '..');
    const files = (readdirSync(main, { recursive: true }) as string[])
      .filter((f) => f.endsWith('.ts') && !/\.(?:test|test-helper|run)\.ts$/u.test(f))
      .map((f) => join(main, f));
    const bare: string[] = [];
    const byHand: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      const at = (index: number) =>
        `${relative(main, file)}:${String(text.slice(0, index).split('\n').length)}`;
      // A helper started by its bare name: PATH (or the working folder) would choose which file runs.
      for (const m of text.matchAll(startedBare)) bare.push(`${at(m.index)} ${m[1] ?? ''}`);
      // Windows' own folder named anywhere but helper-paths.ts: there, an empty or relative SystemRoot is used.
      if (!file.endsWith(join('system', 'helper-paths.ts')))
        for (const m of text.matchAll(/'C:\\\\Windows/giu)) byHand.push(at(m.index));
    }
    expect(files.length, 'the code read').toBeGreaterThan(500);
    expect(bare, 'helpers started by a bare name').toEqual([]);
    expect(byHand, 'Windows’ own folder worked out by hand').toEqual([]);
  });
});
