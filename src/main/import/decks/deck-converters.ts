import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, open, readFile, rm, writeFile } from 'node:fs/promises';
import { join, win32 } from 'node:path';
import type { PictureSource } from '../../../shared/slides/pictures';
import { tidyNotes } from '../../../shared/slides/pictures';
import { type PptxDeck, type PptxSlide, readPptxDeck } from '../pictures/pictures';
import { readZipEntries, ZipError } from '../files/zip';
import { fileProblem } from '../../plain-errors';
import { cutText } from '../../../shared/words/text';
import { letGo } from '../../system/let-go';
import { readKeyDeck } from '../deck/keynote/key-deck';
import { compoundKind } from '../formats/docx';
import type { OfficeCopies } from '../deck/leftovers';
import type { DeckShow } from '../deck/powerpoint/show-setup';
import type { StepTimes } from '../work/step-times';
import { windowsRoot } from '../../system/helper-paths';

/*
 * Saving a PowerPoint or Keynote file as PDF with the app installed on this
 * computer (Session 15; made safe in Session 16, after it was first tried on
 * the dev Mac with Keynote 14.4 and PowerPoint 16.97). What that showed:
 *
 * - Both apps answer `open` before the document exists, so the document is
 *   found by the name of a copy made for the purpose (never the operator's
 *   own file, which may be open in the app with unsaved changes).
 * - Shown a damaged file, or on a first start after an update, both apps ask
 *   a question in a window behind Drashti that nobody sees, and from then on
 *   answer nothing. So every step has a time limit, and an app that Drashti
 *   started is quit (or stopped) afterwards; one the operator had open is
 *   left as it was.
 * - Started by Drashti, the app starts hidden, without reopening the
 *   operator's last documents, and quits when it is done.
 *
 * PowerPoint on Windows goes through its automation (COM) with its questions
 * turned off; that cannot be tried on the dev Mac (see docs/setup-day.md).
 */

export type Converter = 'keynote' | 'powerpoint';

/** What can save a PowerPoint or Keynote file as PDF on this computer. */
export interface Converters {
  keynote: boolean;
  powerpoint: boolean;
}

/**
 * The apps to try: PowerPoint on Windows for its own files, by COM with no window. A Mac never asks PowerPoint or
 * Keynote (alpha.28, the owner: "Never open them"): its decks come in by Drashti's own reading and macOS's Quick Look.
 */
export function convertersFor(
  source: PictureSource,
  platform: NodeJS.Platform,
  has: Converters,
): Converter[] {
  return source !== 'pdf' && source !== 'key' && platform === 'win32' && has.powerpoint ? ['powerpoint'] : [];
}

/** What to do when nothing here can save the file as PDF, said plainly. */
/**
 * alpha.28 (the owner, 10 Dec 2026: "any time ppt or pdf opens, no other apps should open"): whether a deck of this
 * kind is drawn and played by Drashti's own reading (a .pptx) or drawn by macOS's Quick Look (a .ppt or a .key) only,
 * with no PowerPoint or Keynote opened at import.
 */
export function ownReadingOnly(source: PictureSource, platform: NodeJS.Platform): boolean {
  return platform === 'darwin' && (source === 'pptx' || source === 'ppt' || source === 'key');
}

/**
 * alpha.28 (#6): whether the slides of a .pptx that Drashti's own reading cannot draw are drawn here by PowerPoint, with
 * no window, one by one (deck/powerpoint/windows-stills.ts): on Windows; a Mac draws them by Quick Look.
 */
export function powerPointPerSlide(source: PictureSource, platform: NodeJS.Platform): boolean {
  return platform === 'win32' && source === 'pptx';
}

export function noConverterMessage(source: PictureSource): string {
  return source === 'key'
    ? 'This computer has no Keynote to turn this Keynote file into pictures. On a Mac, open it in Keynote and choose File > Export To > PDF…, then import the PDF.'
    : 'This computer has no Keynote or PowerPoint to turn this file into pictures. Open it in PowerPoint (File > Save As, PDF) or Keynote (File > Export To > PDF…), then import the PDF.';
}

export const exists = (path: string) => {
  try {
    return existsSync(path);
  } catch {
    return false;
  }
};

/** Whether Windows knows PowerPoint (its automation is registered). */
function windowsHasPowerPoint(): Promise<boolean> {
  return new Promise((resolve) => {
    // Windows' own reg.exe, never one found by its name in PATH or Drashti's folder (sec27c SHOULD-3); with no console
    // window of its own, which would show and take the keys from Drashti (alpha.28: no other app's window shows).
    const reg = win32.join(windowsRoot(), 'System32', 'reg.exe');
    const child = spawn(reg, ['query', 'HKCR\\PowerPoint.Application\\CurVer'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', () => {
      resolve(false);
    });
    child.on('exit', (code) => {
      resolve(code === 0);
    });
  });
}

/**
 * PowerPoint on Windows, where its automation is registered. A Mac is never asked (alpha.28, the owner: "Never open
 * them"): its decks come in by Drashti's own reading and Quick Look, whatever apps it has.
 */
