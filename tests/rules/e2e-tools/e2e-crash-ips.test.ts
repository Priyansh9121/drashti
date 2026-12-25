import { mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CRASH_IPS_FRAMES,
  crashIpsLine,
  newestCrashIps,
  sayCrashIps,
} from '../../e2e/start-and-quit/crash-ips';

/*
 * The end-to-end tests' reader of macOS's own crash report (tests/e2e/start-and-quit/crash-ips.ts, CRASH-IPS): alpha.29's CI Mac saw
 * Drashti's main process die on SIGBUS (appearance:351, twice) and SIGSEGV as it quit (deck-native-outputs:385), new
 * since alpha.28, with no stack anywhere. The fixture is a placeholder report in the shape macOS writes (a JSON head
 * line, then the report's JSON), its frames made up.
 */

const FIXTURE = join(__dirname, '../../fixtures/crash-ips/Electron-sigbus.ips');
const fixture = () => readFileSync(FIXTURE, 'utf8');
const fresh = () => mkdtempSync(join(tmpdir(), 'drashti-crash-ips-'));
const lineOf = (line: string) => JSON.parse(line.replace(/^CRASH-IPS /u, '')) as Record<string, unknown>;

/** A report of `pid` in `dir`, named `name`, written at `at` (ms). */
function report(dir: string, name: string, at: number, pid = 4242): string {
  const [head = '', ...rest] = fixture().split('\n');
  const body = JSON.parse(rest.join('\n')) as Record<string, unknown>;
  const path = join(dir, name);
  writeFileSync(path, `${head}\n${JSON.stringify({ ...body, pid })}\n`);
  utimesSync(path, at / 1000, at / 1000);
  return path;
}

describe('the crash report of a Drashti that died on a signal, said in one CRASH-IPS line', () => {
  it('says the exception, its signal, the faulting address and the crashed thread’s top frames', () => {
    const line = crashIpsLine(fixture(), 'Electron-sigbus.ips');
    expect(line.startsWith('CRASH-IPS {')).toBe(true);
    const said = lineOf(line);
    expect(said).toMatchObject({
      file: 'Electron-sigbus.ips',
      pid: 4242,
      process: 'Electron',
      exception: 'EXC_BAD_ACCESS',
      signal: 'SIGBUS',
      subtype: 'KERN_PROTECTION_FAILURE at 0x0000000104a8c000',
      address: '0x0000000104a8c000',
      termination: 'Bus error: 10',
      thread: 1,
      threadName: 'ThreadPoolForegroundWorker',
    });
    const frames = said['frames'] as string[];
    // Image and offset, with its symbol where the report has one; an image with no name by its path's; none: '?'.
    expect(frames.slice(0, 5)).toEqual([
      'Electron Framework+123456 v8::internal::Heap::Scavenge()+100',
      'Electron Framework+2000',
      'libsystem_kernel.dylib+38480 __pthread_kill+8',
      'libsystem_pthread.dylib+26976',
      '?+777',
    ]);
    // The top 25 of its 30, and a word that more were left out.
    expect(frames).toHaveLength(CRASH_IPS_FRAMES);
    expect(said['moreFrames']).toBe(5);
  });

  it('takes the crashed thread by its mark when the report names no faulting thread, the address from its codes', () => {
    const [head = '', ...rest] = fixture().split('\n');
    const body = JSON.parse(rest.join('\n')) as {
      faultingThread?: number;
      exception: Record<string, unknown>;
    };
    delete body.faultingThread;
    delete body.exception['subtype'];
    const said = lineOf(crashIpsLine(`${head}\n${JSON.stringify(body)}`, 'x.ips'));
    expect(said['thread']).toBe(1);
    expect(said['address']).toBe('0x0000000104a8c000');
  });

  it('never throws: a report it cannot read is said so', () => {
    for (const text of ['', 'not json', '{"name":"Electron"}\n{ broken', '{}\n{"threads":"no"}']) {
      const line = crashIpsLine(text, 'bad.ips');
      expect(line.startsWith('CRASH-IPS {')).toBe(true);
      expect(lineOf(line)).toMatchObject({ file: 'bad.ips' });
    }
    expect(lineOf(crashIpsLine('not json', 'bad.ips'))['unreadable']).toEqual(expect.any(String));
  });

  it('finds the newest Electron or Drashti report since the launch, its own pid first, never a helper’s or an older one', () => {
    const dir = fresh();
    const launched = Date.UTC(2026, 11, 17, 1, 0, 0);
    report(dir, 'Electron-2026-12-17-005900.ips', launched - 60_000);
    report(dir, 'Electron Helper (Renderer)-2026-12-17-010100.ips', launched + 60_000);
    report(dir, 'Safari-2026-12-17-010100.ips', launched + 60_000);
    report(dir, 'Electron-2026-12-17-010030.ips', launched + 30_000, 4242);
    report(dir, 'Drashti-2026-12-17-010050.ips', launched + 50_000, 5555);
    writeFileSync(join(dir, 'Electron-2026-12-17-010100.txt'), 'not a report');
    // Its own pid's, though another Drashti's is newer.
    expect(newestCrashIps(dir, launched, 4242)).toBe(join(dir, 'Electron-2026-12-17-010030.ips'));
    // No pid known, or none of its own: the newest.
    expect(newestCrashIps(dir, launched)).toBe(join(dir, 'Drashti-2026-12-17-010050.ips'));
    expect(newestCrashIps(dir, launched, 1)).toBe(join(dir, 'Drashti-2026-12-17-010050.ips'));
    // None since the launch, or no folder at all.
    expect(newestCrashIps(dir, launched + 120_000)).toBeNull();
    expect(newestCrashIps(join(dir, 'missing'), launched)).toBeNull();
  });

  it('waits for the report macOS writes after the death, and says it once found', async () => {
    const dir = fresh();
    const said: string[] = [];
    const since = Date.now() - 1000;
    const waiting = sayCrashIps({ dir, since, pid: 4242, waitMs: 3000, say: (line) => said.push(line) });
    setTimeout(() => report(dir, 'Electron-later.ips', Date.now()), 300);
    await waiting;
    expect(said).toHaveLength(1);
    expect(lineOf(said[0] ?? '')).toMatchObject({ file: 'Electron-later.ips', signal: 'SIGBUS' });
  });

  it('says CRASH-IPS none when no report comes within its wait, and never throws', async () => {
    const said: string[] = [];
    const from = Date.now();
    await sayCrashIps({
      dir: join(fresh(), 'missing'),
      since: from,
      waitMs: 400,
      say: (line) => said.push(line),
    });
    expect(Date.now() - from).toBeGreaterThanOrEqual(400);
    expect(said).toHaveLength(1);
    expect(said[0]?.startsWith('CRASH-IPS none')).toBe(true);
  });
});
