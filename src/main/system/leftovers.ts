import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { renameThroughLock, renameWhileWanted } from '../files/state-file';
import { SYSTEM_HELPERS, windowsRoot } from './helper-paths';
import { powershellEnv, powershellPath, runPowerShell } from './powershell';

/*
 * Programs Drashti starts that can outlive it (Session 31, ROB-3): a conversion's FFmpeg, yt-dlp (with the
 * Deno and FFmpeg it starts), a PowerPoint or Keynote Drashti itself started to save a deck as PDF, and a stream
 * link's FFmpeg (alpha.20, slice 8), which would receive the stream for nobody.
 * When Drashti quits they are stopped; when it is stopped dead (a crash, a power cut, a forced quit) they
 * carry on alone, an FFmpeg converting for nobody, a hidden PowerPoint holding a file.
 *
 * So each one is written down as it starts, with its process id, its start time and its program, as the
 * system itself says them, and forgotten once it ends. At the next start, before anything could start one
 * again, each written down that is still running, with that id, start time and program all the same, is
 * stopped and the log says so. A process that only has the id (the system gave it to another program since)
 * is never touched, and neither is an operator's own PowerPoint: only one Drashti started is ever written
 * down, and only until its deck is saved. One Drashti started that shows a window now is someone's, and is left as
 * it is (Session 54, C review).
 */

/**
 * 'stream-link': Show a Stream Link…'s FFmpeg (alpha.20 to alpha.25), which no build starts any more; still read, so one
 * alpha.25 left running after a crash is stopped at the first start after the update (and the file is not refused whole).
 */
export type ChildKind = 'conversion' | 'yt-dlp' | 'PowerPoint' | 'Keynote' | 'stream-link';

export interface ChildEntry {
  pid: number;
  /** When the system says it started (ms since the epoch). */
  startedAt: number;
  /** Its program, as the system says it. */
  path: string;
  what: ChildKind;
  /** It leads a process group (yt-dlp on a Mac): stopped with its group. */
  group: boolean;
  /** A part-file it was writing (a Save as MP4's, beside where it was to go): removed at the next start. */
  partFile?: string;
}

/** What the system says of a running process. */
export interface ProcessFacts {
  startedAt: number;
  path: string;
}

const entrySchema = z.object({
  pid: z.number().int().positive(),
  startedAt: z.number(),
  path: z.string().min(1).max(4096),
  what: z.enum(['conversion', 'yt-dlp', 'PowerPoint', 'Keynote', 'stream-link']),
  group: z.boolean(),
  partFile: z.string().max(4096).optional(),
});
const fileSchema = z.object({ version: z.literal(1), children: z.array(entrySchema).max(1000) });