export async function findConverters(platform: NodeJS.Platform = process.platform): Promise<Converters> {
  if (platform === 'win32') return { keynote: false, powerpoint: await windowsHasPowerPoint() };
  return { keynote: false, powerpoint: false };
}

// ---- checking the file first -------------------------------------------------------------------

const PROTECTED =
  'This PowerPoint file is protected with a password. Open it in PowerPoint, take the password off (File › Info › Protect Presentation), save it, and import it again.';
/** Beside a Keynote deck's scrambled parts when it has a password: what checks it, and its hint. */
const KEY_LOCKS = ['.iwpv2', '.iwph'];
const KEY_PROTECTED =
  'This Keynote file is protected with a password. Open it in Keynote, take the password off (File › Change Password), save it, and import it again.';
const OLD_KIND =
  'This is an old PowerPoint file with a .pptx name. Open it in PowerPoint and save it as a PowerPoint Presentation (.pptx), then import that.';
/** What the unpacker says, for the log, of a file cut short and of one that is no presentation at all. */
const NOT_WHOLE = /central directory|ZIP64|\bentry\b|ends early/u;
const OLE_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

/**
 * Why the file cannot be what its name says, or null when it looks right.
 * An app shown a damaged file asks about it in a window nobody may see, so a
 * file that is plainly damaged never reaches the app. `slides` is a .pptx's
 * own slides when it could be read.
 */
export async function checkDeck(
  source: PictureSource,
  path: string,
): Promise<
  | { ok: true; slides: PptxSlide[] | null; deck: PptxDeck | null; show?: DeckShow }
  | { ok: false; message: string }
> {
  const damaged = (detail: string) => ({
    ok: false as const,
    message: `This file looks damaged (${detail}). If it opens in ${source === 'key' ? 'Keynote' : 'PowerPoint'}, save it again there (or save it as PDF) and import that.`,
  });
  /** What its reader said; a file that went away, or may not be opened, is not a damaged one (alpha.31). */
  const unread = (error: unknown) => {
    if (error instanceof Error && 'code' in error && /^E[A-Z]+$/u.test(String(error.code)))
      return { ok: false as const, message: fileProblem(error, 'read') };
    // Only words written for this are quoted: never the engine's own (a part nested too deep, a number out of range).
    // Nor the unpacker's, a plain Error with a code.
    const ours =
      error instanceof ZipError ||
      (error instanceof Error && error.constructor === Error && !('code' in error));
    if (error instanceof ZipError && NOT_WHOLE.test(error.message))
      return damaged('it is not a whole presentation');
    return damaged(ours ? error.message.replace(/\.$/u, '') : 'a part of it is not whole');
  };
  if (source === 'pptx') {
    try {
      // What each slide does is read too (Session 54, C2), for the deck shown as it was.
      const deck = await readPptxDeck(path);
      return { ok: true, slides: deck.slides, deck };
    } catch (error) {
      const kind = error instanceof ZipError ? await compoundKind(path).catch(() => null) : null;
      if (kind) return { ok: false, message: kind === 'protected' ? PROTECTED : OLD_KIND };
      return unread(error);
    }
  }
  if (source === 'ppt') {
    const head = Buffer.alloc(8);
    try {
      const handle = await open(path, 'r');
      try {
        await handle.read(head, 0, 8, 0);
      } finally {
        await handle.close();
      }
    } catch (error) {
      return unread(error);
    }
    return head.equals(OLE_SIGNATURE)
      ? { ok: true, slides: null, deck: null }
      : damaged('it is not a PowerPoint 97–2003 file');
  }
  if (source === 'key') {
    try {
      const parts = await readZipEntries(
        path,
        (name) =>
          name === 'Index/Document.iwa' ||
          name === 'index.apxl' ||
          name === 'index.apxl.gz' ||
          KEY_LOCKS.includes(name),
      );
      if (KEY_LOCKS.some((name) => parts.has(name))) return { ok: false, message: KEY_PROTECTED };
      if (parts.size === 0) return damaged('it has no Keynote document inside');
    } catch (error) {
      return unread(error);
    }
    // alpha.28 (#8): its slides, notes, videos, sounds and soundtrack as Drashti reads them itself. A document it cannot
    // read (Keynote '09's, or a newer Keynote's change) still comes in as its pictures.
    try {
      const deck = await readKeyDeck(path);
      return { ok: true, slides: deck.slides, deck, show: deck.show };
    } catch {
      return { ok: true, slides: null, deck: null };
    }
  }
  return { ok: true, slides: null, deck: null };
}

// ---- running things ----------------------------------------------------------------------------

export interface Ran {
  code: number | null;
  stdout: string;
  stderr: string;
  /** Stopped by its time limit. */
  timedOut: boolean;
  /** Stopped because the import was cancelled. */
  aborted: boolean;
}

/**
 * How long a program's words are waited for once it has exited, when something else still holds its output open (a
 * program it left running, such as a leftover soffice). Its words are read when it has exited AND its stdout and
 * stderr have ended ('close'): at its exit alone, a busy computer may have read none of them yet (a21, after x58's
 * FFmpeg readers). Everything it wrote is already there to be read once it has exited.
 */
const AFTER_EXIT_MS = 2000;

