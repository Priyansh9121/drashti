import { readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { setTimeout as later } from 'node:timers/promises';

/*
 * macOS's own crash report of a Drashti whose main process died on a signal, said in one CRASH-IPS line (the lead's (i)
 * of 17 Dec 2026). alpha.29's CI Mac saw Main die on SIGBUS (appearance:351 Seasonal, twice) and SIGSEGV as it quit
 * (deck-native-outputs:385), new since alpha.28 (0 in 33k test runs of alpha.27 and alpha.28), with no stack anywhere:
 * the run's files are not read. macOS writes each crash's report (an .ips: a JSON head line, then the report's JSON)
 * to ~/Library/Logs/DiagnosticReports a moment after the death; its crashed thread's frames, image and offset, say where.
 * Log only: nothing here throws, nothing fails by it (tests/e2e/helpers/helpers.ts asks only on a Mac, for a death unasked).
 */

/** The crashed thread's frames said, from its top. */
export const CRASH_IPS_FRAMES = 25;
/** How long a death's report is waited for (ms): macOS writes it a moment after. */
export const CRASH_IPS_WAIT_MS = 8_000;
/** How often the folder is looked at while waiting (ms). */
const LOOK_EVERY_MS = 250;
/** Where macOS writes a person's own processes' crash reports. */
export const DIAGNOSTIC_REPORTS = join(homedir(), 'Library', 'Logs', 'DiagnosticReports');
/** A report of Drashti's main process: Electron's (as the tests start it) or Drashti's, never a helper's. */
const MAIN_REPORT = /^(?:Electron|Drashti)(?! Helper)[^/\\]*\.ips$/iu;

const firstLine = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).split('\n')[0] ?? '';

interface Frame {
  imageOffset?: number;
  imageIndex?: number;
  symbol?: string;
  symbolLocation?: number;
}
interface Thread {
  triggered?: boolean;
  name?: string;
  queue?: string;
  frames?: Frame[];
}
interface Report {
  pid?: number;
  procName?: string;
  exception?: { type?: string; signal?: string; subtype?: string; codes?: string };
  termination?: { indicator?: string };
  faultingThread?: number;
  threads?: Thread[];
  usedImages?: { name?: string; path?: string }[];
}

/** The report's own JSON (after its head line). */
function reportOf(text: string): Report {
  const body = text.slice(text.indexOf('\n') + 1);
  const report = JSON.parse(body) as unknown;
  if (typeof report !== 'object' || report === null || Array.isArray(report)) throw new Error('no report');
  return report;
}

/** The address a bad access was at: its subtype's ("... at 0x..."), else its codes' second. */
function addressOf(exception: Report['exception']): string | null {
  const said = /\bat (0x[0-9a-f]+)/iu.exec(exception?.subtype ?? '')?.[1];
  if (said) return said;
  if (exception?.type !== 'EXC_BAD_ACCESS') return null;
  return exception.codes?.split(',')[1]?.trim() ?? null;
}

/** One CRASH-IPS line from an .ips report's text, `file` its name. Never throws: a report it cannot read is said so. */
export function crashIpsLine(text: string, file: string): string {
  try {
    const report = reportOf(text);
    const threads = Array.isArray(report.threads) ? report.threads : [];
    const named = report.faultingThread;
    const index =
      typeof named === 'number' && threads[named]
        ? named
        : Math.max(
            0,
            threads.findIndex((t) => t.triggered === true),
          );
    const thread = threads[index];
    const images = Array.isArray(report.usedImages) ? report.usedImages : [];
    const frames = Array.isArray(thread?.frames) ? thread.frames : [];
    const said = frames.slice(0, CRASH_IPS_FRAMES).map((frame) => {
      const image = frame.imageIndex === undefined ? undefined : images[frame.imageIndex];
      const name = image?.name ?? (image?.path ? basename(image.path) : '?');
      const symbol =
        frame.symbol === undefined ? '' : ` ${frame.symbol}+${String(frame.symbolLocation ?? 0)}`;
      return `${name}+${String(frame.imageOffset ?? '?')}${symbol}`;
    });
    return `CRASH-IPS ${JSON.stringify({
      file,
      pid: report.pid ?? null,
      process: report.procName ?? null,
      exception: report.exception?.type ?? null,
      signal: report.exception?.signal ?? null,
      subtype: report.exception?.subtype ?? null,
      address: addressOf(report.exception),
      termination: report.termination?.indicator ?? null,
      thread: thread ? index : null,
      threadName: thread?.name ?? null,
      queue: thread?.queue ?? null,
      frames: said,
      ...(frames.length > CRASH_IPS_FRAMES ? { moreFrames: frames.length - CRASH_IPS_FRAMES } : {}),
    })}`;
  } catch (error) {
    return `CRASH-IPS ${JSON.stringify({ file, unreadable: firstLine(error) })}`;
  }
}

/** A report's pid, or null where it cannot be read (yet). */
function pidOf(path: string): number | null {
  try {
    const pid = reportOf(readFileSync(path, 'utf8')).pid;
    return typeof pid === 'number' ? pid : null;
  } catch {
    return null;
  }
}

/**
 * The newest report of Drashti's main process in `dir` written since `since` (ms): `pid`'s own first, where it is
 * given and one is there; null when there is none (or no folder).
 */
export function newestCrashIps(dir: string, since: number, pid?: number): string | null {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return null;
  }
  const reports = names
    .filter((name) => MAIN_REPORT.test(name))
    .map((name) => {
      const path = join(dir, name);
      try {
        return { path, at: statSync(path).mtimeMs };
      } catch {
        return null;
      }
    })
    .filter((r): r is { path: string; at: number } => r !== null && r.at >= since)
    .sort((a, b) => b.at - a.at);
  const own = pid === undefined ? undefined : reports.find((r) => pidOf(r.path) === pid);
  return (own ?? reports[0])?.path ?? null;
}

/**
 * Waits up to `waitMs` for the report of a Drashti that died (started at `since`, its main process `pid`), and says one
 * line: CRASH-IPS and the report's (crashIpsLine), or CRASH-IPS none. Never throws.
 */
export async function sayCrashIps({
  since,
  pid,
  dir = DIAGNOSTIC_REPORTS,
  waitMs = CRASH_IPS_WAIT_MS,
  say = (line: string) => {
    console.log(line);
  },
}: {
  since: number;
  pid?: number;
  dir?: string;
  waitMs?: number;
  say?: (line: string) => void;
}): Promise<void> {
  try {
    const until = Date.now() + waitMs;
    for (;;) {
      const path = newestCrashIps(dir, since, pid);
      if (path !== null) {
        const line = crashIpsLine(readFileSync(path, 'utf8'), basename(path));
        // A report still being written reads as unreadable: looked at again while the wait lasts.
        if (!line.includes('"unreadable"') || Date.now() >= until) {
          say(line);
          return;
        }
      }
      const left = until - Date.now();
      if (left <= 0) break;
      // macOS writes the report a moment after the death: its folder looked at again (a file, not a condition a
      // test's poll can watch: this runs as Drashti exits, in a test or not).
      await later(Math.min(LOOK_EVERY_MS, left));
    }
    say(
      `CRASH-IPS none ${JSON.stringify({ waitedMs: waitMs, dir, pid: pid ?? null, since: new Date(since).toISOString() })}`,
    );
  } catch (error) {
    say(`CRASH-IPS none ${JSON.stringify({ unreadable: firstLine(error) })}`);
  }
}
