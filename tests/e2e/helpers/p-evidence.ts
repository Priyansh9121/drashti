import type { ElectronApplication } from '@playwright/test';
import { test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { freemem, loadavg, totalmem, uptime } from 'node:os';
import { basename, relative, sep } from 'node:path';
import { type SoundAsksValues, soundAsksValues } from '../sound/p-sound';
import { powerSettings, type WindowsRead, windowsValues } from '../screens/p-windows';

/*
 * P_EVIDENCE_V1 (alpha.27, 8 Dec 2026): when the passive observers of the held P groups print (deck-show, one-click,
 * opening, and the quit crash's dump in helpers.ts). The held groups passed in isolation and failed only late in a long
 * Mac part of a full run (C/work/evening8-triage.md, (c)), so they print in a full run as well as on a selection naming
 * them: on CI only, and only for the test that asks (each asks from inside its own test). Never a verdict: nothing here
 * throws into a test or changes what it checks.
 */

/** The running test's own file (from the repository's root, as SPECS names one) and its line; null outside a test. */
function ownTest(): { file: string; line: number } | null {
  try {
    const info = test.info();
    return { file: relative(process.cwd(), info.file).split(sep).join('/'), line: info.line };
  } catch {
    return null;
  }
}

/**
 * Whether the running test prints its P_EVIDENCE_V1 lines: on CI, in a full run (no SPECS), or on a selection naming
 * this test by its line or its whole file. `fullRunFiles`, for a caller every test passes through (the quit in
 * helpers.ts): in a full run, only a test of these files prints.
 */
export function pEvidenceWanted(fullRunFiles?: readonly string[]): boolean {
  try {
    if (process.env['CI'] !== 'true') return false;
    const own = ownTest();
    if (!own) return false;
    const specs = (process.env['SPECS'] ?? '').split(/\s+/u).filter((s) => s !== '');
    if (specs.length === 0) return fullRunFiles === undefined || fullRunFiles.includes(own.file);
    return specs.includes(`${own.file}:${String(own.line)}`) || specs.includes(own.file);
  } catch {
    return false;
  }
}

/**
 * The processes counted by name in the host line (the executable's own name, any case): Electron's main process and
 * its helpers (renderers, GPU, utility workers), and the helpers Drashti bundles. Counts only, never a name or a path.
 */
const COUNTED: readonly (readonly [string, RegExp])[] = [
  ['electron', /^(?:electron|drashti)$/u],
  ['electronHelpers', /^(?:electron|drashti) helper\b/u],
  ['ffmpeg', /^ffmpeg$/u],
  ['ytDlp', /^yt-dlp/u],
  ['deno', /^deno$/u],
  ['whisper', /^whisper/u],
  ['videoOut', /^drashti-video-out/u],
];

/**
 * The runner's processes, counted (`ps -A -o comm=`, a read of the runner only, with a 2 s bound); null on Windows,
 * where there is no ps, or if the read fails.
 */
function processCounts(): Record<string, number> | null {
  if (process.platform === 'win32') return null;
  const ps = spawnSync('ps', ['-A', '-o', 'comm='], {
    encoding: 'utf8',
    timeout: 2000,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (ps.status !== 0 || typeof ps.stdout !== 'string') return null;
  const counts: Record<string, number> = { all: 0 };
  for (const [key] of COUNTED) counts[key] = 0;
  for (const raw of ps.stdout.split('\n')) {
    const name = basename(raw.trim()).toLowerCase();
    if (name === '') continue;
    counts['all'] = (counts['all'] ?? 0) + 1;
    for (const [key, pattern] of COUNTED) if (pattern.test(name)) counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/**
 * The Mac's sleep settings (`pmset -g`, a read of the runner only, with a 2 s bound: p-windows.ts powerSettings);
 * null elsewhere, or if the read fails. Whether the display can sleep on a runner nobody touches (macp9).
 */
function powerRead(): ReturnType<typeof powerSettings> | null {
  if (process.platform !== 'darwin') return null;
  const pmset = spawnSync('pmset', ['-g'], { encoding: 'utf8', timeout: 2000, maxBuffer: 1024 * 1024 });
  if (pmset.status !== 0 || typeof pmset.stdout !== 'string') return null;
  return powerSettings(pmset.stdout);
}

/**
 * One P_EVIDENCE_V1 host line as a P test starts, under the same gate (pEvidenceWanted): the runner's free and total
 * memory, load, uptime, how long this Playwright worker has run, its processes counted (leftovers from earlier
 * tests show as more than none before this test's own launch), and on a Mac its sleep settings (macp9). Values only,
 * under 2 KB; every step caught, so it never throws into the test or changes what it checks.
 */
export function pHostLine(group: string, fullRunFiles?: readonly string[]): void {
  try {
    if (!pEvidenceWanted(fullRunFiles)) return;
    const mb = (bytes: number): number => Math.round(bytes / (1024 * 1024));
    const values = {
      group,
      kind: 'host',
      attempt: test.info().retry,
      freeMemMB: mb(freemem()),
      totalMemMB: mb(totalmem()),
      loadavg: loadavg().map((n) => Math.round(n * 100) / 100),
      uptimeS: Math.round(uptime()),
      workerUpS: Math.round(process.uptime()),
      procs: processCounts(),
      power: powerRead(),
    };
    let line = `P_EVIDENCE_V1 ${JSON.stringify(values)}`;
    if (Buffer.byteLength(line, 'utf8') > 2000)
      line = `P_EVIDENCE_V1 ${JSON.stringify({ group, kind: 'host', cut: true })}`;
    console.log(line);
  } catch {
    // Evidence only: nothing reaches the test.
  }
}

/**
 * One P_EVIDENCE_V1 line of values for `group`, with the attempt, under 2 KB (only its size if it would be longer);
 * every step caught, so it never throws into the test. The caller asks pEvidenceWanted first.
 */
export function pEvidencePrint(group: string, values: Record<string, unknown>): void {
  try {
    const head = { group, attempt: test.info().retry };
    let line = `P_EVIDENCE_V1 ${JSON.stringify({ ...head, ...values })}`;
    const bytes = Buffer.byteLength(line, 'utf8');
    if (bytes >= 2000) line = `P_EVIDENCE_V1 ${JSON.stringify({ ...head, incomplete: true, bytes })}`;
    console.log(line);
  } catch {
    // Evidence only: nothing reaches the test.
  }
}

/** The longest Main may take over the windows line's read (ms); past it the line says 'late'. */
const WINDOWS_READ_MS = 3000;
/** The longest one page may take to say whether it counts as seen (ms), within that. */
const PAGE_READ_MS = 800;

/**
 * One P_EVIDENCE_V1 windows line (macp9, p-windows.ts), under the same gate: whether each of Drashti's windows counts
 * as seen, `at` a named moment of the test. Main reads each window's isVisible, isFocused, isMinimized, isAlwaysOnTop,
 * background throttling and bounds, and asks its page for document.visibilityState, document.hidden and
 * document.hasFocus() (each page PAGE_READ_MS at most), with the computer's idle time and lock and its displays. The
 * one Main call of the P observers: made only once the test's own check has decided, never before a check, and
 * WINDOWS_READ_MS at most; nothing in it acts on a window or a page. Every step caught, so it never throws into the
 * test or changes what it checks.
 */
export async function pWindowsLine(
  group: string,
  app: ElectronApplication,
  at: string,
  fullRunFiles?: readonly string[],
): Promise<void> {
  try {
    if (!pEvidenceWanted(fullRunFiles)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = await Promise.race([
      app
        .evaluate(async ({ BrowserWindow, powerMonitor, screen }, pageMs): Promise<WindowsRead> => {
          // On Main's own turn first (a24-nature-hang, tests/rules/e2e-tools/e2e-main-evaluate.test.ts): each page's cap below is a
          // Node timer, never started inside the inspector's interrupt that runs this call.
          await new Promise<void>((resolve) => setImmediate(resolve));
          const tryRead = <T>(get: () => T): T | null => {
            try {
              return get();
            } catch {
              return null;
            }
          };
          const windows = await Promise.all(
            BrowserWindow.getAllWindows().map(async (w) => {
              try {
                if (w.isDestroyed() || w.webContents.isDestroyed()) return null;
                const b = w.getBounds();
                let pageTimer: ReturnType<typeof setTimeout> | undefined;
                let page: unknown[] | 'late' | 'failed';
                try {
                  const said: unknown = await Promise.race([
                    w.webContents.executeJavaScript(
                      '[document.visibilityState, document.hidden, document.hasFocus()]',
                    ),
                    new Promise<'late'>((resolve) => {
                      pageTimer = setTimeout(() => {
                        resolve('late');
                      }, pageMs);
                    }),
                  ]);
                  page = said === 'late' ? 'late' : Array.isArray(said) ? (said as unknown[]) : 'failed';
                } catch {
                  page = 'failed';
                } finally {
                  clearTimeout(pageTimer);
                }
                return {
                  url: w.webContents.getURL(),
                  visible: w.isVisible(),
                  focused: w.isFocused(),
                  minimized: w.isMinimized(),
                  onTop: w.isAlwaysOnTop(),
                  throttled: tryRead(() => w.webContents.getBackgroundThrottling()),
                  bounds: [b.x, b.y, b.width, b.height],
                  page,
                };
              } catch {
                return null;
              }
            }),
          );
          const primary = tryRead(() => {
            const d = screen.getPrimaryDisplay();
            return [
              d.bounds.x,
              d.bounds.y,
              d.bounds.width,
              d.bounds.height,
              d.workArea.x,
              d.workArea.y,
              d.workArea.width,
              d.workArea.height,
            ];
          });
          return {
            idleS: tryRead(() => powerMonitor.getSystemIdleTime()),
            idle: tryRead(() => powerMonitor.getSystemIdleState(60)),
            appFocused: tryRead(() => BrowserWindow.getFocusedWindow() !== null),
            displays: tryRead(() => screen.getAllDisplays().length),
            primary,
            windows,
          };
        }, PAGE_READ_MS)
        .catch(() => 'failed' as const),
      new Promise<'late'>((resolve) => {
        timer = setTimeout(() => {
          resolve('late');
        }, WINDOWS_READ_MS);
      }),
    ]);
    clearTimeout(timer);
    pEvidencePrint(group, {
      kind: 'windows',
      at,
      ...(typeof read === 'string' ? { read } : windowsValues(read)),
    });
  } catch {
    // Evidence only: nothing reaches the test.
  }
}

/** The longest Main may take over P10's read of the opening sound's requests (ms); past it the read is 'late'. */
const SOUND_READ_MS = 2000;

/**
 * P10 (macp9): the opening sound's requests as Main's media scheme saw them (a count Main keeps under a test switch,
 * src/main/opening/opening-sound-seen.ts; p-sound.ts), for P10's own line: whether Chromium asked Main for the file,
 * when, and how Main answered. 'none' where Main keeps no count, 'late' past SOUND_READ_MS, 'failed', or 'bad'. A
 * read of a value only, on Main's own turn, made once the poll has decided; nothing in it acts on Main. Never throws.
 */
export async function pOpeningSoundRead(
  app: ElectronApplication,
): Promise<SoundAsksValues | 'none' | 'late' | 'failed' | 'bad'> {
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = await Promise.race([
      app
        .evaluate(async () => {
          // On Main's own turn first (a24-nature-hang, tests/rules/e2e-tools/e2e-main-evaluate.test.ts).
          await new Promise<void>((resolve) => setImmediate(resolve));
          const seen = (globalThis as { drashtiTestOpeningSound?: () => unknown }).drashtiTestOpeningSound;
          return seen ? seen() : 'none';
        })
        .then((raw) => (raw === 'none' ? ('none' as const) : soundAsksValues(raw)))
        .catch(() => 'failed' as const),
      new Promise<'late'>((resolve) => {
        timer = setTimeout(() => {
          resolve('late');
        }, SOUND_READ_MS);
      }),
    ]);
    clearTimeout(timer);
    return read;
  } catch {
    return 'failed';
  }
}

/**
 * Group 1's own file (video-cue-cost:222, S5): cueReady() in video-cue-helpers.ts is shared with other files. And
 * a25-ui3-followups (O58, the lead's ruling of 17 Dec 2026): its :537 timed out in cueReady on CI's virtual Mac with no
 * word of which page had not answered.
 */
export const P1_FILES = [
  'tests/e2e/video-cue/video-cue-cost.spec.ts',
  'tests/e2e/buttons-and-movement/ui3-followups.spec.ts',
];