/** Run a program, giving up after `timeoutMs` or when `signal` says to stop. */
export function run(
  command: string,
  args: string[],
  timeoutMs: number,
  signal?: AbortSignal,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Ran> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({ code: null, stdout: '', stderr: '', timedOut: false, aborted: true });
      return;
    }
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], env, windowsHide: true });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let aborted = false;
    let settled = false;
    let afterExit: ReturnType<typeof setTimeout> | undefined;
    // Once it has answered, what a leftover still writes there is read and let go.
    child.stdout.on('data', (d: Buffer) => {
      if (!settled) stdout += d.toString();
    });
    child.stderr.on('data', (d: Buffer) => {
      if (!settled) stderr += d.toString();
    });
    // Past its time, or stopped: let go (asked to end, then killed 3 s later if it has not gone: robust27 R27-1),
    // so its exit settles this whatever it was stuck in.
    const timer = setTimeout(() => {
      timedOut = true;
      letGo(child);
    }, timeoutMs);
    const stop = () => {
      aborted = true;
      letGo(child);
    };
    signal?.addEventListener('abort', stop);
    const done = (code: number | null, error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(afterExit);
      signal?.removeEventListener('abort', stop);
      resolve({ code, stdout, stderr: stderr || (error?.message ?? ''), timedOut, aborted });
    };
    child.on('error', (error) => {
      done(null, error);
    });
    child.on('exit', (code) => {
      // It has finished: its time limit and a stop no longer apply, only the reading of what it wrote.
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      afterExit = setTimeout(() => {
        // After whatever the computer has read meanwhile (I/O comes before setImmediate's turn).
        setImmediate(() => {
          done(code);
        });
      }, AFTER_EXIT_MS);
    });
    // Exited, and all it wrote read.
    child.on('close', (code) => {
      done(code);
    });
  });
}

export const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', done);
  });

export const firstLine = (text: string) =>
  cutText(
    text
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l !== '') ?? '',
    300,
  );

/** Time limits; the tests make them short. */
export interface ConvertLimits {
  /** For the app to start and answer: a first start after an update is slow. */
  startMs: number;
  /**
   * For the document to open while the app answers: this, and `openPerMbMs`
   * for each MB of the file, up to `openMaxMs`. An app that answers but never
   * opens it is showing a question nobody sees (a damaged file).
   */
  openMs: number;
  openPerMbMs: number;
  openMaxMs: number;
  /** An app that has not answered for this long is asking a question nobody sees (or is stuck). */
  silentMs: number;
  /** Base time for saving a PDF or an editable Keynote export. PDFs get `perSlideMs` for each slide too. */
  saveMs: number;
  perSlideMs: number;
  /**
   * For a deck's movie (Session 54, C2): this, and `perMovieSecondMs` for each second of movie planned. PowerPoint
   * for Mac took 16 s for 88 s of movie on a quiet Mac, and 25 times as long with every core busy.
   */
  movieMs: number;
  perMovieSecondMs: number;
}

export const CONVERT_LIMITS: ConvertLimits = {
  startMs: 120_000,
  openMs: 20_000,
  openPerMbMs: 1_000,
  openMaxMs: 180_000,
  silentMs: 45_000,
  saveMs: 60_000,
  perSlideMs: 3_000,
  movieMs: 120_000,
  perMovieSecondMs: 6_000,
};

export type Converted =
  | {
      ok: true;
      pdf: string;
      /** Each slide, as the app told it (null: the file itself is read for them, or none). */
      slides: PptxSlide[] | null;
      /** The notes are for shown slides only, already in the PDF's order. */
      shownOnly: boolean;
    }
  | {
      ok: false;
      /** What to tell the operator, with what to do. */
      message: string;
      /**
       * In a few words, for a report that goes on to try another app, after the app's name (C17's review, L3): "PowerPoint
       * could not save it as PDF (it stopped answering), so Keynote did". It never names the app, nor says what to do.
       */
      reason: string;
      /** The operator cancelled the import. */
      cancelled?: boolean;
      /** macOS was told not to let Drashti control the app. */
      notAllowed?: boolean;
    };

export interface ConvertOptions {
  signal?: AbortSignal;
  platform?: NodeJS.Platform;
  limits?: ConvertLimits;
  /** The file's slides, when it is a .pptx that could be read (for the time limit). */
  slideCount?: number;
  /** Each step, for the log. */
  log?: (line: string) => void;
  /**
   * The app put a message in front of the operator while Drashti was in front:
   * Drashti's own window should have the keys back (Session 16).
   */
  refocus?: () => void;
  /**
   * Drashti started the app itself (Session 31, ROB-3): its process, written down until the deck is saved
   * (`ended`), so one left running by a crash is stopped at the next start. Never an app the operator had open.
   */
  started?: (pid: number) => void;
  ended?: (pid: number) => void;
  /** Windows: runs PowerShell (tests give a stand-in: CI has no Office). */
  runPowerShell?: PowerShellRunner;
  /**
   * Drashti's record of the copies it puts in PowerPoint for Mac's own folder (Session 56): each written down before
   * it goes there and forgotten once it is removed, so that only a start after one cut short looks in that folder.
   */
  officeCopies?: OfficeCopies | null;
  /** Where the time goes, step by step (Session 56: the log's "Import steps" line). */
  steps?: StepTimes;
  /**
   * Windows (alpha.28): the PDF of these slides alone (the deck's own places, from 0), those Drashti's own reading
   * cannot draw: every other slide is hidden in PowerPoint's copy, and a PDF PowerPoint saves leaves hidden slides out.
   */
  only?: readonly number[];
}