/** The same program: the same path, letter case aside on Windows (the system's own spelling either way). */
export function samePath(a: string, b: string, platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

/** Whether a running process is the one written down: the same id, start time and program. */
export function isTheOne(
  entry: ChildEntry,
  facts: ProcessFacts | undefined,
  platform?: NodeJS.Platform,
): boolean {
  return facts?.startedAt === entry.startedAt && samePath(facts.path, entry.path, platform);
}

// ---- what the system says ------------------------------------------------------------------------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * `ps -o pid=,lstart=,comm=` (macOS and Linux, LC_ALL=C): "4704 Sat Oct 17 11:17:52 2026 /path/to/ffmpeg".
 * The start time is the computer's own local time, to the second.
 */
export function parsePs(text: string): Map<number, ProcessFacts> {
  const out = new Map<number, ProcessFacts>();
  for (const line of text.split('\n')) {
    const m = /^\s*(\d+)\s+\w{3}\s+(\w{3})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\s+(\d{4})\s+(.+?)\s*$/u.exec(
      line,
    );
    if (!m) continue;
    const month = MONTHS.indexOf(m[2] ?? '');
    if (month < 0) continue;
    const at = new Date(
      Number(m[7]),
      month,
      Number(m[3]),
      Number(m[4]),
      Number(m[5]),
      Number(m[6]),
    ).getTime();
    out.set(Number(m[1]), { startedAt: at, path: m[8] ?? '' });
  }
  return out;
}

/** Windows PowerShell's lines "pid|start (ISO, UTC)|program". */
export function parseWindows(text: string): Map<number, ProcessFacts> {
  const out = new Map<number, ProcessFacts>();
  for (const line of text.split(/\r?\n/u)) {
    const [pid = '', start = '', ...path] = line.trim().split('|');
    const at = Date.parse(start);
    const program = path.join('|');
    if (/^\d+$/u.test(pid) && Number.isFinite(at) && program !== '')
      out.set(Number(pid), { startedAt: at, path: program });
  }
  return out;
}

const run = (file: string, args: string[], env?: NodeJS.ProcessEnv) =>
  new Promise<string>((resolve) => {
    execFile(file, args, { timeout: 10_000, windowsHide: true, env }, (_error, stdout) => {
      // ps says nothing for an id no process has (and exits 1 when none of them has one).
      resolve(stdout);
    });
  });

/** What the system says of these processes (those still running). */
export async function processFacts(
  pids: readonly number[],
  platform: NodeJS.Platform = process.platform,
): Promise<Map<number, ProcessFacts>> {
  const ids = pids.filter((p) => Number.isInteger(p) && p > 0);
  if (ids.length === 0) return new Map();
  if (platform === 'win32') {
    return parseWindows((await runPowerShell(windowsScript(ids), {}, 20_000)) ?? '');
  }
  const facts = parsePs(
    await run(SYSTEM_HELPERS.ps, ['-o', 'pid=,lstart=,comm=', '-p', ids.join(',')], {
      ...process.env,
      LC_ALL: 'C',
      LANG: 'C',
    }),
  );
  // Linux's comm is only the short name: its program is /proc/<pid>/exe.
  if (platform === 'linux')
    for (const [pid, f] of facts)
      try {
        facts.set(pid, { ...f, path: readlinkSync(`/proc/${String(pid)}/exe`) });
      } catch {
        facts.delete(pid);
      }
  return facts;
}

/** The Windows PowerShell script that says these processes' ids, start times (UTC) and programs. */
const windowsScript = (ids: readonly number[]) =>
  `Get-CimInstance Win32_Process -Filter "${ids.map((p) => `ProcessId=${String(p)}`).join(' OR ')}" | ForEach-Object { "$($_.ProcessId)|$($_.CreationDate.ToUniversalTime().ToString('o'))|$($_.ExecutablePath)" }`;

/**
 * The same, waited for (at start, after a crash only: the record is empty after a quit). A moment on a Mac;
 * a second or two on Windows, which starts PowerShell for it.
 */
export function processFactsNow(
  pids: readonly number[],
  platform: NodeJS.Platform = process.platform,
): Map<number, ProcessFacts> {
  const ids = pids.filter((p) => Number.isInteger(p) && p > 0);
  if (ids.length === 0) return new Map();
  const said = (file: string, args: string[], env: NodeJS.ProcessEnv) => {
    try {
      return execFileSync(file, args, { timeout: 20_000, windowsHide: true, env, encoding: 'utf8' });
    } catch (error) {
      // ps exits 1 when none of them is running, having said nothing.
      const out = (error as { stdout?: unknown }).stdout;
      return typeof out === 'string' ? out : '';
    }
  };
  if (platform === 'win32')
    return parseWindows(
      said(
        powershellPath(),
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', windowsScript(ids)],
        powershellEnv(),
      ),
    );
  const facts = parsePs(
    said(SYSTEM_HELPERS.ps, ['-o', 'pid=,lstart=,comm=', '-p', ids.join(',')], {
      ...process.env,
      LC_ALL: 'C',
      LANG: 'C',
    }),
  );
  if (platform === 'linux')
    for (const [pid, f] of facts)
      try {
        facts.set(pid, { ...f, path: readlinkSync(`/proc/${String(pid)}/exe`) });
      } catch {
        facts.delete(pid);
      }
  return facts;
}

/**
 * Which of these PowerPoint or Keynote processes shows a window now (Session 54, C review): someone is using it, so
 * it is never stopped, whatever of Drashti's is in it. On a Mac, one not hidden (Drashti hides the app it starts,
 * and a file opened in it or a click on it in the Dock shows it); on Windows, one with a main window (.NET's
 * MainWindowHandle: Drashti opens its copies without one). When it cannot be told, every one is taken to show one.
 */
export function showsWindowNow(
  pids: readonly number[],
  platform: NodeJS.Platform = process.platform,
): Set<number> {
  const ids = pids.filter((p) => Number.isInteger(p) && p > 0);
  if (ids.length === 0 || (platform !== 'darwin' && platform !== 'win32')) return new Set();
  let out: string | null;
  try {
    out =
      platform === 'win32'
        ? execFileSync(
            powershellPath(),
            [
              '-NoProfile',
              '-NonInteractive',
              '-ExecutionPolicy',
              'Bypass',
              '-Command',
              `@(Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | ForEach-Object { $_.Id }) -join ','`,
            ],
            { timeout: 20_000, windowsHide: true, env: powershellEnv(), encoding: 'utf8' },
          )
        : execFileSync(
            SYSTEM_HELPERS.osascript,
            [
              '-l',
              'JavaScript',
              '-e',
              `ObjC.import('AppKit'); ${JSON.stringify(ids)}.filter(function (p) { var a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(p); return !a.isNil() && !a.hidden; }).join(',')`,
            ],
            { timeout: 20_000, encoding: 'utf8' },
          );
  } catch {
    out = null;
  }
  if (out === null) return new Set(ids);
  return new Set(
    out
      .split(',')
      .map((p) => Number(p.trim()))
      .filter((p) => ids.includes(p)),
  );
}

/** Stop a process (with the processes it started, where the system allows), at once. */
export function stopProcess(entry: ChildEntry, platform: NodeJS.Platform = process.platform): void {
  if (platform === 'win32') {
    execFile(
      join(windowsRoot(), 'System32', 'taskkill.exe'),
      ['/PID', String(entry.pid), '/T', '/F'],
      { windowsHide: true },
      () => undefined,
    );
    return;
  }
  try {
    process.kill(entry.group ? -entry.pid : entry.pid, 'SIGKILL');
  } catch {
    try {
      process.kill(entry.pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
}

/** Whether a process with this number runs now. */
export const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: it is there, but not ours to signal.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
};

// ---- the record --------------------------------------------------------------------------------------

export interface LeftoversDeps {
  /** The record, in Drashti's data folder (one per data folder, as the single-instance lock is). */
  file: string;
  facts?(pids: readonly number[]): Promise<Map<number, ProcessFacts>>;
  /** The same, waited for (the start-up sweep). */
  factsNow?(pids: readonly number[]): Map<number, ProcessFacts>;
  stop?(entry: ChildEntry): void;
  alive?(pid: number): boolean;
  /** Which of these PowerPoint or Keynote processes shows a window now (the start-up sweep): never stopped. */
  showsWindow?(pids: readonly number[]): Set<number>;
  /** This Drashti's own process id: never stopped. */
  ownPid?: number;
  log(level: 'info' | 'warn', message: string): void;
}

/**
 * How long a conversion's FFmpeg has run before it is written down (alpha.33): most only read a file's header and have
 * ended by then, and asking the system about each was a PowerShell on Windows.
 */
const RUNS_ON_MS = 300;
/**
 * What starts FFmpeg on a Mac: it lowers its own priority, then becomes FFmpeg (preparation-launch.ts). Written down as
 * this, it was not known again at the next start, and FFmpeg went on for nobody.
 */
const LAUNCHER = /\/(?:ba|da|z)?sh$/u;
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** How long Windows is left before it is asked about a program just started. */
const ASK_AFTER_MS = 1000;

export class Leftovers {
  /** Those going, by id, each start its own: one that ends before the system has answered is never written down late. */
  private readonly going = new Map<number, object>();
  /** The next question, still open to more (Windows). */
  private asking: { pids: Set<number>; said: Promise<Map<number, ProcessFacts>> } | null = null;
  /** The record, once read: the disk's follows it a moment later. */
  private children: ChildEntry[] | null = null;
  private unsaved = false;
  private saving: Promise<void> | null = null;
  private quits = false;

  constructor(private readonly deps: LeftoversDeps) {}

  private read(): ChildEntry[] {
    return (this.children ??= this.fromDisk());
  }

  private fromDisk(): ChildEntry[] {
    try {
      if (!existsSync(this.deps.file)) return [];
      const parsed = fileSchema.safeParse(JSON.parse(readFileSync(this.deps.file, 'utf8')));
      return parsed.success ? parsed.data.children : [];
    } catch {
      return [];
    }
  }

  /**
   * On the disk before the move: a power cut leaves the old file or the whole new one (pairsafe27 S5b). Off Main's
   * thread (alpha.33): a conversion ends as a show goes up, and its first slide waited for the disk. One save at a time,
   * the newest record last; as Drashti quits it is saved there and then (quitting).
   */
  private write(children: ChildEntry[]): Promise<void> {
    this.children = children;
    this.unsaved = true;
    if (this.quits) this.writeNow();
    else this.saving ??= this.save();
    return this.saving ?? Promise.resolve();
  }

  private async save(): Promise<void> {
    const tmp = `${this.deps.file}.tmp`;
    const goesOn = () => !this.quits;
    while (this.unsaved && goesOn()) {
      this.unsaved = false;
      try {
        await writeFile(tmp, this.text(), { mode: 0o600, flush: true });
        // Quitting meanwhile: the record saved since is the newer. Moved on this thread, so never under way as that is saved.
        await renameWhileWanted(tmp, this.deps.file, goesOn);
      } catch (error) {
        this.notKept(error);
      }
    }
    this.saving = null;
  }

  private writeNow(): void {
    this.unsaved = false;
    try {
      // Beside a save still under way, never in its file.
      const tmp = `${this.deps.file}.quitting`;
      writeFileSync(tmp, this.text(), { mode: 0o600, flush: true });
      renameThroughLock(tmp, this.deps.file);
    } catch (error) {
      this.notKept(error);
    }
  }

  private text(): string {
    return JSON.stringify({ version: 1, children: this.children ?? [] });
  }

  private notKept(error: unknown): void {
    this.deps.log('warn', `The list of programs Drashti started could not be kept: ${String(error)}`);
  }

  /** Drashti quits: what is not on the disk yet is saved now, and so is each change after it. */
  quitting(): void {
    this.quits = true;
    if (this.unsaved || this.saving) this.writeNow();
  }

  /** The saves under way, done (tests). */
  async settled(): Promise<void> {
    await this.saving;
  }

  /** The record as it is (tests). */
  entries(): ChildEntry[] {
    return this.read();
  }

  /**
   * A program Drashti just started: written down once the system says when it started and what it is
   * (a moment later, a conversion once it runs on; nothing if it ended meanwhile).
   */
  async started(
    pid: number | undefined,
    what: ChildKind,
    options: { group?: boolean; partFile?: string } = {},
  ): Promise<void> {
    if (pid === undefined || !Number.isInteger(pid) || pid <= 0) return;
    const start = {};
    this.going.set(pid, start);
    const ended = () => this.going.get(pid) !== start;
    let facts: ProcessFacts | undefined;
    do {
      if (what === 'conversion') await delay(RUNS_ON_MS);
      if (ended()) return;
      facts = (await this.look(pid)).get(pid);
      if (!facts || ended()) return;
    } while (what === 'conversion' && LAUNCHER.test(facts.path));
    const entry: ChildEntry = {
      pid,
      startedAt: facts.startedAt,
      path: facts.path,
      what,
      group: options.group ?? false,
      ...(options.partFile ? { partFile: options.partFile } : {}),
    };
    await this.write([...this.read().filter((e) => e.pid !== pid), entry]);
  }

  /**
   * What the system says of it. Windows starts a PowerShell for each question, a second of a small PC's processor, and a
   * conversion starts an FFmpeg for its look at the file and for each part (alpha.33): those begun within ASK_AFTER_MS are
   * asked about together, and one that has ended meanwhile not at all.
   */
  private look(pid: number): Promise<Map<number, ProcessFacts>> {
    const facts = (pids: readonly number[]) => (this.deps.facts ?? processFacts)(pids);
    if (process.platform !== 'win32') return facts([pid]);
    if (!this.asking) {
      const pids = new Set<number>();
      const said = delay(ASK_AFTER_MS).then(() => {
        this.asking = null;
        const running = [...pids].filter((p) => this.going.has(p));
        return running.length > 0 ? facts(running) : new Map<number, ProcessFacts>();
      });
      this.asking = { pids, said };
    }
    this.asking.pids.add(pid);
    return this.asking.said;
  }

  /** It ended (or was stopped by Drashti): forgotten. */
  forget(pid: number | null | undefined): void {
    if (pid === null || pid === undefined) return;
    this.going.delete(pid);
    const children = this.read();
    if (children.some((e) => e.pid === pid)) void this.write(children.filter((e) => e.pid !== pid));
  }

  /**
   * At start, before anything could start one again: stop each program the last run left running, the
   * very one written down (id, start time and program), and say so; remove the part-files they were
   * writing; then start the record afresh. Asks the system nothing when the record is empty (after a
   * quit, it is). Waited for: the services that clear their part-files start after it.
   */
  stopLeft(): number {
    const children = this.read();
    if (children.length === 0) return 0;
    const facts = (this.deps.factsNow ?? processFactsNow)(children.map((e) => e.pid));
    const own = this.deps.ownPid ?? process.pid;
    const left = children.filter((e) => e.pid !== own && isTheOne(e, facts.get(e.pid)));
    // A PowerPoint or Keynote that shows a window is someone's now (Session 54, C review): left as it is.
    const apps = left.filter((e) => e.what === 'PowerPoint' || e.what === 'Keynote').map((e) => e.pid);
    const shown = apps.length > 0 ? (this.deps.showsWindow ?? showsWindowNow)(apps) : new Set<number>();
    for (const entry of left)
      if (shown.has(entry.pid))
        this.deps.log(
          'warn',
          `Left ${entry.what}, left running by the last run, as it was: it shows a window, so someone is using it (process ${String(entry.pid)})`,
        );
    const stopping = left.filter((e) => !shown.has(e.pid));
    for (const entry of stopping) {
      (this.deps.stop ?? stopProcess)(entry);
      this.deps.log(
        'warn',
        `Stopped ${entry.what === 'conversion' ? 'a conversion' : entry.what} left running by the last run (process ${String(entry.pid)})`,
      );
    }
    // Gone before the services that use their files start (Windows lets a file go only once its process has).
    const isAlive = (pid: number) => (this.deps.alive ? this.deps.alive(pid) : alive(pid));
    for (let i = 0; i < 50 && stopping.some((e) => isAlive(e.pid)); i++) pause(100);
    for (const entry of children)
      if (entry.partFile && existsSync(entry.partFile)) {
        try {
          rmSync(entry.partFile, { force: true });
          this.deps.log('info', 'Removed a part-file left by the last run');
        } catch {
          // Still held: the next start tries again only if it is written down again.
        }
      }
    this.children = [];
    this.writeNow();
    return stopping.length;
  }
}

/** Wait this long, here and now (the start-up sweep only). */
function pause(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** The record's file in a data folder. */
export const leftoversFile = (userData: string) => join(userData, 'started-programs.json');
