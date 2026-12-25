import { type ChildProcess, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  convertToPdf,
  deckOnWindows,
  POWERPOINT_WINDOWS_BAKE_SCRIPT,
  POWERPOINT_WINDOWS_SCRIPT,
  POWERPOINT_WINDOWS_SHOWN_SCRIPT,
  type PowerShellRunner,
  type Ran,
} from '../decks/deck-converters';

/*
 * alpha.28 security review (W2, 11 Dec 2026): a PowerPoint Drashti started that did not finish is stopped by its
 * process id, written down when it started. By then that id can be another program's: the PowerPoint quit (its
 * script's finally, a crash) and Windows gave the id to the next process, an operator's unsaved document, say.
 * Such a process is never stopped, as leftovers.ts never stops one that has only the id: the script that tells
 * which of them show a window also tells, on a line of its own after "gone:", which are no PowerPoint now.
 */

const dir = mkdtempSync(join(tmpdir(), 'drashti-stuck-powerpoint-'));
const standIns: ChildProcess[] = [];
afterAll(() => {
  for (const child of standIns) child.kill('SIGKILL');
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** A process that waits: a stuck PowerPoint, or the program that has a quit PowerPoint's id now. */
function standIn(): { pid: number; ended: (ms?: number) => Promise<boolean> } {
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], {
    stdio: 'ignore',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  });
  standIns.push(child);
  let gone = false;
  child.on('exit', () => {
    gone = true;
  });
  return {
    pid: child.pid ?? 0,
    ended: async (ms = 5000) => {
      for (let waited = 0; !gone && waited < ms; waited += 50) await new Promise((r) => setTimeout(r, 50));
      return gone;
    },
  };
}

const ran = (over: Partial<Ran> = {}): Promise<Ran> =>
  Promise.resolve({ code: 0, stdout: '', stderr: '', timedOut: false, aborted: false, ...over });

function named(args: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i + 1 < args.length; i += 2) out[(args[i] ?? '').replace(/^-/u, '')] = args[i + 1] ?? '';
  return out;
}

/** PowerShell as a stuck `script` leaves it, `ids` written down; of them none shows a window and `gone` are no PowerPoint now. */
function stuck(script: string, ids: number[], gone: number[]): PowerShellRunner {
  return (file, args) => {
    const text = readFileSync(file, 'utf8');
    const a = named(args);
    if (text === script) {
      writeFileSync(a['Started'] ?? '', ids.join(','));
      return ran({ code: null, timedOut: true });
    }
    if (text === POWERPOINT_WINDOWS_SHOWN_SCRIPT) return ran({ stdout: `\r\ngone:${gone.join(',')}\r\n` });
    return ran();
  };
}

const deck = join(dir, 'Placeholder stuck deck.pptx');
writeFileSync(deck, 'placeholder deck bytes');

describe('a stuck PowerPoint’s id that another program has now is never stopped (alpha.28 security review)', () => {
  it('the script tells which ids are no PowerPoint now, or not running, on a line of their own', () => {
    expect(POWERPOINT_WINDOWS_SHOWN_SCRIPT).toContain(
      "if (-not $p -or $p.ProcessName -ne 'POWERPNT') { $gone += [int]$id }",
    );
    expect(POWERPOINT_WINDOWS_SHOWN_SCRIPT).toContain("Write-Output ('gone:' + ($gone -join ','))");
    // Those showing a window stay on the first line, as before.
    expect(POWERPOINT_WINDOWS_SHOWN_SCRIPT.indexOf("Write-Output ($shown -join ',')")).toBeLessThan(
      POWERPOINT_WINDOWS_SHOWN_SCRIPT.indexOf("Write-Output ('gone:'"),
    );
  });

  it('saving as PDF: the stuck PowerPoint is stopped; the other program is not, nor said to be left open', async () => {
    const work = mkdtempSync(join(dir, 'work-'));
    const powerPoint = standIn();
    const other = standIn();
    const r = await convertToPdf('powerpoint', deck, work, {
      platform: 'win32',
      runPowerShell: stuck(POWERPOINT_WINDOWS_SCRIPT, [powerPoint.pid, other.pid], [other.pid]),
    });
    expect(await powerPoint.ended()).toBe(true);
    expect(await other.ended(300)).toBe(false);
    expect(r).toMatchObject({ ok: false, reason: 'it stopped answering' });
    expect(r.ok ? '' : r.message).not.toContain('left it open');
  });

  it('making a movie: the same, and neither is Drashti’s own any more', async () => {
    const work = mkdtempSync(join(dir, 'work-'));
    const powerPoint = standIn();
    const other = standIn();
    const ended: number[] = [];
    const log: string[] = [];
    const r = await deckOnWindows({ input: deck, movie: join(work, 'movie.mp4') }, work, {
      runPowerShell: stuck(POWERPOINT_WINDOWS_BAKE_SCRIPT, [powerPoint.pid, other.pid], [other.pid]),
      ended: (pid) => ended.push(pid),
      log: (line) => log.push(line),
    });
    expect(await powerPoint.ended()).toBe(true);
    expect(await other.ended(300)).toBe(false);
    expect(r).toMatchObject({ ok: false, reason: 'it stopped answering' });
    expect(r.ok ? '' : r.message).not.toContain('left it open');
    expect(ended.sort()).toEqual([powerPoint.pid, other.pid].sort());
    expect(log).toContain(
      `PowerPoint: quit already, so not stopped: its id may be another program’s now (${String(other.pid)})`,
    );
  });
});