export const appName = (converter: Converter) => (converter === 'keynote' ? 'Keynote' : 'PowerPoint');

/** How to do it by hand, after anything goes wrong. */
const byHand = (converter: Converter) =>
  converter === 'keynote'
    ? 'Open it in Keynote and choose File > Export To > PDF…, then import the PDF.'
    : 'Open it in PowerPoint and choose File > Save As, PDF, then import the PDF.';

/**
 * What the operator is told when asking the app failed, trying to `what` ("save it as PDF") (C15, DEV-1): that it
 * could not, and how to do it by hand. What the app said (AppleScript's own words) goes to the log only.
 */
export function appErrorWords(converter: Converter, what: string): string {
  return `${appName(converter)} could not ${what}. ${byHand(converter)}`;
}

const cancelled = (): ConvertFailed => ({
  ok: false,
  message: 'Cancelled.',
  reason: 'cancelled',
  cancelled: true,
});

/** Save a PowerPoint or Keynote file as PDF in `work` (a folder of its own) with the app given. */
export async function convertToPdf(
  converter: Converter,
  input: string,
  work: string,
  options: ConvertOptions = {},
): Promise<Converted> {
  const platform = options.platform ?? process.platform;
  const limits = options.limits ?? CONVERT_LIMITS;
  // alpha.28 (the owner: "Never open them"): a Mac never asks PowerPoint or Keynote.
  if (platform === 'win32' && converter === 'powerpoint')
    return convertOnWindows(input, work, limits, options);
  return { ok: false, message: byHand(converter), reason: 'it is not on this computer' };
}

/** Why the app could not save it as PDF. */
export type ConvertFailed = Extract<Converted, { ok: false }>;

// ---- on Windows --------------------------------------------------------------------------------

/**
 * PowerPoint on Windows, through its automation: note whether PowerPoint was
 * running, open the copy read-only without a window, with its questions off
 * and its macros forced off (AutomationSecurity 3, put back as it was after;
 * Sessions 31–36, SEC-13: if that cannot be set, the deck is not opened),
 * note every slide's notes and whether it is hidden, save as PDF (32 is
 * ppSaveAsPDF), close, and quit PowerPoint only if Drashti started it and
 * nothing else is open or shows (Session 54, C review: a window, which the copy
 * opened without one never has, is the operator's). A PowerPoint Drashti
 * started runs below normal priority, and its process id is written down so
 * Drashti can stop it if it stops answering, while it shows no window.
 *
 * Given `-Slides` (alpha.28: "3,6", counted from 1), the PDF is of those slides alone, the ones Drashti's own reading
 * cannot draw: every other slide is hidden in the copy first, and a PDF PowerPoint saves leaves hidden slides out.
 * Nothing in it shows PowerPoint or makes a window (deck/powerpoint/windows-stills.test.ts reads it for that); Close never asks
 * about the hidden slides (Microsoft's Presentation.Close: it closes without asking to save).
 */
export const POWERPOINT_WINDOWS_SCRIPT = `param([Parameter(Mandatory)][string]$In, [Parameter(Mandatory)][string]$Out, [Parameter(Mandatory)][string]$Notes, [Parameter(Mandatory)][string]$Started, [string]$Settings = '', [string]$Slides = '')
$ErrorActionPreference = 'Stop'
$before = @(Get-Process POWERPNT -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$app = New-Object -ComObject PowerPoint.Application
$ours = @(Get-Process POWERPNT -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id } | ForEach-Object { $_.Id })
Set-Content -LiteralPath $Started -Value ($ours -join ',') -Encoding ASCII
foreach ($id in $ours) { try { (Get-Process -Id $id).PriorityClass = 'BelowNormal' } catch {} }
$alerts = $app.DisplayAlerts
$security = $app.AutomationSecurity
if ($Settings -ne '') { Set-Content -LiteralPath $Settings -Value "$([int]$alerts),$([int]$security)" -Encoding ASCII }
try { $app.DisplayAlerts = 1 } catch {}
$pres = $null
try {
  $app.AutomationSecurity = 3
  $pres = $app.Presentations.Open($In, -1, 0, 0)
  $told = @()
  foreach ($s in $pres.Slides) {
    $text = ''
    try { $text = [string]$s.NotesPage.Shapes.Placeholders(2).TextFrame.TextRange.Text } catch {}
    $told += [pscustomobject]@{ hidden = ($s.SlideShowTransition.Hidden -ne 0); notes = $text; animated = $false }
  }
  ConvertTo-Json -InputObject @($told) -Compress | Set-Content -LiteralPath $Notes -Encoding UTF8
  if ($Slides -ne '') {
    $want = @($Slides -split ',' | ForEach-Object { [int]$_ })
    foreach ($s in $pres.Slides) { if ($want -notcontains $s.SlideIndex) { $s.SlideShowTransition.Hidden = -1 } }
  }
  $pres.SaveAs($Out, 32)
} finally {
  if ($pres) { try { $pres.Close() } catch {} }
  try { $app.DisplayAlerts = $alerts } catch {}
  try { $app.AutomationSecurity = $security } catch {}
  $shown = @($ours | Where-Object { $p = Get-Process -Id $_ -ErrorAction SilentlyContinue; $p -and $p.MainWindowHandle -ne [IntPtr]::Zero })
  if ($ours.Count -gt 0 -and $app.Presentations.Count -eq 0 -and $shown.Count -eq 0) { $app.Quit() }
  [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($app)
}
`;

/** The process ids PowerPoint's script wrote down ("1234,5678"). */
const idsIn = (text: string) =>
  text
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);

/**
 * PowerPoint on Windows, with the PowerPoint Drashti started told as the script writes it down, and
 * forgotten once the deck is done (Session 31, ROB-3).
 */
async function convertOnWindows(
  input: string,
  work: string,
  limits: ConvertLimits,
  options: ConvertOptions,
): Promise<Converted> {
  const startedFile = join(work, 'started.txt');
  const ours = new Set<number>();
  const look = () =>
    readFile(startedFile, 'ascii').then(
      (text) => {
        for (const id of idsIn(text))
          if (!ours.has(id)) {
            ours.add(id);
            options.started?.(id);
          }
      },
      () => undefined,
    );
  const poll = setInterval(() => void look(), 500);
  try {
    return await powerPointOnWindows(input, work, limits, options);
  } finally {
    clearInterval(poll);
    for (const id of ours) options.ended?.(id);
  }
}

async function powerPointOnWindows(
  input: string,
  work: string,
  limits: ConvertLimits,
  options: ConvertOptions,
): Promise<Converted> {
  const pdf = join(work, 'pictures.pdf');
  // A copy made for the purpose: the operator may have the file itself open in PowerPoint. Gone once it is done
  // (alpha.28: nothing left behind).
  const copy = join(work, `Drashti copy${input.toLowerCase().endsWith('.ppt') ? '.ppt' : '.pptx'}`);
  await copyFile(input, copy);
  try {
    return await powerPointCopyOnWindows(copy, pdf, work, limits, options);
  } finally {
    await rm(copy, { force: true }).catch(() => undefined);
  }
}

async function powerPointCopyOnWindows(
  copy: string,
  pdf: string,
  work: string,
  limits: ConvertLimits,
  options: ConvertOptions,
): Promise<Converted> {
  const { signal } = options;
  const script = join(work, 'powerpoint.ps1');
  const notesFile = join(work, 'notes.json');
  const startedFile = join(work, 'started.txt');
  const settingsFile = join(work, 'powerpoint-settings.txt');
  await writeFile(script, POWERPOINT_WINDOWS_SCRIPT);
  const runner = options.runPowerShell ?? windowsPowerShell;
  const timeoutMs =
    limits.startMs + limits.saveMs + limits.perSlideMs * Math.max(options.slideCount ?? 100, 1);
  const args = [
    '-In',
    copy,
    '-Out',
    pdf,
    '-Notes',
    notesFile,
    '-Started',
    startedFile,
    '-Settings',
    settingsFile,
  ];
  if (options.only) args.push('-Slides', options.only.map((i) => String(i + 1)).join(','));
  const r = await runner(script, args, timeoutMs, signal);
  if (r.timedOut || r.aborted) {
    // Stop the PowerPoint Drashti started, which is stuck, while it shows no window; one the operator had open stays.
    const ids = await readFile(startedFile, 'ascii').then(idsIn, () => []);
    const left = await stopStuckPowerPoint(ids, work, runner, options.log);
    const back = await putBackIfRunning(ids, left, settingsFile, copy, work, runner, options.log);
    if (r.aborted) return cancelled();
    return {
      ok: false,
      reason: 'it stopped answering',
      message: `PowerPoint did not finish within ${String(Math.round(timeoutMs / 60_000))} minutes.${leftOpenWords(left)}${notBackWords(back)} ${byHand('powerpoint')}`,
    };
  }
  if (r.code !== 0 || !exists(pdf)) {
    // PowerPoint's own words go to the log only.
    const detail = firstLine(r.stderr);
    if (detail) options.log?.(`PowerPoint: failed: ${detail}`);
    return {
      ok: false,
      reason: 'it stopped with an error',
      message: `PowerPoint could not save it as PDF. ${byHand('powerpoint')}`,
    };
  }
  let slides: PptxSlide[] | null = null;
  try {
    const raw = JSON.parse((await readFile(notesFile, 'utf8')).replace(/^\uFEFF/u, '')) as unknown;
    if (Array.isArray(raw))
      slides = raw.map((s: { hidden?: unknown; notes?: unknown }) => ({
        hidden: s.hidden === true,
        notes: tidyNotes(typeof s.notes === 'string' ? s.notes : ''),
        animated: false,
      }));
  } catch {
    // No notes to be had: the pictures come without them.
  }
  return { ok: true, pdf, slides, shownOnly: false };
}

// ---- a deck's movie on Windows (Session 54, C2) ---------------------------------------------------

/**
 * PowerPoint on Windows working on a deck for its movie, in the PDF script's way (its questions and macros off,
 * the PowerPoint Drashti started below normal priority, written down, and quit when nothing else is open): an old
 * .ppt saved as a .pptx (`Presentation.SaveAs` with 24, ppSaveAsOpenXMLPresentation); the pictures saved as PDF
 * (32), should the movie not do; and the movie, by `Presentation.CreateVideo(FileName, UseTimingsAndNarrations,
 * DefaultSlideDuration, VertResolution, FramesPerSecond, Quality)`, which works in the background:
 * `Presentation.CreateVideoStatus` is read every half second until it is done (3, ppMediaTaskStatusDone) or has
 * failed (4, ppMediaTaskStatusFailed); 1 is in progress and 2 queued (Microsoft's PowerPoint VBA reference:
 * Presentation.CreateVideo, Presentation.CreateVideoStatus, PpMediaTaskStatus). Given the timed copy
 * (import/deck/powerpoint/timed-copy.ts), its own timings are used. CI has no Office: the mandir PC tries it for real
 * (assister/session-54-deck-trial.md, "What the mandir PC must try").
 */
export const POWERPOINT_WINDOWS_BAKE_SCRIPT = `param([Parameter(Mandatory)][string]$In, [string]$Pptx = '', [string]$Pdf = '', [string]$Movie = '', [Parameter(Mandatory)][string]$Started, [int]$LimitSeconds = 3600, [int]$StallSeconds = 0, [int]$WorkingMs = 500, [string]$Settings = '')
$ErrorActionPreference = 'Stop'
$before = @(Get-Process POWERPNT -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$app = New-Object -ComObject PowerPoint.Application
$ours = @(Get-Process POWERPNT -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id } | ForEach-Object { $_.Id })
Set-Content -LiteralPath $Started -Value ($ours -join ',') -Encoding ASCII
foreach ($id in $ours) { try { (Get-Process -Id $id).PriorityClass = 'BelowNormal' } catch {} }
$alerts = $app.DisplayAlerts
$security = $app.AutomationSecurity
if ($Settings -ne '') { Set-Content -LiteralPath $Settings -Value "$([int]$alerts),$([int]$security)" -Encoding ASCII }
try { $app.DisplayAlerts = 1 } catch {}
$pres = $null
try {
  $app.AutomationSecurity = 3
  $pres = $app.Presentations.Open($In, -1, 0, 0)
  if ($Pptx -ne '') { $pres.SaveAs($Pptx, 24) }
  if ($Pdf -ne '') { try { $pres.SaveAs($Pdf, 32) } catch {} }
  if ($Movie -ne '') {
    $pres.CreateVideo($Movie, $true, 5, 1080, 30, 85)
    $deadline = (Get-Date).AddSeconds($LimitSeconds)
    $ppt = @(Get-Process POWERPNT -ErrorAction SilentlyContinue)[0]
    $cpu = { try { $ppt.Refresh(); $ppt.TotalProcessorTime.TotalMilliseconds } catch { $null } }
    $markCpu = & $cpu
    $markSize = -1
    $moved = Get-Date
    while ($true) {
      $status = $pres.CreateVideoStatus
      if ($status -eq 3) { break }
      if ($status -eq 4) { throw 'PowerPoint could not make the movie.' }
      if ((Get-Date) -gt $deadline) { throw 'PowerPoint did not finish the movie in time.' }
      $size = -1
      if (Test-Path -LiteralPath $Movie) { $size = (Get-Item -LiteralPath $Movie).Length }
      $now = & $cpu
      if ($size -ne $markSize -or ($null -ne $now -and $null -ne $markCpu -and $now - $markCpu -ge $WorkingMs)) {
        $markSize = $size
        $markCpu = $now
        $moved = Get-Date
      }
      if ($StallSeconds -gt 0 -and $null -ne $markCpu -and ((Get-Date) - $moved).TotalSeconds -gt $StallSeconds) { throw 'PowerPoint made no progress on the movie for a minute.' }
      Start-Sleep -Milliseconds 500
    }
  }
} finally {
  if ($pres) { try { $pres.Close() } catch {} }
  try { $app.DisplayAlerts = $alerts } catch {}
  try { $app.AutomationSecurity = $security } catch {}
  $shown = @($ours | Where-Object { $p = Get-Process -Id $_ -ErrorAction SilentlyContinue; $p -and $p.MainWindowHandle -ne [IntPtr]::Zero })
  if ($ours.Count -gt 0 -and $app.Presentations.Count -eq 0 -and $shown.Count -eq 0) { $app.Quit() }
  [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($app)
}
`;

/** What PowerPoint on Windows is asked to make of a deck: any of a .pptx, a PDF and a movie. */
export interface WindowsDeckWork {
  /** The file PowerPoint opens (a copy is made of it first). */
  input: string;
  pptx?: string;
  pdf?: string;
  movie?: string;
  /** The movie's time limit, once PowerPoint has started on it. */
  movieLimitMs?: number;
  /** No progress on the movie for this long, and it is given up on (Session 54, C review). */
  stallMs?: number;
}

/** Runs PowerShell with a script and its arguments (tests give a fake: CI has no Office). */
export type PowerShellRunner = (
  script: string,
  args: string[],
  timeoutMs: number,
  signal?: AbortSignal,
) => Promise<Ran>;

/**
 * Which of these PowerPoint processes shows a window (Session 54, C review): .NET's MainWindowHandle, a visible
 * window no other window owns. A copy Drashti opened has none (WithWindow msoFalse), and a question PowerPoint asks
 * about it belongs to its hidden window; so one that shows is the operator's doing: PowerPoint opened from the Start
 * menu, or a file of theirs, which Windows gives the PowerPoint already running.
 * Then, on a line after "gone:", those that are no PowerPoint now, or not running (alpha.28 security review): that
 * PowerPoint quit, and Windows may have given its id to another program since, which is never stopped.
 */
export const POWERPOINT_WINDOWS_SHOWN_SCRIPT = `param([Parameter(Mandatory)][string]$Ids)
$shown = @()
$gone = @()
foreach ($id in ($Ids -split ',')) {
  $p = Get-Process -Id ([int]$id) -ErrorAction SilentlyContinue
  if (-not $p -or $p.ProcessName -ne 'POWERPNT') { $gone += [int]$id }
  elseif ($p.MainWindowHandle -ne [IntPtr]::Zero) { $shown += [int]$id }
}
Write-Output ($shown -join ',')
Write-Output ('gone:' + ($gone -join ','))
`;

/**
 * Stop the PowerPoint Drashti started that did not finish (it is stuck), but never one that shows a window: that
 * is the operator's now, with whatever they opened in it. Nor an id that is no PowerPoint now: another program's,
 * as leftovers.ts never stops one that has only the id. Returns those left open; when it cannot be told, every
 * one is left.
 */
async function stopStuckPowerPoint(
  ids: number[],
  work: string,
  runner: PowerShellRunner,
  log?: (line: string) => void,
): Promise<number[]> {
  if (ids.length === 0) return [];
  const script = join(work, 'powerpoint-windows.ps1');
  await writeFile(script, POWERPOINT_WINDOWS_SHOWN_SCRIPT);
  const r = await runner(script, ['-Ids', ids.join(',')], 30_000);
  const known = r.code === 0 && !r.timedOut && !r.aborted;
  const [first = '', ...rest] = r.stdout.split(/\r?\n/u);
  const shown = known ? idsIn(first.trim()) : ids;
  const goneLine = rest.find((line) => line.startsWith('gone:'));
  const gone = known && goneLine ? idsIn(goneLine.slice('gone:'.length)) : [];
  for (const id of ids) {
    if (shown.includes(id) || gone.includes(id)) continue;
    try {
      process.kill(id);
    } catch {
      // Already gone.
    }
  }
  if (gone.length > 0)
    log?.(
      `PowerPoint: quit already, so not stopped: its id may be another program’s now (${gone.map(String).join(', ')})`,
    );
  if (shown.length > 0)
    log?.(
      known
        ? `PowerPoint: left open, as it shows a window (${shown.map(String).join(', ')})`
        : `PowerPoint: left open, as it could not be told whether it shows a window: ${firstLine(r.stderr)}`,
    );
  return shown;
}

/**
 * Put PowerPoint's own settings back (Session 54, C review): its alerts and macro security, which a script turns
 * off while it works and puts back in its finally, which never runs when the script is stopped. They were written
 * down before they were changed; the PowerPoint running now (never one started for this) has Drashti's copy closed
 * and them put back.
 */
export const POWERPOINT_WINDOWS_PUT_BACK_SCRIPT = `param([Parameter(Mandatory)][string]$Settings, [string]$Copy = '')
$ErrorActionPreference = 'Stop'
$said = @((Get-Content -LiteralPath $Settings -Raw).Trim() -split ',')
$app = [System.Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application')
try {
  if ($Copy -ne '') {
    foreach ($p in @($app.Presentations)) { try { if ($p.FullName -eq $Copy) { $p.Close() } } catch {} }
  }
  $app.DisplayAlerts = [int]$said[0]
  $app.AutomationSecurity = [int]$said[1]
  Write-Output 'put back'
} finally {
  [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($app)
}
`;

/**
 * After a script that was stopped: where PowerPoint still runs (the operator's own, which it was given, or one it
 * started and left open as it shows a window) and its settings were changed, put them back. Whether they are as
 * they were (true when nothing was changed, or that PowerPoint is gone).
 */
async function putBackIfRunning(
  ids: number[],
  left: number[],
  settings: string,
  copy: string,
  work: string,
  runner: PowerShellRunner,
  log?: (line: string) => void,
): Promise<boolean> {
  if (!exists(settings) || (ids.length > 0 && left.length === 0)) return true;
  const script = join(work, 'powerpoint-put-back.ps1');
  await writeFile(script, POWERPOINT_WINDOWS_PUT_BACK_SCRIPT);
  const r = await runner(script, ['-Settings', settings, '-Copy', copy], 30_000);
  const back = r.code === 0 && r.stdout.includes('put back');
  log?.(
    back
      ? 'PowerPoint: its alerts and macro settings put back as they were'
      : `PowerPoint: its alerts and macro settings could not be put back: ${firstLine(r.stderr) || 'no answer'}`,
  );
  return back;
}

/** What the operator is told of settings that could not be put back. */
const notBackWords = (back: boolean) =>
  back
    ? ''
    : ' Its alerts and macro settings, turned off while it worked, could not be put back: quit PowerPoint and open it again.';

/** What the operator is told of a stuck PowerPoint left open. */
const leftOpenWords = (left: number[]) =>
  left.length > 0
    ? ' PowerPoint shows a window now (opened meanwhile), so Drashti left it open: look at PowerPoint.'
    : '';

/** Windows PowerShell by its full path, with no PSModulePath from whatever started Drashti. */
const windowsPowerShell: PowerShellRunner = (script, args, timeoutMs, signal) => {
  const env = { ...process.env };
  delete env['PSModulePath'];
  const powershell = join(windowsRoot(), 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return run(
    powershell,
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...args],
    timeoutMs,
    signal,
    env,
  );
};

/**
 * PowerPoint on Windows making what `job` asks of a deck in `work` (Session 54, C2), with the PowerPoint Drashti
 * started told as the script writes it down and stopped when it does not finish in time. Resolves with what it
 * made, or why not.
 */
export async function deckOnWindows(
  job: WindowsDeckWork,
  work: string,
  options: ConvertOptions = {},
): Promise<{ ok: true } | ConvertFailed> {
  const limits = options.limits ?? CONVERT_LIMITS;
  const startedFile = join(work, `started-${String(Date.now())}.txt`);
  const settingsFile = join(work, `powerpoint-settings-${String(Date.now())}.txt`);
  const script = join(work, 'powerpoint-deck.ps1');
  // A copy made for the purpose: the operator may have the file itself open in PowerPoint.
  const copy = join(
    work,
    `Drashti copy ${String(Date.now())}${job.input.toLowerCase().endsWith('.ppt') ? '.ppt' : '.pptx'}`,
  );
  await copyFile(job.input, copy);
  await writeFile(script, POWERPOINT_WINDOWS_BAKE_SCRIPT);
  const movieLimitMs = job.movie ? (job.movieLimitMs ?? limits.movieMs) : 0;
  const timeoutMs =
    limits.startMs +
    limits.saveMs +
    limits.perSlideMs * Math.max(options.slideCount ?? 100, 1) +
    movieLimitMs;
  const ours = new Set<number>();
  const look = () =>
    readFile(startedFile, 'ascii').then(
      (text) => {
        for (const id of idsIn(text))
          if (!ours.has(id)) {
            ours.add(id);
            options.started?.(id);
          }
      },
      () => undefined,
    );
  const poll = setInterval(() => void look(), 500);
  const args = ['-In', copy, '-Started', startedFile, '-Settings', settingsFile];
  if (job.pptx) args.push('-Pptx', job.pptx);
  if (job.pdf) args.push('-Pdf', job.pdf);
  if (job.movie) args.push('-Movie', job.movie, '-LimitSeconds', String(Math.ceil(movieLimitMs / 1000)));
  if (job.movie && job.stallMs) args.push('-StallSeconds', String(Math.round(job.stallMs / 1000)));
  try {
    const runner = options.runPowerShell ?? windowsPowerShell;
    const r = await runner(script, args, timeoutMs, options.signal);
    await look();
    if (r.timedOut || r.aborted) {
      // Stop the PowerPoint Drashti started, which is stuck, while it shows no window; one the operator had open stays.
      const left = await stopStuckPowerPoint([...ours], work, runner, options.log);
      const back = await putBackIfRunning([...ours], left, settingsFile, copy, work, runner, options.log);
      if (r.aborted) return cancelled();
      return {
        ok: false,
        reason: 'it stopped answering',
        message: `PowerPoint did not finish within ${String(Math.round(timeoutMs / 60_000))} minutes.${leftOpenWords(left)}${notBackWords(back)}`,
      };
    }
    const missing = [job.pptx, job.movie].find((f) => f !== undefined && !exists(f));
    if (r.code !== 0 || missing) {
      // PowerPoint's own words go to the log only.
      const detail = firstLine(r.stderr);
      if (detail) options.log?.(`PowerPoint: failed: ${detail}`);
      if (job.movie && detail.includes('made no progress on the movie'))
        return {
          ok: false,
          reason: 'it made no progress on the movie for a minute',
          message:
            'PowerPoint stopped making the deck’s movie: it made no progress for a minute, as when it asks something in a window nobody sees.',
        };
      return {
        ok: false,
        reason: job.movie ? 'it stopped with an error' : 'it could not save it as a .pptx',
        message: job.movie
          ? 'PowerPoint could not make the deck’s movie.'
          : 'PowerPoint could not save it as a .pptx.',
      };
    }
    return { ok: true };
  } finally {
    clearInterval(poll);
    for (const id of ours) options.ended?.(id);
    await rm(copy, { force: true }).catch(() => undefined);
  }
}
