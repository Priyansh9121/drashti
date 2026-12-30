import { createHash } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { readFile, realpath, stat } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { formatBytes } from '../../../shared/words/format';
import type {
  ConflictChoice,
  ImportCounts,
  ImportFormat,
  ImportIssue,
  ImportOptions,
  ImportProgress,
  ImportRunStatus,
  ImportRunSummary,
  ImportTimings,
} from '../../../shared/library/import';
import { emptyTotals, NO_COUNTS } from '../../../shared/library/import';
import type { ImportSource } from '../../../shared/library/library';
import { SIMPLE_IMPORT_LEFT_OUT } from '../../../shared/controls/mode';
import { type SlideElement, TEXT_MOST, type TextRun } from '../../../shared/slides/model';
import { slideElementSchema } from '../../../shared/slides/model-schema';
import type { Db } from '../../db/base/database';
import { addToTotals, ImportRepo, type NewImportItem } from '../../db/media/imports';
import { type NewPlaylist, type NewPlaylistItem, PlaylistRepo } from '../../db/playlists/playlists';
import { type NewPresentation, PresentationRepo } from '../../db/library/presentations';
import { importedKirtan, readLatinLines } from '../kirtans/kirtan';
import { BatchWriter } from './batch';
import { parsePp6 } from '../formats/pp6';
import { parsePp7, type Pp7Kind, pp7KindOf } from '../formats/pp7';
import { readDocx } from '../formats/docx';
import { parseLyricsText } from '../formats/text';
import { OriginalsStore, type OriginalDescriptor } from '../media/originals-store';
import {
  diskFreeBytes,
  LARGE_MEDIA_BYTES,
  type MediaStore,
  sha256File,
  type StagedMedia,
  UPLOADS_DIR,
} from '../media/media-store';
import { isInside, isInsideOrSame } from '../../media/contained';
import { decodeText } from '../media/decode';
import { withoutOutsideLinks, withoutRemoteLinks } from '../deck/links';
import {
  fileNameOf,
  isNetworkPath,
  mayLookAt,
  nameKey,
  notOpenedShare,
  pathFromReference,
  resolveMedia,
  shareOf,
} from '../media/media-resolver';
import type { MediaMarkers } from '../../../shared/markers';
import type {
  ParsedMediaRef,
  ParsedPlaylist,
  ParsedPlaylistDoc,
  ParsedPlaylistItem,
  ParsedPresentation,
  ParsedSlide,
} from './model';
import { MEDIA_REF, slideCount } from './model';
import { SettingsRepo } from '../../db/base/settings';
import { ShastraRepo } from '../../db/library/shastra';
import { readShastraFile, SHASTRA_FORMAT } from '../../../shared/library/shastra';
import { CalendarRepo } from '../../db/show/calendar';
import { CALENDAR_FORMAT, readCalendarFile } from '../../../shared/calendar/calendar';

/** "1 day", "182 days". */
const counted = (n: number, one: string): string => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;
import { TRANSLIT_STYLES, type TranslitStyle } from '../../../shared/words/translit';
import { unreadPictureWords } from '../../../shared/video-and-sound/media';
import { playIssues } from '../media/probe';
import { extOf, formatOf, type ScannedFile, scanPaths } from '../files/scan';
import type { ComingFile } from './protocol';
import { folderReadPath, OutsideImportFolder } from '../files/folder-containment';
import type { DrawPdf, PicturesResult } from '../../../shared/slides/pictures';
import { pictureSourceOf } from '../../../shared/slides/pictures';
import { unsavedWords } from '../../library/library-problem';
import { errorCode, fileProblem, SaidError } from '../../plain-errors';
import {
  checkDeck,
  type Converter,
  convertersFor,
  convertToPdf,
  findConverters,
  noConverterMessage,
  ownReadingOnly,
  powerPointPerSlide,
} from '../decks/deck-converters';
import { standInPdf } from './stand-in-converter';
import {
  notesForPages,
  picturesIssues,
  picturesPresentation,
  type PptxDeck,
  type PptxSlide,
  readPptxDeck,
} from '../pictures/pictures';
import { runDeck } from '../deck/deck-flow';
import { windowsSlidePictures } from '../deck/powerpoint/windows-stills';
import { readDeckFontIssues } from '../deck/deck-fonts';
import { type DeckShow, readDeckShowOf, withDeckShow } from '../deck/powerpoint/show-setup';
import { isKeyDeck } from '../deck/keynote/key-deck';
import { keySoundtrackOnly, withKeyMedia } from '../deck/keynote/key-media';
import { withKeyBuilds } from '../deck/keynote/key-builds';
import { keyTransitionsIssue, withKeyTransitions } from '../deck/keynote/key-slides';
import { soundtrackNotJoinedIssue, withJoinedSoundtrack } from '../deck/keynote/key-soundtrack';
import {
  addDeckMedia,
  deckMediaCount,
  deckMediaFiles,
  noAppIssue,
  picturesMediaIssues,
} from '../deck/deck-import';
import { type Baker, movieChoice } from '../deck/plan';
import { dropWorkFolder, makeWorkFolder, type OfficeCopies } from '../deck/leftovers';
import { StepTimes, stepsLine } from './step-times';
import { importKirtanBundle } from '../kirtans/kirtan-bundle-import';
import { extractZip, ZipError } from '../files/zip';
import { cutText, plural, slidesHave } from '../../../shared/words/text';
import { freeName } from '../../playlists/folder-playlist';
import { readabilityCounts, REFERENCE_LINES } from '../../../shared/words/readable';
import { standsUpright } from '../../../shared/words/text-runs';
import { nfc, nfcDeep, nfcElement } from '../../../shared/words/nfc';
import { mapDeckMedia } from '../../../shared/decks/deck-schema';

/*
 * One import run (PLAN.md 4.4): find the files, read each into the
 * intermediate model, decide what to do with files imported before, find and
 * copy the media they use, and write them with their report lines. Runs in
 * the import worker, never in the main process, so the show keeps going.
 *
 * Writes go in small groups (BatchWriter): on the Windows CI runner nearly
 * all the time went to commits. Each file is its own savepoint inside a
 * group, so one bad file never costs the others.
 */

/** Lyrics files bigger than this are not read. */
export const MAX_TEXT_BYTES = 5 * 1024 * 1024;
/** PDF, PowerPoint and Keynote files bigger than this are not made into pictures. */
export const MAX_PICTURES_BYTES = 1024 * 1024 * 1024;
/** Presentation and playlist files bigger than this are not read (they are XML or protobuf, not media). */
export const MAX_DOCUMENT_BYTES = 200 * 1024 * 1024;
/** Inside a bundle, a file's source path is the bundle's path, this, and the file's path inside it. */
export const BUNDLE_SEP = '!/';

export interface PipelineContext {
  db: Db;
  media: MediaStore;
  runId: string;
  paths: readonly string[];
  options: ImportOptions;
  /** Library that new presentations go into (templates go to "Templates"). */
  libraryName?: string;
  /** Folders never to import from (Drashti's own data folder). */
  skipDir?: (dir: string) => boolean;
  onProgress?: (progress: ImportProgress) => void;
  /**
   * After each presentation is committed. `mediaChanged`: media other presentations show changed since the last one
   * told (a deleted file brought back, what a file is read as), so any presentation may have changed (F1, alpha.27).
   */
  onWrote?: (wrote: { presentationId: string; replaced: boolean; mediaChanged?: true }) => void;
  /**
   * After a group is committed in which this import gave files start and end points or markers they had none of
   * (Session 54), by media id: what is up playing them moves to them at once, as for points saved while it plays.
   */
  onMarked?: (mediaIds: string[]) => void;
  /** Existing files recovered by successfully committed item writes, never rolled-back results. */
  onRecovered?: (mediaIds: string[]) => void;
  isCancelled?: () => boolean;
  /** Says when the run is cancelled, to stop work in the middle of a file (Keynote or PowerPoint saving one). */
  signal?: AbortSignal;
  /** A line for Drashti's log. */
  log?: (message: string) => void;
  /**
   * The main process waiting to write (an operator's edit; Session 16): between files the import
   * commits its group and gives way until the main process has written. `loop` says when the import
   * goes through its files (and gives way only between them) and when it is done with them.
   */
  way?: { wanted(): boolean; give(): Promise<void>; loop(on: boolean): void };
  /** Bring Drashti's window back to the front (Keynote or PowerPoint took it with a message). */
  refocus?: () => void;
  /** Keynote or PowerPoint started by Drashti itself, and its end (Session 31: the leftovers record). */
  appStarted?: (pid: number, app: 'PowerPoint' | 'Keynote') => void;
  appEnded?: (pid: number) => void;
  /** Filled in with where the time went. */
  timings?: ImportTimings;
  /** Least time between progress reports (default 100 ms). */
  progressEveryMs?: number;
  /** Commit a group of writes once it has been open this long (default 250 ms). */
  batchBudgetMs?: number;
  /**
   * Told as the import takes the library's write lock and lets it go (Session 58, h-stall2: the worker on Windows runs
   * at normal priority meanwhile, lock-priority.ts); with it, a worker given little of the processor keeps the lock for
   * one file only.
   */
  holdingLock?: (on: boolean) => void;
  /** Tests: the clocks BatchWriter tells a worker given little of the processor by (this computer's otherwise). */
  batchClocks?: { now: () => number; cpu: () => number };
  /** Where bundles are unpacked (default: the system's temporary folder). */
  tempDir?: string;
  /** Draws a PDF's pages as pictures (the main process does, in a window; Session 15). */
  drawPdf?: DrawPdf;
  /**
   * A deck's slides as pictures by macOS's Quick Look, with no app opened (the main process does, in a window with no
   * script; alpha.28). On a Mac a .ppt and a .key come in this way, PowerPoint and Keynote never opened.
   */
  quickLookPictures?: (file: string, outDir: string) => Promise<PicturesResult>;
  /**
   * Whether Keynote or PowerPoint may save PowerPoint and Keynote files as PDF (default yes), or
   * 'stand-in' (tests only: ./stand-in-converter.ts saves PowerPoint files as PDF in their place).
   */
  converters?: boolean | 'stand-in';
  /**
   * Whether a PowerPoint or Keynote deck comes in with its animations where PowerPoint or Keynote can make its
   * movie (Session 54, C2; default yes), or 'stand-in' (tests only: ./deck/stand-in-baker.ts makes it). It needs
   * `ffmpeg`, which cuts the movie.
   */
  baker?: boolean | 'stand-in';
  /** The bundled FFmpeg (Session 50), where it is there. */
  ffmpeg?: string | null;
  /** Whether the stream is on air or recording now: then no deck's movie is made (Session 50's rule). */
  onAir?: () => Promise<boolean>;
  /**
   * Whether files may be read and copied several at once now (alpha.33): only while nothing is up and the stream is
   * neither on air nor recording. Left out: one after the other, always.
   */
  wide?: () => Promise<boolean>;
  /** Files that have their rows already, and play from where they lie (instant/coming-media.ts). */
  coming?: readonly ComingFile[];
  /** When this import was asked for (an ISO time): it may have waited behind others. */
  askedAt?: string;
  /** Told as files are in the library, with what the report says of each: a followed folder's join one by one. */
  onCame?: () => void;
  /** Free space on a folder's disk, as a deck's bake sees it (tests only; default: the disk's own). */
  freeBytes?: (dir: string) => number;
  /**
   * Drashti's record of the copies a PowerPoint import puts in PowerPoint for Mac's own folder (Session 56): each
   * written down before it goes there, forgotten once removed, so that only a start after one cut short looks there.
   */
  officeCopies?: OfficeCopies | null;
  /** Tests only (Session 56's timing check): the stand-in's movie this many lines high (else 180). */
  standInLines?: number | null;
  /** Tests only (the timing check): only these apps make a deck's movie or PDF, in this order (else every one here). */
  deckApps?: Converter[] | null;
  /** Tests only (Session 56): the stand-in makes its movie only once this file is there (a deck seen preparing). */
  standInHold?: string | null;
}

type SourceKind = 'text' | 'docx' | 'pp6' | 'pp7' | 'pictures';

/** What the log's "Import steps" line says of a file (Session 56): how it came in, and when its slides first showed. */
interface Told {
  how: string;
  slides: number;
  /** Ms from its start until its slides were first in the library. */
  shownMs?: number;
}

/** Where a deck's slides went, and the presentation's content revision just after. */
interface EarlyShown {
  id: string;
  name: string;
  rev: number | null;
}

/** A deck's slides written as their pictures while its animations are made (Session 56), and whether that is over. */
interface EarlyDeck {
  /** Null: none yet. */
  shown: EarlyShown | null;
  /** The deck (or its pictures) took their place, or they were kept as changed: nothing left to clear. */
  done: boolean;
}

/** A source's format in the report: a Word file's lyrics are lyrics, as a text file's are (Session 26f). */
const reportFormat = (kind: SourceKind): ImportFormat => (kind === 'docx' ? 'text' : kind);

/** Where a file is being imported from, and where to look for what it names. */
interface Where {
  /** The item's source path: the file, or `bundle!/inner/path` for a file inside a bundle. */
  sourcePath: string;
  /** Folders to look in first for media the file names (its own folder, a bundle's folder). */
  nearby: string[];
  /** Media files found by name in the folders being imported. */
  mediaByName: ReadonlyMap<string, readonly string[]>;
  /** Presentation files found by name, for playlists that name them. */
  docsByName: ReadonlyMap<string, readonly ScannedFile[]>;
  /** Inside a bundle of this kind (a .proplaylist keeps its playlist in a file called "data"). */
  bundle?: 'pp6' | 'pp7';
}

/** Files that come with the older app but are not presentations: said plainly in the report. */
const SUPPORT_FILES: Record<string, { format: ImportFormat; message: string }> = {
  'mask.pro6': {
    format: 'pp6',
    message: 'Drashti has no masks, so this file of masks was left out.',
  },
  'messages.xml': {
    format: 'unknown',
    message: 'Messages are set up again in Drashti (see the audit report).',
  },
  'clocks.xml': { format: 'unknown', message: 'Timers are set up again in Drashti (see the audit report).' },
  'stagedisplaylayouts.xml': {
    format: 'unknown',
    message: 'Stage display layouts are set up again in Drashti (see the audit report).',
  },
  'cclidata.txt': { format: 'text', message: 'CCLI reporting data, not lyrics: not imported.' },
  librarydata: { format: 'pp7', message: 'Library settings, not a presentation: not imported.' },
  // A backup's folder dropped here (alpha.31).
  'drashti.sqlite': {
    format: 'unknown',
    message:
      'This is a backup of Drashti, not something to import: to bring a whole library back, choose File › Restore Library… (in Pro Mode) and its folder.',
  },
};
/** What to save another kind of file as, or do with it, by its extension (alpha.31: what a stick holds). */
const AS_PPTX =
  'Drashti reads PowerPoint Presentations: open this one in PowerPoint and save it as a PowerPoint Presentation (.pptx) or a PDF, then import that.';
const UNPACK = 'Unpack it first (on most computers, double-click it), then import the folder that comes out.';
const FONT =
  'A font goes on the computer, not in the library: install it on this computer and on each node, then quit and start Drashti again.';
const PLAYLIST_FILE =
  'This is a list of sounds or videos, not the files themselves: in Audio, choose + › Import, then this file.';
const CAPTIONS_ALONE =
  'Captions come in with their video: give both the same name in one folder, then import the video. For a video already here, choose Captions… in its menu.';
const SUPPORT_EXTENSIONS: Record<string, string> = {
  m3u: PLAYLIST_FILE,
  m3u8: PLAYLIST_FILE,
  ...Object.fromEntries(['ppsx', 'pps', 'potx', 'pot', 'pptm', 'ppsm', 'odp'].map((ext) => [ext, AS_PPTX])),
  ...Object.fromEntries(['zip', 'rar', '7z'].map((ext) => [ext, UNPACK])),
  ...Object.fromEntries(['ttf', 'otf', 'ttc'].map((ext) => [ext, FONT])),
  srt: CAPTIONS_ALONE,
  vtt: CAPTIONS_ALONE,
  pro6dvd: 'DVD clip lists are not imported.',
  // Session 26f: Word lyrics are read from .docx files only.
  doc: 'An old Word document (.doc) is not read: open it in Word and save it as a Word Document (.docx), then import that.',
};

/** A table's own entry: a file may be named x.constructor. */
const ownOf = <T>(table: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** How transliteration is made (the setting kirtans use too): plain letters until the operator chooses marks. */
function storedTranslitStyle(db: Db): TranslitStyle {
  const value = new SettingsRepo(db).get('translitStyle');
  return (TRANSLIT_STYLES as readonly unknown[]).includes(value) ? (value as TranslitStyle) : 'plain';
}
/** What a file whose inside cannot be read is told as, whatever its reader made of it. */
const NOT_READABLE =
  'It may be damaged, or its copy may have stopped part-way: copy it again, then import it again.';
const FROM_NEWER = ' If it was made by a newer Drashti, update this one first.';
/** An error for the log: its kind, code and place, never the system's paths or a file's own words. */
export const forLog = (error: unknown): string =>
  error instanceof Error
    ? [
        error.name,
        (error as NodeJS.ErrnoException).code,
        error instanceof ZipError ? error.message : null,
        error.stack?.split('\n').find((line) => /^\s+at /u.test(line)),
      ]
        .filter(Boolean)
        .join(' ')
    : typeof error;
const normalizePath = (p: string) => p.replace(/\\/gu, '/').toLowerCase();

/** Presentations first, then media, then bundles, and playlists last (they name presentations). */
export function importOrder(file: ScannedFile): number {
  const ext = extOf(file.path);
  const pp7 = file.format === 'pp7' ? pp7KindOf(file.path) : null;
  if (pp7 === 'playlist') return 3;
  if (file.format === 'text' || ext === 'pro6' || ext === 'pro6template' || pp7 !== null) return 0;
  if (file.format === 'media') return 1;
  // PDF, PowerPoint and Keynote files take a while (saved as PDF, drawn): after the quick ones.
  if (ext === 'pro6x' || ext === 'probundle' || file.format === 'pictures') return 2;
  if (ext === 'pro6pl' || ext === 'pro6plx' || ext === 'proplaylist') return 3;
  return 4;
}

/**
 * The report's word on slides the hall may not read (Sessions 31–36, SLD-1), counted by the estimate: words
 * running past their box, and words drawn below 36 px on a 1080-line screen. The slide editor measures and
 * marks each.
 */
export function readabilityIssues(input: NewPresentation): ImportIssue[] {
  const { over, small } = readabilityCounts(
    input.groups.flatMap((g) => g.slides),
    input.height ?? REFERENCE_LINES,
  );
  const out: ImportIssue[] = [];
  if (over > 0)
    out.push({
      severity: 'warning',
      code: 'words-run-over',
      message: `${plural(over, 'slide has', 'slides have')} words that may run past their box: open it in the slide editor, where a mark shows each.`,
      fix: null,
    });
  // Gujarati, Hindi or Sanskrit set italic or letter-spaced in the file (Sessions 31–36, I18N-2): kept as
  // stored, but drawn upright with no extra spacing.
  const slanted = input.groups
    .flatMap((g) => g.slides)
    .filter((s) =>
      s.elements.some(
        (e) =>
          e.kind === 'text' &&
          (e.runs ?? []).some(
            (r) => (r.italic === true || (r.letterSpacing ?? 0) !== 0) && standsUpright(r, e.lang),
          ),
      ),
    ).length;
  if (slanted > 0)
    out.push({
      severity: 'info',
      code: 'indic-upright',
      message: `${plural(slanted, 'slide has', 'slides have')} Gujarati, Hindi or Sanskrit words set italic or letter-spaced in the file: Drashti draws them upright, with the font’s own spacing, so their letters stay joined.`,
      fix: null,
    });
  if (small > 0)
    out.push({
      severity: 'info',
      code: 'words-small',
      message: `${plural(small, 'slide has', 'slides have')} words drawn below 36 px on a 1080-line screen, hard to read from the back of the hall: the slide editor says which.`,
      fix: null,
    });
  return out;
}

/** So many files are read and copied at once where nothing is up; the disk's own speed says it of large ones. */
const FILES_AT_ONCE = Math.min(4, Math.max(2, Math.floor(availableParallelism() / 2)));
const LOOK_AHEAD_MS = 100;

const sortForImport = (files: readonly ScannedFile[]) =>
  files
    .map((file, i) => ({ file, i }))
    .sort((a, b) => importOrder(a.file) - importOrder(b.file) || a.i - b.i)
    .map((x) => x.file);

export function countsOf(parsed: ParsedPresentation): ImportCounts {
  return {
    ...NO_COUNTS,
    presentations: 1,
    groups: parsed.groups.length,
    slides: slideCount(parsed),
    arrangements: parsed.arrangements.length,
  };
}

/** No more words than one text box holds: the element itself when they fit. */
function fitted(el: SlideElement): SlideElement {
  if (el.kind !== 'text') return el;
  const runs = el.runs?.slice(0, TEXT_MOST.runs);
  const text = cutText(runs?.length ? runs.map((run) => run.text).join('') : el.text, TEXT_MOST.letters);
  if (text === el.text) return el;
  let at = 0;
  const kept = runs?.flatMap((run): TextRun[] => {
    const words = text.slice(at, at + run.text.length);
    at += words.length;
    return words === '' ? [] : [{ ...run, text: words }];
  });
  return { ...el, text, ...(kept ? { runs: kept } : {}) };
}

/**
 * The rows to write for a parsed presentation, with media references filled
 * in from `mediaIds`. Leaves `parsed` untouched (a group may be written twice).
 * What the renderer would refuse is left out, and `issues` name its slide.
 */
export function toNewPresentation(
  parsed: ParsedPresentation,
  libraryId: string,
  source: ImportSource,
  hash: string,
  mediaIds: readonly string[] = [],
): { input: NewPresentation; issues: ImportIssue[] } {
  const cut = new Set<ParsedSlide>();
  const leftOut = new Set<ParsedSlide>();
  const slides = parsed.groups.flatMap((g) => g.slides);
  const have = (some: ReadonlySet<ParsedSlide>) =>
    slidesHave(slides.flatMap((s, i) => (some.has(s) ? [i + 1] : [])));
  const media = (ref: string) =>
    ref.startsWith(MEDIA_REF) ? (mediaIds[Number(ref.slice(MEDIA_REF.length))] ?? null) : ref;
  const element = (e: SlideElement, slide: ParsedSlide): SlideElement[] => {
    let el: SlideElement | null = e;
    if (e.kind === 'image' || e.kind === 'video') {
      const id = media(e.mediaId);
      el = id ? { ...e, mediaId: id } : null;
    }
    // Text enters the library here: in its one form first (NFC, I18N-6), then cut, then checked, as it is read back.
    const whole = el && nfcElement(el);
    const fit = whole && fitted(whole);
    if (!fit || !slideElementSchema.safeParse(fit).success) {
      leftOut.add(slide);
      return [];
    }
    if (fit !== whole) cut.add(slide);
    return [fit];
  };
  const input: NewPresentation = {
    libraryId,
    name: nfc(parsed.name),
    width: parsed.width,
    height: parsed.height,
    notes: nfc(parsed.notes),
    groups: parsed.groups.map((g) => ({
      name: nfc(g.name),
      color: g.color,
      slides: g.slides.map((s) => ({
        label: nfc(s.label),
        notes: nfc(s.notes),
        background: s.background,
        enabled: s.enabled,
        elements: s.elements.flatMap((e) => element(e, s)),
        cues: s.cues.map((c) => ({
          kind: c.kind,
          label: nfc(c.label),
          mediaId: c.media === null ? null : (mediaIds[c.media] ?? null),
          props: c.props,
        })),
        transition: s.transition ?? null,
        autoAdvanceMs: s.autoAdvanceMs ?? null,
        ...(s.documentPage ? { documentPage: s.documentPage } : {}),
        // A deck's slide (Session 54, C2): its references made the library's media ids.
        ...(s.deck ? { deck: mapDeckMedia(s.deck, (ref) => media(ref) ?? ref) } : {}),
      })),
    })),
    arrangements: parsed.arrangements.map((a) => ({ ...a, name: nfc(a.name) })),
    selectedArrangement: parsed.selectedArrangement,
    transition: parsed.transition ?? null,
    loop: parsed.loop ?? false,
    source,
    sourceHash: hash,
  };
  const issues: ImportIssue[] = [];
  if (cut.size > 0)
    issues.push({
      severity: 'warning',
      code: 'text-cut',
      message: `${have(cut)} more words than one slide can hold (${TEXT_MOST.letters.toLocaleString('en')} letters): the end of them was left out. Put the rest on a slide of its own in the program the file was made in, then import it again.`,
      fix: null,
    });
  if (leftOut.size > 0)
    issues.push({
      severity: 'warning',
      code: 'invalid-element',
      message: `${have(leftOut)} something Drashti could not read, so it was left out: look there, and add what is missing in the slide editor.`,
      fix: null,
    });
  return { input, issues };
}

export async function runImport(ctx: PipelineContext): Promise<ImportRunSummary> {
  const runStarted = performance.now();
  const timings = ctx.timings;
  /** Add the time since `from` to a phase; returns now. */
  const time = (phase: Exclude<keyof ImportTimings, 'total'>, from: number): number => {
    const now = performance.now();
    if (timings) timings[phase] += now - from;
    return now;
  };
  const imports = new ImportRepo(ctx.db);
  const presentations = new PresentationRepo(ctx.db);
  /** A write told, with whether media other presentations show changed since the last (F1, alpha.27). */
  const tellWrote = (wrote: { presentationId: string; replaced: boolean }) => {
    ctx.onWrote?.(ctx.media.takeShownChanged() ? { ...wrote, mediaChanged: true } : wrote);
  };
  const originals = new OriginalsStore(
    ctx.db,
    ctx.media.dir,
    ctx.freeBytes ? { freeBytes: ctx.freeBytes } : {},
  );
  const playlists = new PlaylistRepo(ctx.db);
  // Said while it holds the write lock (the worker on Windows, Session 58): a worker given little of the processor then
  // keeps it for one file only, never while the next file is read (BatchWriter).
  const batch = new BatchWriter(ctx.db, {
    budgetMs: ctx.batchBudgetMs ?? 250,
    ...(ctx.holdingLock ? { holding: ctx.holdingLock } : {}),
    ...(ctx.onCame ? { came: ctx.onCame } : {}),
    ...(ctx.batchClocks ?? {}),
  });
  const commit = () => {
    const t = performance.now();
    batch.commit();
    time('commit', t);
  };
  const maybeCommit = () => {
    const t = performance.now();
    batch.maybeCommit();
    time('commit', t);
  };
  /**
   * Between files: if the main process waits to write, commit and give way. A file's work can finish
   * without ever handing the worker's event loop a turn, and the main process's request is a message
   * waiting in that loop: so a turn first (measured on Windows CI: without it, edits waited 0.9 to
   * 1.5 s for the request to be read).
   */
  const giveWay = async () => {
    if (!ctx.way) return;
    await new Promise<void>((resolve) => setImmediate(resolve));
    if (!ctx.way.wanted()) return;
    commit();
    await ctx.way.give();
  };
  /** How many files may be read and copied at once now. */
  const atOnce = async (): Promise<number> => ((await ctx.wide?.()) === true ? FILES_AT_ONCE : 1);
  const totals = emptyTotals();
  const every = ctx.progressEveryMs ?? 100;
  let lastProgress = 0;
  const progress = (
    phase: ImportProgress['phase'],
    done: number,
    total: number,
    current: string | null,
    force = false,
  ) => {
    const now = Date.now();
    if (!force && now - lastProgress < every) return;
    lastProgress = now;
    ctx.onProgress?.({ runId: ctx.runId, phase, done, total, current });
  };

  let position = 0;
  /** A report line (written in the open group; counted once committed). */
  const record = (item: NewImportItem, files = 1, at = position++) => {
    batch.write(
      () => {
        imports.addItem(ctx.runId, at, item);
      },
      {
        committed: () => {
          addToTotals(totals, item, files);
        },
      },
    );
  };
  const failed = (
    where: Where,
    format: ImportFormat,
    name: string,
    message: string,
    issues: ImportIssue[] = [],
    at?: number,
  ) => {
    record(
      {
        sourcePath: where.sourcePath,
        format,
        outcome: 'failed',
        name,
        target: null,
        counts: NO_COUNTS,
        message,
        issues,
      },
      1,
      at,
    );
  };

  /**
   * Why this file could not be read, with what to do. What the system or its reader said (codes, characters counted,
   * Drashti's temporary folders) is for the log.
   */
  const unread = (file: ScannedFile, error: unknown): string => {
    ctx.log?.(`Import: a .${extOf(file.path)} file was not read: ${forLog(error)}`);
    if (error instanceof ZipError && error.said) return error.message;
    if (error instanceof SaidError || /^(?:E[A-Z]+|SQLITE_\w+)$/u.test(errorCode(error) ?? ''))
      return fileProblem(error, 'read');
    return file.format === 'kirtan-bundle' ? NOT_READABLE + FROM_NEWER : NOT_READABLE;
  };

  /** Why something read was not written in the library, with what to do; the error itself is for the log, as above. */
  const unwritten = (error: unknown): string => {
    ctx.log?.(`Import: not written: ${forLog(error)}`);
    return unsavedWords(error, ctx.db.name) ?? fileProblem(error, 'own');
  };

  /** Presentations written in this run, to find the ones playlists name. */
  const written = { byPath: new Map<string, string>(), byName: new Map<string, string>() };
  /** The files given points by this import (Session 55, Q20): within one import, the first points are kept. */
  const pointed = new Set<string>();
  const remember = (where: Where, file: ScannedFile, id: string) => {
    written.byPath.set(normalizePath(where.sourcePath), id);
    written.byName.set(nameKey(basename(file.path)), id);
  };

  // ---- media ------------------------------------------------------------------

  interface Staged {
    ref: ParsedMediaRef;
    staged: StagedMedia | null;
    /** Why it could not be copied, when it was found. */
    issue: ImportIssue | null;
  }

  let folderRoots = new Map<string, string>();
  let explicitFiles = new Set<string>();
  const skippedPaths = new Set<string>();
  const folderRootFor = async (path: string): Promise<string | undefined> => {
    const absolute = resolve(path);
    if (explicitFiles.has(absolute)) return undefined;
    for (const [chosen, canonical] of folderRoots)
      if (isInside(chosen, absolute) || isInside(canonical, absolute)) return canonical;
    // A stored reference may spell the selected directory through another alias (or different case).
    // Resolve its directory ancestry without following the file itself: an outside file target must not
    // hide that its link belongs to the selected folder. A genuinely external reference keeps its policy.
    if (folderRoots.size === 0) return undefined;
    for (let directory = dirname(absolute); ;) {
      const real = await realpath(directory).catch(() => null);
      if (real !== null)
        for (const canonical of folderRoots.values()) if (isInsideOrSame(canonical, real)) return canonical;
      const parent = dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
    return undefined;
  };
  const referenceFile = async (path: string) => ({ path, folderRoot: await folderRootFor(path) });
  /** The folders chosen to import, as chosen and as they are: a mount there is already open (sec27c SHOULD-2). */
  const chosenFolders = () => [...folderRoots.keys(), ...folderRoots.values()];
  /**
   * The folders a document's paths may be looked at in: its own, the ones chosen to import (sec27c SHOULD-2), and,
   * for one in a folder macOS mounts from another computer, every folder on its share (the owner's O19 A).
   */
  const openedFor = (where: Where) => [...where.nearby, ...chosenFolders()].map(shareOf);

  /** Find a media file a document names and copy it into the media folder (no database work). */
  const stageOne = async (ref: ParsedMediaRef, where: Where): Promise<Staged> => {
    const found = resolveMedia(ref.originalPath, {
      nearby: where.nearby,
      opened: openedFor(where),
      byName: where.mediaByName,
    });
    if (!found) return { ref, staged: null, issue: null };
    const source = await referenceFile(found.path);
    try {
      await folderReadPath(source);
    } catch (error) {
      if (!(error instanceof OutsideImportFolder)) throw error;
      skippedOutside(found.path, formatOf(found.path), error.message);
      return {
        ref,
        staged: null,
        issue: { severity: 'warning', code: 'outside-import-folder', message: error.message, fix: null },
      };
    }
    const stage = await ctx.media.stage(found.path, undefined, ctx.signal, source.folderRoot);
    // Cancelled while it was read: the song is not kept without it, nor the file called unreadable.
    if (!stage.ok) ctx.signal?.throwIfAborted();
    return stage.ok ? { ref, staged: stage.staged, issue: null } : { ref, staged: null, issue: stage.issue };
  };

  /**
   * Each media file a document names, in its order; several at once where they may be (alpha.33): a deck's 67 pages one
   * after the other took an older Mac most of its import.
   */
  const stageMedia = async (refs: readonly ParsedMediaRef[], where: Where): Promise<Staged[]> => {
    if (refs.length === 0) return [];
    // Never keep a group of writes (and its lock) open while copying media.
    commit();
    const t = performance.now();
    const out: Staged[] = [];
    const left = refs.entries();
    const some = async (_: unknown, nth: number) => {
      for (const [at, ref] of left) {
        out[at] = await stageOne(ref, where);
        // Something went up meanwhile: the first goes on alone.
        if (nth > 0 && (await atOnce()) === 1) return;
      }
    };
    const most = refs.length > 1 ? await atOnce() : 1;
    // All have ended before a failure is told: nothing goes on copying behind the next file.
    const ends = await Promise.allSettled(Array.from({ length: Math.min(most, refs.length) }, some));
    time('media', t);
    for (const end of ends) if (end.status === 'rejected') throw end.reason;
    return out;
  };

  /**
   * The library rows for staged media (inside a group): ids by reference, what is missing, and the files given
   * points or markers they had none of (Session 54), told once the group is committed (`told`).
   */
  const storeMedia = (staged: readonly Staged[], kind: SourceKind, where: Where) => {
    const ids: string[] = [];
    const issues: ImportIssue[] = [];
    const marked: string[] = [];
    const recovered: string[] = [];
    /** Files that had other points, given this import's (Session 55, Q20), by name. */
    const replaced: string[] = [];
    /**
     * An import's points for a file (Session 55: the owner's answer to Session 54's question 20): a file the library
     * has already takes them in place of its own, so what is up playing it moves to them. Within one import, the
     * first points a file is given are kept, as before.
     */
    const takePoints = (mediaId: string, name: string, markers: MediaMarkers | null | undefined) => {
      if (!markers || pointed.has(mediaId)) return;
      const took = ctx.media.takeMarkers(mediaId, markers);
      if (took === null) return;
      pointed.add(mediaId);
      if (took === 'same') return;
      marked.push(mediaId);
      if (took === 'replaced') replaced.push(name);
    };
    for (const s of staged) {
      // A page drawn from a document is a picture Drashti made, from that page.
      const source = {
        kind: kind === 'pictures' ? ('drashti' as const) : kind,
        path: s.ref.sourcePath ?? s.ref.originalPath,
      };
      if (s.staged) {
        const stored = ctx.media.addStaged(s.staged, source);
        ids.push(stored.mediaId);
        if (stored.recovered) recovered.push(stored.mediaId);
        takePoints(stored.mediaId, stored.name, s.ref.markers);
        // What cannot play: converted by itself (Session 50), or offered for Convert.
        issues.push(...playIssues(s.staged.name, stored));
        continue;
      }
      const id = ctx.media.addMissing(s.ref.originalPath, s.ref.kind, source);
      ids.push(id);
      // Its points kept for when it is found (Session 54 review: Find missing media… fills the item in, points and
      // all), where they were thrown away and it played whole.
      takePoints(id, fileNameOf(s.ref.originalPath), s.ref.markers);
      if (s.issue) issues.push(s.issue);
      // Not looked at, in a folder macOS mounts from another computer outside the ones opened: said so (the owner's
      // O19 A). A share's path (isNetworkPath) keeps today's line (the lead, 17:27).
      const referenced = pathFromReference(s.ref.originalPath);
      issues.push({
        severity: 'warning',
        code: 'missing-media',
        message:
          !mayLookAt(referenced, openedFor(where)) && !isNetworkPath(referenced)
            ? notOpenedShare(fileNameOf(s.ref.originalPath))
            : `Missing media: ${fileNameOf(s.ref.originalPath)} was not at its original path, next to the file or in the imported folders.`,
        fix: { kind: 'relink-media', mediaId: id },
      });
    }
    // A deck's trims are its own XML's, said with the deck (Session 54, C2).
    if (marked.length > 0 && kind !== 'pictures')
      issues.push({
        severity: 'info',
        code: 'markers-read',
        message: `Start and end points or markers were read for ${plural(marked.length, 'video or sound', 'videos or sounds')}. The older formats' markers follow the community notes on them and are not yet checked against real files: look them over (the media item’s Markers).`,
        fix: null,
      });
    if (replaced.length > 0) {
      const shown = replaced.slice(0, 3).join(', ');
      const more = replaced.length > 3 ? ` and ${plural(replaced.length - 3, 'other', 'others')}` : '';
      const one = replaced.length === 1;
      // An automatic import never moves what is playing (Q57-25, Q57-27). The notice's own ending names the new points
      // and markers (import-notices.ts): once.
      const when = ctx.options.automatic
        ? `, from the next time ${one ? 'it plays' : 'they play'}.`
        : `, and what is up playing ${one ? 'it' : 'them'} moved to them at once.`;
      issues.push({
        severity: 'info',
        code: 'markers-replaced',
        message: `${shown}${more} ${one ? 'was' : 'were'} in the library already, with other start and end points or markers: ${one ? 'it has' : 'they have'} this import’s now${when}`,
        fix: null,
      });
    }
    return { ids, issues, count: ids.length, marked, recovered };
  };
  /** Files given points (storeMedia's `marked`), told once their group is committed (Session 54). */
  const told = (marked: readonly string[]) => {
    if (marked.length > 0) ctx.onMarked?.([...marked]);
  };

  // ---- presentations ----------------------------------------------------------------

  /** An earlier import of the same file decides what happens to this one: null when it is done with. */
  interface Decided {
    latest: { id: string; name: string } | null;
    choice: ConflictChoice | null;
    /**
     * The same file, imported before as a deck's pictures, coming in again for its animations (Session 54, C
     * review): if they cannot be made after all, the earlier import is kept as it was.
     */
    animate?: boolean;
  }

  /** An unchanged file is skipped. A changed file is kept beside the earlier import by default. */
  const decideEarlier = (
    file: ScannedFile,
    where: Where,
    kind: SourceKind,
    ref: string | null,
    hash: string,
    /** The same file imported before comes in again: a deck can now have its animations, a long text all its words. */
    again?: (id: string) => boolean,
  ): Decided | null => {
    const fileName = basename(file.path);
    const base = { sourcePath: where.sourcePath, format: reportFormat(kind), counts: NO_COUNTS };
    const t = performance.now();
    const earlier = presentations.findImported(kind, ref, where.sourcePath);
    // A phone's copy (Media/.phone-uploads) is a restricted copy whose links are not followed (phonecopy): never "the
    // same file already imported" for a file from anywhere else. A phone's file still finds another phone's copy.
    const phones = resolve(ctx.media.dir, UPLOADS_DIR);
    const passOver = isInside(phones, resolve(file.path))
      ? undefined
      : (path: string | null) => path !== null && isInside(phones, resolve(path));
    const same =
      earlier.find((e) => e.sourceHash === hash) ??
      (earlier.length === 0 ? presentations.findByHash(kind, hash, passOver) : null);
    time('lookup', t);
    // When it can now come in with what it lacked, keep the earlier import and any edits beside it.
    if (same && again?.(same.id)) {
      const [its, was] =
        kind === 'pictures'
          ? ['its animations', 'it came in as pictures before']
          : ['all its words', `“${same.name}” has fewer slides than this file makes now`];
      const decided = ctx.options.decisions?.[where.sourcePath] ?? ctx.options.onConflict ?? 'keep-both';
      if (decided === 'ask') {
        record({
          ...base,
          outcome: 'conflict',
          name: same.name,
          target: { kind: 'presentation', id: same.id },
          message: `It can now come in with ${its}: ${was}.`,
          issues: [
            {
              severity: 'warning',
              code: 'can-bring-more',
              message: `${fileName} can now come in with ${its}. Replace “${same.name}” with it (what was changed in it since is lost), or keep both?`,
              fix: { kind: 'choose', sourcePath: where.sourcePath },
            },
          ],
        });
        remember(where, file, same.id);
        return null;
      }
      if (decided !== 'skip')
        return { latest: { id: same.id, name: same.name }, choice: decided, animate: true };
    }
    if (same) {
      record({
        ...base,
        outcome: 'skipped',
        name: same.name,
        target: { kind: 'presentation', id: same.id },
        message:
          same.sourcePath === where.sourcePath
            ? 'Already in the library, unchanged since it was imported.'
            : `Already in the library: the same file was imported from ${same.sourcePath ?? 'another folder'}.`,
        issues: [],
      });
      remember(where, file, same.id);
      return null;
    }
    const latest = earlier[0] ?? null;
    let choice: ConflictChoice | null = null;
    if (latest) {
      const decided = ctx.options.decisions?.[where.sourcePath] ?? ctx.options.onConflict ?? 'keep-both';
      if (decided === 'ask') {
        record({
          ...base,
          outcome: 'conflict',
          name: latest.name,
          target: { kind: 'presentation', id: latest.id },
          message: `Changed since it was imported as “${latest.name}”.`,
          issues: [
            {
              severity: 'warning',
              code: 'changed-since-import',
              message: `${fileName} has changed since it was imported. Replace “${latest.name}” with the new version, or keep both?`,
              fix: { kind: 'choose', sourcePath: where.sourcePath },
            },
          ],
        });
        remember(where, file, latest.id);
        return null;
      }
      if (decided === 'skip') {
        record({
          ...base,
          outcome: 'skipped',
          name: latest.name,
          target: { kind: 'presentation', id: latest.id },
          message: 'Changed since it was imported; the earlier import was kept, as chosen.',
          issues: [],
        });
        remember(where, file, latest.id);
        return null;
      }
      choice = decided;
    }
    return { latest, choice };
  };

  /** The content's revision of a presentation in the library, or null when it is gone. */
  const revisionOf = (id: string): number | null =>
    (ctx.db
      .prepare('SELECT content_rev FROM presentations WHERE id = ? AND deleted_at IS NULL')
      .pluck()
      .get(id) as number | undefined) ?? null;

  /**
   * Write a presentation, and say so in the report. Two writes for a deck whose slides show as their pictures while
   * its animations are made (Session 56): `early`, the pictures (no report line, committed at once, so the operator
   * sees them), then `after` that one, the deck itself in its place, said in the report as the first would have been.
   * Returns where it went, or null.
   */
  const importPresentation = async (
    file: ScannedFile,
    where: Where,
    kind: SourceKind,
    hash: string,
    parsed: ParsedPresentation,
    decidedAlready?: Decided,
    retained: readonly OriginalDescriptor[] = [],
    phase?: { early: true } | { after: EarlyShown },
  ): Promise<EarlyShown | null> => {
    const base = { sourcePath: where.sourcePath, format: reportFormat(kind), counts: NO_COUNTS };
    // A text whose long slides go on in the next came in without the end of them before alpha.31, or as empty slides.
    // Only by hand: a followed folder would put it in place of what was edited since, unasked.
    const lacksWords = (id: string) =>
      !ctx.options.automatic &&
      parsed.issues.some(({ code }) => code === 'goes-on') &&
      (presentations.content(id)?.slides.length ?? 0) < slideCount(parsed);
    const decided = decidedAlready ?? decideEarlier(file, where, kind, parsed.ref, hash, lacksWords);
    if (!decided) return null;
    const { latest, choice } = decided;
    if ((kind === 'text' || kind === 'docx') && slideCount(parsed) === 0) {
      record({
        ...base,
        outcome: 'failed',
        name: parsed.name,
        target: null,
        message: parsed.issues.find((i) => i.severity === 'error')?.message ?? 'The file has no text.',
        issues: parsed.issues,
      });
      return null;
    }
    const after = phase && 'after' in phase ? phase.after : null;
    // Its pictures changed or deleted meanwhile: the operator's edit wins (Session 56).
    if (after && keptAsChanged(file, where, after)) return null;
    const staged = await stageMedia(parsed.media, where);
    const source: ImportSource = {
      kind,
      path: where.sourcePath,
      ref: parsed.ref,
      importedAt: new Date().toISOString(),
    };
    const at = position++;
    const result = batch.write(
      () => {
        // Asked again under the library's lock (alpha.31): it may have been edited as the media was put away.
        if (after && revisionOf(after.id) !== after.rev) return null;
        const started = performance.now();
        const media = storeMedia(staged, kind, where);
        for (const original of retained) originals.register(original);
        const libraryId = presentations.ensureLibrary(parsed.library ?? ctx.libraryName ?? 'Default');
        const { input, issues: told } = toNewPresentation(parsed, libraryId, source, hash, media.ids);
        // A kirtan laid out a box per language: its plain transliteration is told from English by reading.
        for (const g of input.groups) for (const sl of g.slides) sl.elements = readLatinLines(sl.elements);
        const issues = [...parsed.issues, ...media.issues, ...told, ...readabilityIssues(input)];
        // A kirtan: from its author field, or its lines in Gujarati or Hindi with another language.
        const kirtan = importedKirtan(
          parsed.kavi ? { ...parsed.kavi, name: nfc(parsed.kavi.name) } : null,
          input.groups,
        );
        // Importing it again keeps the details the operator gave it (filling in a kavi it lacked).
        const kept = choice === 'replace' && latest ? presentations.kirtanDetails(latest.id) : null;
        if (kept) input.kirtan = { ...kept, kavi: kept.kavi ?? kirtan?.details.kavi ?? null };
        else if (kirtan) input.kirtan = kirtan.details;
        if (kirtan) issues.push(kirtan.issue);
        const counts = { ...countsOf(parsed), media: media.count };
        let item: NewImportItem;
        let wrote: { presentationId: string; replaced: boolean };
        if (after && presentations.replace(after.id, input)) {
          // In place of its pictures (Session 56), said as the import of it would have been.
          const replacing = choice === 'replace' && latest !== null;
          item = {
            ...base,
            outcome: replacing ? 'replaced' : choice === 'keep-both' ? 'kept-both' : 'imported',
            name: after.name,
            target: { kind: 'presentation', id: after.id },
            counts,
            message: replacing
              ? 'Replaced the earlier import with the new version.'
              : choice === 'keep-both' && latest
                ? `Kept both; the earlier import is still “${latest.name}”.`
                : null,
            issues,
          };
          wrote = { presentationId: after.id, replaced: true };
        } else if (choice === 'replace' && latest && presentations.replace(latest.id, input)) {
          item = {
            ...base,
            outcome: 'replaced',
            name: latest.name,
            target: { kind: 'presentation', id: latest.id },
            counts,
            message: 'Replaced the earlier import with the new version.',
            issues,
          };
          wrote = { presentationId: latest.id, replaced: true };
        } else {
          const name = presentations.uniqueName(libraryId, input.name);
          const id = presentations.insert({ ...input, name });
          item = {
            ...base,
            outcome: choice === 'keep-both' ? 'kept-both' : 'imported',
            name,
            target: { kind: 'presentation', id },
            counts,
            message:
              choice === 'keep-both' && latest
                ? `Kept both; the earlier import is still “${latest.name}”.`
                : null,
            issues,
          };
          wrote = { presentationId: id, replaced: false };
        }
        for (const original of retained)
          for (const mediaId of media.ids)
            if (ctx.db.prepare("SELECT 1 FROM media WHERE id = ? AND kind = 'image'").get(mediaId))
              originals.registerPreview(original, mediaId);
        // The pictures shown first (Session 56): the report's line comes with the deck itself.
        if (!phase || !('early' in phase)) imports.addItem(ctx.runId, at, item);
        time('write', started);
        // Its content's revision as written, before anyone is told of it (an edit after it is the operator's).
        return {
          item,
          wrote,
          marked: media.marked,
          recovered: media.recovered,
          rev: revisionOf(wrote.presentationId),
        };
      },
      {
        committed: (done) => {
          if (!done) return;
          const { item, wrote, marked, recovered } = done;
          if (recovered.length > 0) ctx.onRecovered?.(recovered);
          if (!phase || !('early' in phase)) addToTotals(totals, item);
          if (ctx.options.automatic) told(marked);
          tellWrote(wrote);
          if (!ctx.options.automatic) told(marked);
        },
        failed: (error) => {
          failed(
            where,
            reportFormat(kind),
            parsed.name,
            `Could not write this presentation. ${unwritten(error)}`,
            [],
            at,
          );
        },
      },
    );
    if (result === null && after) keptAsChanged(file, where, after);
    if (!result) return null;
    remember(where, file, result.wrote.presentationId);
    // Shown at once (Session 56): its group committed now, not with the next file's.
    if (phase && 'early' in phase) batch.commit();
    return { id: result.wrote.presentationId, name: result.item.name ?? parsed.name, rev: result.rev };
  };

  /**
   * A deck's own videos and sounds as media of their own, where nothing here can make its pictures (Session 54,
   * C2): taken out of it, each imported as a dropped file is (in the Media list, with the time bar). Returns how many.
   */
  const importDeckMedia = async (deck: { deck: PptxDeck; file: string }, where: Where, work: string) => {
    // A refusal for room names the operator's file, never the stored copy the deck is read from (review3 S1).
    const files = await deckMediaFiles(
      deck.file,
      deck.deck,
      join(work, 'deck-media'),
      basename(where.sourcePath),
    );
    for (const path of files) {
      const s = await stat(path);
      await importMedia(
        { path, size: s.size, format: 'media' },
        { ...where, sourcePath: `${where.sourcePath}${BUNDLE_SEP}${basename(path)}` },
      );
    }
    return files.length;
  };

  /**
   * A PDF, PowerPoint or Keynote file as pictures (Session 15): saved as PDF by Keynote or PowerPoint
   * when it is not one, its pages drawn by the main process, then one slide per page. Session 54 (C2): a
   * PowerPoint or Keynote file comes in with its animations where PowerPoint or Keynote can make them
   * (./deck/deck-flow.ts), else as pictures with its own videos and sounds.
   */
  /** The apps a test asked for (the timing check), among those here, in its order; else those here. */
  const onlyAsked = (here: Converter[]): Converter[] =>
    ctx.deckApps ? ctx.deckApps.filter((app) => here.includes(app)) : here;

  /**
   * A clear of a deck's Preparing marks that failed, its write rolled back (S31's review, NIT-1): said in Drashti's
   * log, by the presentation's id and the error only, never a path. Before S31 a failed clear threw; inside the file's
   * group it would be said nowhere.
   */
  const notCleared = (id: string) => (error: unknown) => {
    ctx.log?.(
      `Import: the Preparing marks of presentation ${id} were not cleared: ${error instanceof Error ? error.message : String(error)}`,
    );
  };

  const importPictures = async (file: ScannedFile, where: Where) => {
    // Where its time goes, step by step (Session 56): a line in Drashti's log once it is done, for the timing check.
    const steps = new StepTimes();
    const told: Told = { how: 'failed', slides: 0 };
    // A deck's slides written as their pictures while its animations are made (Session 56): should the file end
    // without the deck taking their place, its slides stay as those pictures, their Preparing marks gone.
    const early: EarlyDeck = { shown: null, done: false };
    try {
      await picturesOf(file, where, steps, told, early);
    } finally {
      // Its marks cleared in the file's own group, so the lock is said held for that write too (the worker on Windows,
      // Session 58; S31, motion's F6 S1 point 3), and the 'wrote' saying they are gone told once that group is
      // committed, never before main can read it (F6's S1, splitter's review). A failed COMMIT's retry tells it once.
      if (early.shown && !early.done) {
        const id = early.shown.id;
        batch.write(() => presentations.clearPreparing(id), {
          committed: (cleared) => {
            if (cleared > 0) tellWrote({ presentationId: id, replaced: true });
          },
          failed: notCleared(id),
        });
        commit();
      }
      ctx.log?.(
        stepsLine(
          {
            name: basename(file.path),
            kind: extOf(file.path),
            slides: told.slides,
            how: told.how,
            ...(told.shownMs === undefined ? {} : { shownMs: told.shownMs }),
          },
          steps,
        ),
      );
    }
  };

  /**
   * A deck's slides written as their pictures while its animations were made (Session 56) and then changed or deleted
   * by the operator: an edit wins, so they are kept as they are, their Preparing marks gone, and the report says so.
   * Whether it was so.
   */
  const keptAsChanged = (file: ScannedFile, where: Where, shown: EarlyShown): boolean => {
    if (revisionOf(shown.id) === shown.rev) return false;
    const gone = revisionOf(shown.id) === null;
    // Its marks cleared in the file's group, the lock said held, and told once committed, as importPictures' finally
    // does (F6's S1; S31).
    if (!gone)
      batch.write(() => presentations.clearPreparing(shown.id), {
        committed: (cleared) => {
          if (cleared > 0) tellWrote({ presentationId: shown.id, replaced: true });
        },
        failed: notCleared(shown.id),
      });
    commit();
    record({
      sourcePath: where.sourcePath,
      format: 'pictures',
      outcome: gone ? 'skipped' : 'imported',
      name: shown.name,
      target: gone ? null : { kind: 'presentation', id: shown.id },
      counts: NO_COUNTS,
      message: gone
        ? 'It was deleted while its animations were being made, so it stays deleted.'
        : 'It was changed while its animations were being made, so it was kept as it was, as its pictures: import it again for its animations.',
      issues: [],
    });
    if (!gone) remember(where, file, shown.id);
    return true;
  };

  const picturesOf = async (
    file: ScannedFile,
    where: Where,
    steps: StepTimes,
    told: Told,
    early: EarlyDeck,
  ) => {
    const fileName = basename(file.path);
    const source = pictureSourceOf(extOf(file.path));
    const fail = (code: string, message: string) => {
      failed(where, 'pictures', fileName, message, [{ severity: 'error', code, message, fix: null }]);
    };
    if (!source || !ctx.drawPdf) {
      fail('pictures-unavailable', 'Drashti cannot make pictures of this file here.');
      return;
    }
    if (file.size > MAX_PICTURES_BYTES) {
      fail(
        'too-large',
        `${fileName} is ${formatBytes(file.size)}: files over 1 GB are not made into pictures.`,
      );
      return;
    }
    // A Keynote file saved as a package is a folder (Session 16): not something to copy or hash.
    if (source === 'key' && (await stat(await folderReadPath(file))).isDirectory()) {
      fail(
        'pictures-package',
        'This Keynote file is saved as a package (a folder). Open it in Keynote, choose File > Advanced > Change File Type > Single File, then import it again.',
      );
      return;
    }
    let t = performance.now();
    const sourceDir = dirname(file.path);
    const fromPhone = isInside(resolve(ctx.media.dir, UPLOADS_DIR), resolve(file.path));
    const kept = await steps.time('original', async () =>
      originals.stage(await folderReadPath(file), source, ctx.signal),
    );
    if (!kept.ok) {
      fail('original-not-retained', kept.message);
      return;
    }
    const hash = kept.original.sha256;
    const retained: OriginalDescriptor[] = [kept.original];
    const visibleIndices = (list: readonly PptxSlide[] | null) =>
      list?.flatMap((slide, index) => (slide.hidden ? [] : [index])) ?? [];
    time('read', t);
    // What can make a deck's movie here (Session 54, C2): PowerPoint first for its own files, then Keynote.
    const bakers: Baker[] =
      source === 'pdf' || ctx.baker === false || !ctx.ffmpeg
        ? []
        : ctx.baker === 'stand-in'
          ? source === 'pptx'
            ? ['stand-in']
            : []
          : // alpha.28: a .pptx on a Mac never opens PowerPoint or Keynote for its movie (ownReadingOnly).
            ownReadingOnly(source, process.platform)
            ? []
            : onlyAsked(convertersFor(source, process.platform, await findConverters()));
    const onAir = ctx.onAir ?? (() => Promise.resolve(false));
    const canBake = bakers.length > 0 && !(await onAir());
    // A deck where nothing moves comes in as its pictures with no movie at all (Session 56): it is never asked to come
    // in again for animations it has none of.
    const moves =
      canBake && source === 'pptx'
        ? await readPptxDeck(kept.file).then(
            (d) => movieChoice(d.slides).moving.size > 0,
            () => true,
          )
        : true;
    // An unchanged deck needs no more drawing, unless its animations can now be imported.
    const decided = decideEarlier(
      file,
      where,
      'pictures',
      null,
      hash,
      (id) => canBake && moves && !presentations.hasDeckSlides(id),
    );
    if (!decided) {
      told.how = 'skipped';
      return;
    }
    const work = await makeWorkFolder('pictures', ctx.tempDir);
    try {
      let pdf = kept.file;
      /** The deck as PowerPoint, Keynote and Drashti read it: the file, or a phone's copy with dead links. */
      let deckPath = kept.file;
      let converter: Converter | null = null;
      let firstTried: { converter: Converter; reason: string } | null = null;
      let slides: PptxSlide[] | null = null;
      /** The deck as read, for its videos and sounds beside its pictures (Session 54, C2), and why no animations. */
      let deckRead: { deck: PptxDeck; file: string } | null = null;
      const deckIssues: ImportIssue[] = [];
      /** How a .pptx's show runs (alpha.27 loop): looping, and its slides' own timings, by its slides as read. */
      let deckShow: { show: DeckShow; slides: readonly PptxSlide[] } | null = null;
      /** The presentation as the deck's show runs it (alpha.27 loop), before it is written, whichever way it came in. */
      const asShown = (parsed: ParsedPresentation) => {
        if (!deckShow) return;
        const read = deckShow.slides;
        withDeckShow(
          parsed,
          deckShow.show,
          (slide) =>
            slide.deck?.deckAdvanceMs ??
            (slide.documentPage?.ext === 'pptx' || slide.documentPage?.ext === 'key'
              ? read[slide.documentPage.page]?.deck?.transition?.advanceMs
              : null),
        );
      };
      const addDeckFonts = async (parsed: ParsedPresentation, keynoteCopy?: string) => {
        const pptx = source === 'pptx' ? kept.file : keynoteCopy;
        if (pptx) parsed.issues.push(...(await readDeckFontIssues(pptx)));
      };
      /** The PDF's pages, drawn already as the deck's movie was tried (Session 56). */
      let reuse: PicturesResult | null = null;
      if (source !== 'pdf') {
        // A plainly damaged file never reaches Keynote or PowerPoint, which would ask about it in a
        // window nobody sees and stop answering (Session 16).
        const checked = await steps.time('read', () => checkDeck(source, kept.file));
        if (!checked.ok) {
          fail('pictures-damaged', checked.message);
          return;
        }
        slides = checked.slides;
        if (source === 'pptx')
          deckShow = { show: await readDeckShowOf(kept.file), slides: checked.slides ?? [] };
        // A Keynote file's Loop slideshow and self-playing times, as Drashti read them itself (alpha.28, #8).
        else if (checked.show) deckShow = { show: checked.show, slides: checked.slides ?? [] };
        // A deck a phone sent (Session 54, C review): its links to files outside it are dead ends in the copy that
        // PowerPoint, Keynote and Drashti read, so nothing else of this computer's comes in through it.
        let read = checked.deck;
        if (source === 'pptx' && fromPhone) {
          deckPath = join(work, basename(file.path));
          if ((await withoutOutsideLinks(kept.file, deckPath)) > 0) read = await readPptxDeck(deckPath);
        } else if (source === 'pptx') {
          // A deck imported here (security PATH-4): PowerPoint and Keynote open a copy whose links to another
          // computer or the web are dead ends, made only when it has one (an ordinary deck is opened as it is).
          // Drashti's own reading keeps the deck: it follows a link only inside the deck's folder, or on the share
          // that folder is on (followLink).
          const copy = join(work, basename(file.path));
          if ((await withoutRemoteLinks(kept.file, copy)) > 0) deckPath = copy;
        }
        // Still PowerPoint decks use the selected picture converter when there is one, even with movies off.
        let selectedPictureApps: Promise<Converter[]> | undefined;
        const pictureApps = () =>
          (selectedPictureApps ??=
            ctx.converters === false || ctx.converters === 'stand-in'
              ? Promise.resolve([])
              : findConverters().then((found) => onlyAsked(convertersFor(source, process.platform, found))));
        // alpha.28 (the owner: "any time ppt or pdf opens, no other apps should open"): on a Mac a deck's slides are
        // drawn by Quick Look, asked once: a .pptx's per slide where own reading cannot draw (#9), or the whole deck.
        const lookWith = ownReadingOnly(source, process.platform) ? ctx.quickLookPictures : undefined;
        let quickLookRun: Promise<PicturesResult> | null = null;
        const quickLookOnce = lookWith
          ? () =>
              (quickLookRun ??= steps.time('quicklook', () => lookWith(deckPath, join(work, 'quicklook'))))
          : undefined;
        // alpha.28 (#6): on Windows PowerPoint, with no window, draws only the slides own reading cannot, asked once
        // (windows-stills.ts: every other slide hidden in its copy); with no PowerPoint those slides are left out, named.
        const drawSlides = ctx.drawPdf;
        let powerPointRun: Promise<PicturesResult> | null = null;
        const powerPointPictures = powerPointPerSlide(source, process.platform)
          ? (need: readonly number[]) =>
              (powerPointRun ??= pictureApps().then((apps) =>
                apps.includes('powerpoint')
                  ? steps.time('app-pdf', () =>
                      windowsSlidePictures(deckPath, need, read?.slides ?? [], work, {
                        drawPdf: drawSlides,
                        options: {
                          signal: ctx.signal,
                          log: ctx.log && ((line) => ctx.log?.(`Saving as PDF: ${line}`)),
                          refocus: ctx.refocus,
                          started: (pid) => ctx.appStarted?.(pid, 'PowerPoint'),
                          ended: (pid) => ctx.appEnded?.(pid),
                          officeCopies: ctx.officeCopies ?? null,
                          steps,
                        },
                      }),
                    )
                  : { ok: false as const, message: noConverterMessage('pptx') },
              ))
          : undefined;
        // With its animations where PowerPoint or Keynote can make its movie (Session 54, C2).
        t = performance.now();
        const flow = await runDeck(
          {
            source,
            file: deckPath,
            fileName,
            sourcePath: where.sourcePath,
            sourceDir,
            read,
            work,
            bakers,
          },
          {
            ffmpeg: ctx.ffmpeg ?? '',
            onAir,
            // alpha.28: a still .pptx is drawn by Drashti's own reading, PowerPoint and Keynote never opened for it; on
            // Windows PowerPoint (with no window) draws only the slides own reading cannot.
            noPictureConverter: async () =>
              ctx.converters !== 'stand-in' &&
              (source === 'pptx' ||
                ownReadingOnly(source, process.platform) ||
                (await pictureApps()).length === 0),
            signal: ctx.signal,
            slideCount: slides?.length,
            log: ctx.log && ((line) => ctx.log?.(line.startsWith('Deck: ') ? line : `Deck: ${line}`)),
            refocus: ctx.refocus,
            appStarted: ctx.appStarted,
            ended: (pid) => ctx.appEnded?.(pid),
            kept: decided.animate === true,
            ...(ctx.freeBytes ? { freeBytes: ctx.freeBytes } : {}),
            officeCopies: ctx.officeCopies ?? null,
            steps,
            standInLines: ctx.standInLines ?? null,
            standInHold: ctx.standInHold ?? null,
            // The slides that come in as their pictures (Session 56): the PDF the app saved, drawn by the main process.
            drawPdf: ctx.drawPdf,
            ...(source === 'pptx' && quickLookOnce
              ? { slidePictures: quickLookOnce }
              : powerPointPictures
                ? { slidePictures: powerPointPictures }
                : {}),
            // The slides as their pictures at once (Session 56), the ones that move marked as preparing; never in place
            // of pictures asked for again with their animations, which stay untouched until those are made.
            ...(decided.animate
              ? {}
              : {
                  early: async (parsed: ParsedPresentation, indices: number[]) => {
                    parsed.groups
                      .flatMap((g) => g.slides)
                      .forEach((slide, k) => {
                        slide.documentPage = { sha256: hash, ext: source, page: indices[k] ?? k };
                      });
                    asShown(parsed);
                    // A second app trying after the first could not: in place of the first's.
                    const before = early.shown;
                    const wrote = await importPresentation(
                      file,
                      where,
                      'pictures',
                      hash,
                      parsed,
                      before ? { latest: { id: before.id, name: before.name }, choice: 'replace' } : decided,
                      retained,
                      { early: true },
                    );
                    if (wrote) {
                      early.shown = wrote;
                      told.shownMs ??= Math.round(steps.elapsed());
                    }
                  },
                }),
          },
        );
        time('parse', t);
        if (flow.kind === 'baked') {
          const indices = flow.sourceIndices ?? visibleIndices(slides);
          const pages = flow.parsed.groups.flatMap((group) => group.slides);
          for (const [index, slide] of pages.entries()) {
            slide.documentPage = { sha256: hash, ext: source, page: indices[index] ?? index };
          }
          await addDeckFonts(flow.parsed);
          asShown(flow.parsed);
          told.how = 'baked';
          told.slides = slideCount(flow.parsed);
          const earlyShown = early.shown;
          await steps.time('write', () =>
            importPresentation(
              file,
              where,
              'pictures',
              hash,
              flow.parsed,
              decided,
              retained,
              earlyShown ? { after: earlyShown } : undefined,
            ),
          );
          early.done = true;
          told.shownMs ??= Math.round(steps.elapsed());
          return;
        }
        // Asked for its animations in place of its pictures, and they could not be made: the earlier import stays,
        // untouched (Session 54, C review).
        if (decided.animate && decided.latest) {
          record({
            sourcePath: where.sourcePath,
            format: 'pictures',
            outcome: 'skipped',
            name: decided.latest.name,
            target: { kind: 'presentation', id: decided.latest.id },
            counts: NO_COUNTS,
            message: `It could not come in with its animations, so “${decided.latest.name}” was kept as it was: import it again once the reason below is put right.`,
            issues: flow.issues,
          });
          remember(where, file, decided.latest.id);
          return;
        }
        // Cancelled once its slides were shown as their pictures (Session 56): they stay so, said in the report.
        if (flow.cancelled && !early.shown) {
          fail('pictures-cancelled', 'Cancelled while its animations were being made.');
          return;
        }
        deckIssues.push(...flow.issues);
        if (flow.drawn) reuse = flow.drawn;
        if (flow.deck && flow.deckFile) {
          deckRead = { deck: flow.deck, file: flow.deckFile };
        }
        // A Keynote file's or an old .ppt's notes, from the .pptx made of it as it was tried.
        if (!slides && flow.deck) slides = flow.deck.slides;
        // The pictures the app saved while it tried: no need to ask it again.
        if (flow.pdf) {
          pdf = flow.pdf;
          converter = flow.converter;
        }
        // alpha.28 (the owner: "any time ppt or pdf opens, no other apps should open"): on a Mac a .ppt or a .key is
        // drawn by Quick Look, PowerPoint and Keynote never opened.
        const quickLook = !flow.pdf && !flow.drawn ? quickLookOnce : undefined;
        if (quickLook) {
          const looked = await quickLook();
          if (!looked.ok) {
            fail('pictures-not-drawn', looked.message);
            return;
          }
          reuse = looked;
        }
        const apps = flow.pdf || quickLook ? [] : await pictureApps();
        if (flow.pdf || quickLook) {
          // Saved or drawn already.
        } else if (ctx.converters === 'stand-in' && source === 'pptx') {
          // Tests only: saved as PDF as PowerPoint would (Session 26a, so CI can make decks).
          pdf = await steps.time('app-pdf', () => standInPdf(deckPath, slides, work));
          converter = 'powerpoint';
        } else if (apps.length === 0) {
          // Nothing here makes pictures of it: its own videos and sounds come in as media all the same.
          const brought = deckRead ? await importDeckMedia(deckRead, where, work) : 0;
          failed(where, 'pictures', fileName, noConverterMessage(source), [
            {
              severity: 'error',
              code: 'pictures-no-converter',
              message: noConverterMessage(source),
              fix: null,
            },
            noAppIssue({ media: brought }),
          ]);
          return;
        }
        const failures: { converter: Converter; message: string; reason: string }[] = [];
        for (const app of apps) {
          t = performance.now();
          const converted = await convertToPdf(app, deckPath, work, {
            signal: ctx.signal,
            slideCount: slides?.length,
            log: ctx.log && ((line) => ctx.log?.(`Saving as PDF: ${line}`)),
            refocus: ctx.refocus,
            started: (pid) => ctx.appStarted?.(pid, app === 'keynote' ? 'Keynote' : 'PowerPoint'),
            ended: (pid) => ctx.appEnded?.(pid),
            officeCopies: ctx.officeCopies ?? null,
            steps,
          });
          time('parse', t);
          if (converted.ok) {
            converter = app;
            pdf = converted.pdf;
            // The file's own notes when it could be read; otherwise what the app told.
            if (!slides?.some((sl) => sl.notes !== '') && converted.slides) slides = converted.slides;
            break;
          }
          if (converted.cancelled) {
            fail('pictures-cancelled', 'Cancelled while it was being saved as PDF.');
            return;
          }
          failures.push({ converter: app, message: converted.message, reason: converted.reason });
        }
        const first = failures[0];
        if (!converter && !quickLook) {
          const also = failures
            .slice(1)
            .map(
              (f) =>
                ` ${f.converter === 'keynote' ? 'Keynote' : 'PowerPoint'} could not either (${f.reason}).`,
            )
            .join('');
          fail('pictures-not-converted', `${first?.message ?? ''}${also}`);
          return;
        }
        if (first) firstTried = { converter: first.converter, reason: first.reason };
      }
      let editableOriginal = kept.original;
      if ((source === 'ppt' || source === 'key') && pdf !== kept.file) {
        const convertedOriginal = await steps.time('original', () => originals.stage(pdf, 'pdf', ctx.signal));
        if (!convertedOriginal.ok) {
          fail('converted-original-not-retained', convertedOriginal.message);
          return;
        }
        retained.push(convertedOriginal.original);
        editableOriginal = convertedOriginal.original;
        pdf = convertedOriginal.file;
      }
      t = performance.now();
      const drawPdf = ctx.drawPdf;
      // Drawn already as the deck's movie was made (Session 56): its slides shown as these pictures.
      const drawn = reuse ?? (await steps.time('pictures', () => drawPdf(pdf, join(work, 'pages'))));
      time('parse', t);
      if (!drawn.ok) {
        fail('pictures-not-drawn', drawn.message);
        return;
      }
      const notes = slides ? notesForPages(slides, drawn.total) : null;
      const parsed = picturesPresentation(
        fileName,
        drawn,
        drawn.pages.map((p) => notes?.[p.index] ?? ''),
      );
      const editableSlides: readonly PptxSlide[] | null = slides;
      const shownIndices = visibleIndices(editableSlides);
      parsed.groups
        .flatMap((g) => g.slides)
        .forEach((slide, index) => {
          const drawnIndex = drawn.pages[index]?.index ?? index;
          const page =
            source === 'pdf' ||
            editableOriginal.ext === 'pdf' ||
            !editableSlides ||
            drawn.total === editableSlides.length
              ? drawnIndex
              : drawn.total === shownIndices.length
                ? shownIndices[drawnIndex]
                : undefined;
          if (page !== undefined)
            slide.documentPage = { sha256: editableOriginal.sha256, ext: editableOriginal.ext, page };
        });
      parsed.media = parsed.media.map((m, i) => ({
        ...m,
        sourcePath: `${where.sourcePath}#page=${String((drawn.pages[i]?.index ?? i) + 1)}`,
      }));
      // A Keynote soundtrack of several songs, joined into one sound to play across the deck (alpha.28, #8).
      const keySongs =
        deckRead && isKeyDeck(deckRead.deck) ? (deckRead.deck.soundtrack?.parts.length ?? 0) : 0;
      if (deckRead && isKeyDeck(deckRead.deck) && keySongs > 1) {
        const read = { deck: deckRead.deck, file: deckRead.file };
        const joined = await steps.time('deck', () =>
          withJoinedSoundtrack(
            read.deck,
            read.file,
            fileName,
            join(work, 'soundtrack'),
            ctx.ffmpeg ?? null,
            ctx.signal,
          ),
        );
        deckRead = { deck: joined.deck, file: read.file };
        if (!joined.joined) deckIssues.push(soundtrackNotJoinedIssue(keySongs));
      }
      // A .key keeps its soundtrack cue; its other media keep the deck's own playback clock below.
      const keyDeck = deckRead && isKeyDeck(deckRead.deck) ? deckRead.deck : null;
      const pictureDeck = keyDeck ? keySoundtrackOnly(keyDeck, parsed) : deckRead?.deck;
      // The deck's own videos on its pictures' slides, and a sound that starts with its slide (Session 54, C2).
      const added =
        deckRead && pictureDeck && drawn.pages.length === drawn.total
          ? await steps.time('deck', () =>
              addDeckMedia(
                parsed,
                pictureDeck,
                deckRead.file,
                where.sourcePath,
                work,
                ctx.ffmpeg ?? null,
                sourceDir,
              ),
            )
          : { videos: 0, cued: 0, left: 0, unmatched: deckRead ? deckMediaCount(deckRead.deck) : 0 };
      // How many slides are skipped, and how many have builds, whatever the pages' order (C15's review, L2).
      const shown = slides?.filter((sl) => !sl.hidden) ?? [];
      parsed.issues = picturesIssues({
        source,
        converter,
        firstTried,
        ...(source === 'key' && (editableOriginal.ext === 'pptx' || editableOriginal.ext === 'pdf')
          ? { editableSource: editableOriginal.ext }
          : {}),
        hidden:
          slides && shown.length < slides.length && drawn.total === shown.length
            ? slides.length - shown.length
            : 0,
        pages: drawn.pages.length,
        total: drawn.total,
        failed: drawn.failed,
        withNotes: parsed.groups.flatMap((g) => g.slides).filter((sl) => sl.notes !== '').length,
        animated: shown.filter((sl) => sl.animated).length,
        notesUnmatched: slides !== null && notes === null && slides.some((sl) => sl.notes !== ''),
      });
      parsed.issues.splice(1, 0, ...deckIssues, ...picturesMediaIssues(added));
      // A Keynote file's slides come in by its own transitions, the closest Drashti draws (alpha.28, #8).
      if (deckRead && source === 'key') {
        const slidesIn = parsed.groups.flatMap((g) => g.slides);
        const moved = withKeyTransitions(
          parsed,
          deckRead.deck,
          (place) => slidesIn[place]?.documentPage?.page,
        );
        if (moved > 0) parsed.issues.push(keyTransitionsIssue(moved));
        if (keyDeck && drawn.pages.length === drawn.total)
          await steps.time('deck', () =>
            withKeyMedia(
              parsed,
              keyDeck,
              deckRead.file,
              where.sourcePath,
              work,
              ctx.ffmpeg ?? null,
              sourceDir,
              (place) => slidesIn[place]?.documentPage?.page,
            ),
          );
        // Its builds, click by click: Quick Look's pictures of copies of it, as each click leaves the slide (#8).
        const look = ctx.quickLookPictures;
        if (keyDeck && look && ownReadingOnly(source, process.platform)) {
          const keyFile = deckRead.file;
          const lines = await steps.time('deck', () =>
            withKeyBuilds(
              parsed,
              keyDeck,
              keyFile,
              (place) => slidesIn[place]?.documentPage?.page,
              look,
              join(work, 'key-builds'),
              ctx.signal,
            ),
          );
          parsed.issues.push(...lines);
        }
      }
      await addDeckFonts(parsed);
      asShown(parsed);
      told.how = 'pictures';
      told.slides = slideCount(parsed);
      // In place of its slides shown as these pictures while its animations were tried (Session 56).
      const earlyShown = early.shown;
      await steps.time('write', () =>
        importPresentation(
          file,
          where,
          'pictures',
          hash,
          parsed,
          decided,
          retained,
          earlyShown ? { after: earlyShown } : undefined,
        ),
      );
      early.done = true;
      told.shownMs ??= Math.round(steps.elapsed());
    } finally {
      await dropWorkFolder(work);
    }
  };

  /** A Word file's lyrics (Session 26f): read from the zip, its words through the text file's code. */
  const importDocx = async (file: ScannedFile, where: Where) => {
    const fileName = basename(file.path);
    let t = performance.now();
    const read = await readDocx(await folderReadPath(file), file.path);
    t = time('parse', t);
    if (!read.ok) {
      failed(where, 'text', fileName, read.message, [
        { severity: 'error', code: read.code, message: read.message, fix: null },
      ]);
      return;
    }
    const { sha256: hash } = await sha256File(await folderReadPath(file), ctx.signal);
    time('read', t);
    await importPresentation(file, where, 'docx', hash, read.parsed);
  };

  const importText = async (file: ScannedFile, where: Where) => {
    if (extOf(file.path) === 'docx') {
      await importDocx(file, where);
      return;
    }
    const fileName = basename(file.path);
    if (file.size > MAX_TEXT_BYTES) {
      const message = `${fileName} is ${formatBytes(file.size)}. Lyrics files over 5 MB are not read.`;
      failed(where, 'text', fileName, message, [
        { severity: 'error', code: 'too-large', message, fix: null },
      ]);
      return;
    }
    let t = performance.now();
    const bytes = await readFile(await folderReadPath(file), { signal: ctx.signal });
    const hash = sha256(bytes);
    t = time('read', t);
    // Words never hold a zero: a picture, or an old Word file, named as text; or a copy filled up with nothing.
    if (decodeText(bytes).text.includes('\0')) {
      const message =
        'What is inside is not words: it is damaged, or another kind of file named as text. Save its words as plain text again, then import that.';
      failed(where, 'text', fileName, message, [{ severity: 'error', code: 'not-text', message, fix: null }]);
      return;
    }
    const parsed = parseLyricsText(bytes, file.path);
    time('parse', t);
    await importPresentation(file, where, 'text', hash, parsed);
  };

  // ---- playlists ----------------------------------------------------------------------

  /** The presentation a playlist names: imported in this run, or earlier, or found now and imported. */
  const presentationFor = async (
    named: { path: string | null; name: string },
    kind: SourceKind,
    where: Where,
  ): Promise<string | null> => {
    // Playlists store paths as file URLs or percent-encoded paths: compare real paths.
    const item = { ...named, path: named.path ? pathFromReference(named.path) : null };
    const known = () => {
      if (item.path) {
        const byPath = written.byPath.get(normalizePath(item.path));
        if (byPath) return byPath;
        const byName = written.byName.get(nameKey(fileNameOf(item.path)));
        if (byName) return byName;
        return presentations.findBySourceFile(kind, item.path);
      }
      return null;
    };
    const id = known();
    if (id || !item.path) return id;
    // Not imported yet: look for the file (its original path, then by name in the imported folders).
    const name = nameKey(fileNameOf(item.path));
    // A presentation on another computer is never opened (security PATH-3), nor one in a folder macOS mounts from
    // another computer outside the playlist's own, the one chosen and their shares (sec27c SHOULD-2, O19 A): only one of
    // its name found here.
    const candidates = [
      ...(mayLookAt(item.path, openedFor(where)) ? [item.path] : []),
      ...(where.docsByName.get(name) ?? []).map((f) => f.path),
    ];
    for (const path of candidates) {
      const source = await referenceFile(path);
      let size: number;
      try {
        const s = await stat(await folderReadPath(source));
        if (!s.isFile()) continue;
        size = s.size;
      } catch (error) {
        if (error instanceof OutsideImportFolder) skippedOutside(path, formatOf(path), error.message);
        continue;
      }
      const file: ScannedFile = { ...source, size, format: formatOf(path) };
      await importOne(file, { ...where, sourcePath: path, nearby: [dirname(path), ...where.nearby] });
      return known();
    }
    return null;
  };

  /** What a playlist's row says of a presentation not found, until it is (keptPlaces). */
  const NOT_FOUND = 'Not found when the playlist was imported.';
  type NamedPresentation = Extract<ParsedPlaylistItem, { kind: 'presentation' }>;
  const notFound = (item: NamedPresentation, where: Where): ImportIssue => ({
    severity: 'warning',
    code: 'missing-presentation',
    message: `“${item.name}” is in the playlist, but its file was not found${item.path ? ` (${fileNameOf(item.path)})` : ''}. Import it, then import the playlist again.`,
    fix: { kind: 'import-again', sourcePath: where.sourcePath },
  });
  /** A playlist's rows and report line could not be written. */
  const unwrittenPlaylist =
    (where: Where, kind: SourceKind, name: string, at: number) => (error: unknown) => {
      failed(where, reportFormat(kind), name, `Could not write this playlist. ${unwritten(error)}`, [], at);
    };

  /** The same file again: what it could not find then goes into the places kept for it, found now. */
  const findAgain = async (
    where: Where,
    kind: SourceKind,
    doc: ParsedPlaylistDoc,
    ids: readonly string[],
  ) => {
    const named = (lists: readonly ParsedPlaylist[]): NamedPresentation[] =>
      lists.flatMap((l) => [...l.items.filter((i) => i.kind === 'presentation'), ...named(l.children)]);
    const all = named(doc.playlists);
    const found: { place: string; presentation: string; item: NamedPresentation }[] = [];
    const issues: ImportIssue[] = [];
    for (const place of playlists.keptPlaces(ids, NOT_FOUND)) {
      const [item, ...others] = all.filter((i) => i.name === place.label);
      if (!item) continue;
      // Two files under one name: which of them the place is for is not known.
      const sure = others.every((o) => o.path === item.path && o.arrangementRef === item.arrangementRef);
      const presentation = sure ? await presentationFor(item, kind, where) : null;
      if (presentation === null) issues.push(notFound(item, where));
      else found.push({ place: place.id, presentation, item });
    }
    const names = found.slice(0, 3).map((f) => `“${f.item.name}”`);
    const more = found.length > 3 ? ` and ${plural(found.length - 3, 'other', 'others')}` : '';
    const item: NewImportItem = {
      sourcePath: where.sourcePath,
      format: reportFormat(kind),
      counts: NO_COUNTS,
      outcome: found.length > 0 ? 'replaced' : 'skipped',
      name: doc.name,
      target: { kind: 'playlist', id: ids[0] ?? '' },
      message:
        found.length > 0
          ? `Found now, and in ${found.length === 1 ? 'its place' : 'their places'}: ${names.join(', ')}${more}.`
          : 'Already in the library, unchanged since it was imported.',
      issues,
    };
    const at = position++;
    batch.write(
      () => {
        for (const f of found) playlists.fillKeptPlace(f.place, f.presentation, f.item.arrangementRef);
        imports.addItem(ctx.runId, at, item);
      },
      {
        committed: () => {
          addToTotals(totals, item);
        },
        failed: unwrittenPlaylist(where, kind, doc.name, at),
      },
    );
  };

  const importPlaylist = async (where: Where, kind: SourceKind, hash: string, doc: ParsedPlaylistDoc) => {
    const base = { sourcePath: where.sourcePath, format: reportFormat(kind), counts: NO_COUNTS };
    const earlier = playlists.findImported(kind, where.sourcePath);
    const same = earlier.some((e) => e.hash === hash);
    const count = (lists: readonly ParsedPlaylist[]): number =>
      lists.reduce((sum, l) => sum + 1 + count(l.children), 0);
    // One of its playlists deleted here since comes back with the file: it is imported whole.
    const ids = earlier.map((e) => e.id);
    if (same && playlists.stillHere(ids, where.sourcePath) >= count(doc.playlists)) {
      await findAgain(where, kind, doc, ids);
      return;
    }
    // The presentations it names come first (they may need importing now).
    const issues: ImportIssue[] = [...doc.issues];
    const resolved = new Map<ParsedPlaylist['items'][number], string | null>();
    const walk = async (lists: readonly ParsedPlaylist[]) => {
      for (const list of lists) {
        for (const item of list.items) {
          if (item.kind !== 'presentation') continue;
          const id = await presentationFor(item, kind, where);
          resolved.set(item, id);
          if (!id) issues.push(notFound(item, where));
        }
        await walk(list.children);
      }
    };
    await walk(doc.playlists);
    const staged = await stageMedia(doc.media, where);
    const source: ImportSource = {
      kind,
      path: where.sourcePath,
      ref: null,
      importedAt: new Date().toISOString(),
    };
    const at = position++;
    batch.write(
      () => {
        const started = performance.now();
        const media = storeMedia(staged, kind, where);
        const convert = (list: ParsedPlaylist): NewPlaylist => ({
          name: list.name,
          isFolder: list.isFolder,
          ref: list.ref,
          children: list.children.map(convert),
          items: list.items.map((item): NewPlaylistItem => {
            switch (item.kind) {
              case 'presentation': {
                const id = resolved.get(item) ?? null;
                return id
                  ? {
                      kind: 'presentation',
                      presentationId: id,
                      label: item.name,
                      arrangementRef: item.arrangementRef,
                    }
                  : {
                      kind: 'placeholder',
                      label: item.name,
                      hint: NOT_FOUND,
                    };
              }
              case 'media': {
                const id = media.ids[item.media];
                return id
                  ? { kind: 'media', mediaId: id, label: item.name }
                  : { kind: 'placeholder', label: item.name, hint: 'Media not found.' };
              }
              case 'header':
                return { kind: 'header', label: item.name, color: item.color };
              case 'placeholder':
                return { kind: 'placeholder', label: item.name, hint: item.hint };
            }
          }),
        });
        // One changed here since it came in stays, and what the file holds now stands beside it.
        const kept = playlists.makeRoom(kind, where.sourcePath);
        const [one = ''] = kept;
        const stays =
          kept.length === 1
            ? `“${one}” stays as it is in Drashti, with anything changed or added there: what its file holds now came in beside it.`
            : `${plural(kept.length, 'playlist')} stay as they are in Drashti, with anything changed or added there: what their file holds now came in beside them.`;
        const updated = same ? 'Whole again, as its file has it.' : 'Updated from the changed file.';
        const message = kept.length > 0 ? stays : earlier.length > 0 ? updated : null;
        const lists = doc.playlists.map(convert).map((list) => ({
          ...list,
          name: earlier.length > 0 ? freeName(playlists, list.name) : list.name,
        }));
        const counts = playlists.insertTree(lists, source, hash);
        const item: NewImportItem = {
          ...base,
          outcome: kept.length > 0 ? 'kept-both' : earlier.length > 0 ? 'replaced' : 'imported',
          name: doc.name,
          target: counts.ids[0] ? { kind: 'playlist', id: counts.ids[0] } : null,
          counts: { ...NO_COUNTS, playlists: counts.playlists, media: media.count },
          message,
          issues: [
            ...(kept.length > 0
              ? [{ severity: 'warning' as const, code: 'playlist-kept', message: stays, fix: null }]
              : []),
            ...issues,
            ...media.issues,
          ],
        };
        imports.addItem(ctx.runId, at, item);
        time('write', started);
        return { item, marked: media.marked, recovered: media.recovered };
      },
      {
        committed: ({ item, marked, recovered }) => {
          if (recovered.length > 0) ctx.onRecovered?.(recovered);
          addToTotals(totals, item);
          told(marked);
        },
        failed: unwrittenPlaylist(where, kind, doc.name, at),
      },
    );
  };

  /**
   * A props file (Session 55, Part 12: Props are gone from Drashti): left out, and said so in the report, never
   * imported. Props an earlier import kept stay in the library, unseen.
   */
  const skipProps = (where: Where, kind: 'pp6' | 'pp7') => {
    record({
      sourcePath: where.sourcePath,
      format: kind,
      outcome: 'skipped',
      name: basename(where.sourcePath),
      target: null,
      counts: NO_COUNTS,
      message: 'Drashti no longer has props, so this file of props was left out.',
      issues: [],
    });
  };

  // ---- one file ---------------------------------------------------------------------

  const importPp6 = async (file: ScannedFile, where: Where) => {
    if (file.size > MAX_DOCUMENT_BYTES) {
      failed(
        where,
        'pp6',
        basename(file.path),
        `${basename(file.path)} is ${formatBytes(file.size)}, too big to be a presentation.`,
      );
      return;
    }
    let t = performance.now();
    const bytes = await readFile(await folderReadPath(file), { signal: ctx.signal });
    const hash = sha256(bytes);
    t = time('read', t);
    let parsed;
    try {
      parsed = parsePp6(bytes, file.path);
    } catch (error) {
      failed(where, 'pp6', basename(file.path), `Not a .pro6 file Drashti can read. ${unread(file, error)}`);
      return;
    }
    time('parse', t);
    if (parsed.kind === 'presentation' && basename(file.path).toLowerCase() === 'props.pro6')
      skipProps(where, 'pp6');
    else if (parsed.kind === 'presentation')
      await importPresentation(file, where, 'pp6', hash, parsed.presentation);
    else if (parsed.kind === 'playlist') await importPlaylist(where, 'pp6', hash, parsed.playlist);
    else {
      record({
        sourcePath: where.sourcePath,
        format: 'pp6',
        outcome: 'unsupported',
        name: basename(file.path),
        target: null,
        counts: NO_COUNTS,
        message: `Not a presentation or playlist (it holds ${parsed.root}).`,
        issues: [],
      });
    }
  };

  const PP7_LABEL: Record<Pp7Kind, string> = {
    presentation: '.pro file',
    playlist: 'playlist file',
    template: 'theme',
    props: 'props file',
  };

  const importPp7 = async (file: ScannedFile, where: Where, kind: Pp7Kind | null) => {
    if (!kind) {
      record({
        sourcePath: where.sourcePath,
        format: 'pp7',
        outcome: 'unsupported',
        name: basename(file.path),
        target: null,
        counts: NO_COUNTS,
        message: 'Not a presentation, playlist or theme file.',
        issues: [],
      });
      return;
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      failed(
        where,
        'pp7',
        basename(file.path),
        `${basename(file.path)} is ${formatBytes(file.size)}, too big to be a presentation.`,
      );
      return;
    }
    let t = performance.now();
    const bytes = await readFile(await folderReadPath(file), { signal: ctx.signal });
    const hash = sha256(bytes);
    t = time('read', t);
    // A .proplaylist keeps its playlist in a file called "data": name it after the bundle.
    const namePath =
      where.bundle === 'pp7' && basename(file.path) === 'data'
        ? (where.sourcePath.split(BUNDLE_SEP)[0] ?? file.path)
        : file.path;
    let parsed;
    try {
      parsed = parsePp7(bytes, namePath, kind);
    } catch (error) {
      failed(
        where,
        'pp7',
        basename(file.path),
        `Not a ${PP7_LABEL[kind]} Drashti can read. ${unread(file, error)}`,
      );
      return;
    }
    time('parse', t);
    if (parsed.kind === 'presentation')
      await importPresentation(file, where, 'pp7', hash, parsed.presentation);
    else if (parsed.kind === 'props') skipProps(where, 'pp7');
    else await importPlaylist(where, 'pp7', hash, parsed.playlist);
  };

  const importMedia = async (file: ScannedFile, where: Where) => {
    // A previous small item must not keep the library's write lock through a large hash/copy/probe. Small direct
    // imports retain their batching: one commit per short file was much slower on Windows.
    if (file.size >= LARGE_MEDIA_BYTES) commit();
    const t = performance.now();
    const early = ahead.get(file);
    const read = await early?.stage;
    ahead.delete(file);
    const stage = read && (read.ok || !early?.stop.signal.aborted) ? read : await stageFile(file);
    if (!stage.ok) ctx.signal?.throwIfAborted();
    time('media', t);
    if (!stage.ok) {
      failed(where, 'media', basename(file.path), stage.issue.message, [stage.issue]);
      return;
    }
    const at = position++;
    batch.write(
      () => {
        const result = ctx.media.addStaged(
          stage.staged,
          { kind: 'media', path: file.path },
          comingOf(file)?.id,
          ctx.askedAt,
        );
        const item: NewImportItem = {
          sourcePath: where.sourcePath,
          format: 'media',
          outcome: result.outcome,
          name: result.addedAs ?? result.name,
          target: { kind: 'media', id: result.mediaId },
          counts: result.outcome === 'imported' ? { ...NO_COUNTS, media: 1 } : NO_COUNTS,
          message: result.outcome === 'skipped' ? `Already in the media library as “${result.name}”.` : null,
          // What cannot play: converted by itself (Session 50), or offered for Convert.
          issues: playIssues(basename(file.path), result),
        };
        imports.addItem(ctx.runId, at, item);
        return { item, recovered: result.recovered ? [result.mediaId] : [] };
      },
      {
        committed: ({ item, recovered }) => {
          if (recovered.length > 0) ctx.onRecovered?.(recovered);
          addToTotals(totals, item);
        },
        failed: (error) => {
          failed(where, 'media', basename(file.path), `Could not add this file. ${unwritten(error)}`, [], at);
        },
      },
    );
  };

  const coming = new Map(
    (ctx.coming ?? []).flatMap((c) =>
      [c.path, ...(c.held ? [c.held] : [])].map((path) => [resolve(path), c]),
    ),
  );
  const comingOf = (file: ScannedFile) => coming.get(resolve(file.path));
  const stageFile = (file: ScannedFile, signal = ctx.signal) =>
    ctx.media.stage(
      file.path,
      ctx.options.maxVideoHeight,
      signal,
      file.folderRoot,
      file.size,
      comingOf(file)?.held,
    );
  /**
   * Media files read and copied before their turn (alpha.33); each is written to the library in its turn. One stopped
   * as something went up is read again then.
   */
  const ahead = new Map<ScannedFile, { stage: ReturnType<typeof stageFile>; stop: AbortController }>();
  /**
   * Begins the next of `files` after `at`, so that with the one whose turn it is as many go at once as may now; with
   * something up, only that one goes on.
   */
  const lookAhead = async (files: readonly ScannedFile[], at: number, over: AbortSignal) => {
    const most = await atOnce();
    if (over.aborted) return;
    if (most === 1) {
      for (const [file, { stop }] of ahead) if (file !== files[at]) stop.abort();
      return;
    }
    for (const file of files.slice(at + 1, at + most)) {
      if (file.format !== 'media' || ahead.has(file)) continue;
      const going = [...ahead.keys()].reduce((sum, { size }) => sum + size, files[at]?.size ?? 0);
      if (!ctx.media.takesBeside(file.size, going)) return;
      const stop = new AbortController();
      const stage = stageFile(file, ctx.signal ? AbortSignal.any([ctx.signal, stop.signal]) : stop.signal);
      // What went wrong with it is told in its turn.
      stage.catch(() => undefined);
      ahead.set(file, { stage, stop });
    }
  };

  const docsIndex = (files: readonly ScannedFile[]) => {
    const map = new Map<string, ScannedFile[]>();
    for (const f of files) {
      if (f.format !== 'pp6' && f.format !== 'pp7' && f.format !== 'text') continue;
      const key = nameKey(basename(f.path));
      map.set(key, [...(map.get(key) ?? []), f]);
    }
    return map;
  };

  const importBundle = async (file: ScannedFile, where: Where, kind: 'pp6' | 'pp7') => {
    // No program makes a bundle of bundles: a small file of them within each other would fill the disk, or never end.
    if (where.bundle) {
      failed(
        where,
        kind,
        basename(file.path),
        'A bundle inside another bundle is not opened: save it as a file of its own, then import that.',
      );
      return;
    }
    commit();
    const temp = await makeWorkFolder('bundle', ctx.tempDir);
    try {
      let extracted;
      try {
        extracted = await extractZip(await folderReadPath(file), temp, {
          maxBytes: Math.max(0, diskFreeBytes(temp) - 2 * 1024 ** 3),
          ...(ctx.signal ? { signal: ctx.signal } : {}),
        });
      } catch (error) {
        if (ctx.signal?.aborted) throw error;
        failed(where, kind, basename(file.path), `Could not open the bundle. ${unread(file, error)}`);
        return;
      }
      const inner = await scanPaths([temp]);
      if (inner.files.length + extracted.skipped.length === 0)
        failed(where, kind, basename(file.path), 'There is nothing in this bundle.');
      const docs = docsIndex(inner.files);
      for (const f of sortForImport(inner.files)) {
        // Told on, not left quietly: with part of its songs a bundle is not done.
        ctx.signal?.throwIfAborted();
        if (ctx.isCancelled?.()) break;
        const rel = relative(temp, f.path).split(sep).join('/');
        await importOne(f, {
          sourcePath: `${where.sourcePath}${BUNDLE_SEP}${rel}`,
          nearby: [dirname(f.path), temp],
          mediaByName: inner.mediaByName,
          docsByName: docs,
          bundle: kind,
        });
        maybeCommit();
      }
      if (extracted.skipped.length > 0) {
        failed(
          where,
          kind,
          basename(file.path),
          'Some files in the bundle were not read: import them on their own.',
          extracted.skipped.map((s) => ({
            severity: 'warning' as const,
            code: 'bundle-entry',
            message: `${s.name}: ${s.reason}.`,
            fix: null,
          })),
        );
      }
    } finally {
      // Staged media is already copied into the media folder; the unpacked files can go.
      commit();
      await dropWorkFolder(temp);
    }
  };

  // ---- what an admin loads: books (Shastra until alpha.15; and, later, calendars and quotes) -----

  const importShastra = (where: Where, fileName: string, hash: string, raw: unknown) => {
    const read = readShastraFile(raw);
    if (!read.ok) {
      failed(where, 'shastra', fileName, read.message);
      return;
    }
    // In one form, NFC (Sessions 31–36, I18N-6).
    const text = nfcDeep(read.text);
    const at = position++;
    batch.write(
      () => {
        const started = performance.now();
        const loaded = new ShastraRepo(ctx.db).load(
          text,
          { path: where.sourcePath, hash },
          storedTranslitStyle(ctx.db),
        );
        const issues: ImportIssue[] = read.notes.map((n) => ({
          severity: n.severity,
          code: 'shastra-note',
          message: n.message,
          fix: null,
        }));
        if (loaded.made.translit > 0 || loaded.made.script > 0)
          issues.push({
            severity: 'info',
            code: 'shastra-made',
            message: [
              loaded.made.translit > 0 ? `transliteration for ${loaded.made.translit} items` : '',
              loaded.made.script > 0 ? `Sanskrit in its other script for ${loaded.made.script} items` : '',
            ]
              .filter((x) => x !== '')
              .join(' and ')
              .replace(/^./u, (c) => c.toUpperCase())
              .concat(' made by Drashti (marked as made).'),
            fix: null,
          });
        const first = text.items[0]?.number ?? text.sections[0]?.items[0]?.number ?? 1;
        const item: NewImportItem = {
          sourcePath: where.sourcePath,
          format: 'shastra',
          outcome:
            loaded.outcome === 'added' ? 'imported' : loaded.outcome === 'updated' ? 'replaced' : 'skipped',
          name: `${text.name} (${text.abbreviation})`,
          target: { kind: 'shastra', id: loaded.textId },
          counts: NO_COUNTS,
          message:
            loaded.outcome === 'unchanged'
              ? 'Already loaded, unchanged since.'
              : `${loaded.outcome === 'updated' ? 'Updated' : 'Loaded'}: ${loaded.items} items${
                  loaded.sections > 0 ? ` in ${loaded.sections} sections` : ''
                }. Find a passage in Books by typing its reference${
                  loaded.sections > 0 ? '' : `, for example “${text.abbreviation} ${first}”`
                }.`,
          issues: loaded.outcome === 'unchanged' ? [] : issues,
        };
        imports.addItem(ctx.runId, at, item);
        time('write', started);
        return item;
      },
      {
        committed: (item) => {
          addToTotals(totals, item);
        },
        failed: (error) => {
          failed(where, 'shastra', fileName, `Could not load this book. ${unwritten(error)}`, [], at);
        },
      },
    );
  };

  const importCalendar = (where: Where, fileName: string, hash: string, raw: unknown) => {
    const read = readCalendarFile(raw);
    if (!read.ok) {
      failed(where, 'calendar', fileName, read.message);
      return;
    }
    // In one form, NFC (Sessions 31–36, I18N-6).
    const calendar = nfcDeep(read.calendar);
    const at = position++;
    batch.write(
      () => {
        const started = performance.now();
        const loaded = new CalendarRepo(ctx.db).load(calendar, { path: where.sourcePath, hash });
        const issues: ImportIssue[] = read.issues.map((n) => ({
          severity: 'warning',
          code: 'calendar-note',
          message: n.message,
          fix: null,
        }));
        if (loaded.overlapping > 0)
          issues.push({
            severity: 'info',
            code: 'calendar-overlap',
            message: `${String(loaded.overlapping)} of its dates ${loaded.overlapping === 1 ? 'is' : 'are'} in another calendar too: this one is used for them now.`,
            fix: null,
          });
        const item: NewImportItem = {
          sourcePath: where.sourcePath,
          format: 'calendar',
          outcome:
            loaded.outcome === 'added' ? 'imported' : loaded.outcome === 'updated' ? 'replaced' : 'skipped',
          name: calendar.name,
          target: { kind: 'calendar', id: loaded.calendarId },
          counts: NO_COUNTS,
          message:
            loaded.outcome === 'unchanged'
              ? 'Already loaded, unchanged since.'
              : `${loaded.outcome === 'updated' ? 'Updated' : 'Loaded'}: ${counted(loaded.days, 'day')}, ${loaded.firstDate} to ${loaded.lastDate}${
                  loaded.festivals > 0 ? `, with ${counted(loaded.festivals, 'festival')}` : ''
                }. Today's Samvat date shows in the operator window, and wherever a stage layout or a message shows it.`,
          issues: loaded.outcome === 'unchanged' ? [] : issues,
        };
        imports.addItem(ctx.runId, at, item);
        time('write', started);
        return item;
      },
      {
        committed: (item) => {
          addToTotals(totals, item);
        },
        failed: (error) => {
          failed(where, 'calendar', fileName, `Could not load this calendar. ${unwritten(error)}`, [], at);
        },
      },
    );
  };

  /** A JSON file: what it says it is decides how it is read. */
  const importJson = async (file: ScannedFile, where: Where) => {
    const fileName = basename(file.path);
    if (file.size > MAX_DOCUMENT_BYTES) {
      failed(where, 'unknown', fileName, `${fileName} is ${formatBytes(file.size)}, too big to load.`);
      return;
    }
    const bytes = await readFile(await folderReadPath(file), { signal: ctx.signal });
    const hash = sha256(bytes);
    let raw: unknown;
    try {
      raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/u, ''));
    } catch (error) {
      failed(where, 'unknown', fileName, `Not a JSON file Drashti can read. ${unread(file, error)}`);
      return;
    }
    const format = typeof raw === 'object' && raw !== null ? (raw as { format?: unknown }).format : undefined;
    if (format === SHASTRA_FORMAT) {
      importShastra(where, fileName, hash, raw);
      return;
    }
    if (format === CALENDAR_FORMAT) {
      importCalendar(where, fileName, hash, raw);
      return;
    }
    record({
      sourcePath: where.sourcePath,
      format: 'unknown',
      outcome: 'unsupported',
      name: fileName,
      target: null,
      counts: NO_COUNTS,
      message:
        'A JSON file that is not a book or a calendar Drashti knows (see docs/shastra-format.md and docs/calendar-format.md).',
      issues: [],
    });
  };

  const skippedOutside = (path: string, format: ImportFormat, message: string) => {
    if (skippedPaths.has(path)) return;
    skippedPaths.add(path);
    record({
      sourcePath: path,
      format,
      outcome: 'skipped',
      name: basename(path),
      target: null,
      counts: NO_COUNTS,
      message,
      issues: [{ severity: 'warning', code: 'outside-import-folder', message, fix: null }],
    });
  };

  async function importOne(file: ScannedFile, where: Where): Promise<void> {
    try {
      await folderReadPath(file);
    } catch (error) {
      if (!(error instanceof OutsideImportFolder)) throw error;
      skippedOutside(where.sourcePath, file.format, error.message);
      return;
    }
    const name = basename(file.path).toLowerCase();
    const ext = extOf(file.path);
    // Simple Mode (Session 55, Part 18): what its one playlist plays, nothing else (lyrics, the other program's files,
    // a Shastra text or a calendar), each said.
    if (ctx.options.simple === true && file.format !== 'media' && file.format !== 'pictures') {
      record({
        sourcePath: where.sourcePath,
        format: file.format,
        outcome: 'unsupported',
        name: basename(file.path),
        target: null,
        counts: NO_COUNTS,
        message: SIMPLE_IMPORT_LEFT_OUT,
        issues: [],
      });
      return;
    }
    if (ext === 'json') {
      await importJson(file, where);
      return;
    }
    // A picture Drashti does not read (Session 55, Part 5: JPEG XL, SVG, a camera's raw picture) says why.
    const unreadPicture = unreadPictureWords(ext);
    const byExtension = ownOf(SUPPORT_EXTENSIONS, ext);
    const support =
      ownOf(SUPPORT_FILES, name) ??
      (byExtension ? { format: 'unknown' as const, message: byExtension } : null) ??
      (unreadPicture ? { format: 'unknown' as const, message: unreadPicture } : null) ??
      (ext === '' && basename(dirname(file.path)) === 'Configuration' && basename(file.path) !== 'Props'
        ? { format: 'pp7' as const, message: 'Settings are set up again in Drashti (see the audit report).' }
        : null);
    if (support) {
      record({
        sourcePath: where.sourcePath,
        format: support.format,
        outcome: 'unsupported',
        name: basename(file.path),
        target: null,
        counts: NO_COUNTS,
        message: support.message,
        issues: [],
      });
      return;
    }
    switch (file.format) {
      case 'kirtan-bundle':
        commit();
        await importKirtanBundle({
          options: ctx.options,
          db: ctx.db,
          media: ctx.media,
          path: await folderReadPath(file),
          sourcePath: where.sourcePath,
          ...(ctx.tempDir ? { tempDir: ctx.tempDir } : {}),
          ...(ctx.freeBytes ? { freeBytes: ctx.freeBytes } : {}),
          ...(ctx.signal ? { signal: ctx.signal } : {}),
          ...(ctx.isCancelled ? { isCancelled: ctx.isCancelled } : {}),
          write: async (apply, sourcePath) => {
            const at = position++;
            batch.write(
              () => {
                const item = apply();
                imports.addItem(ctx.runId, at, item);
                return item;
              },
              {
                committed: (item) => {
                  addToTotals(totals, item);
                  if (
                    item.target?.kind === 'presentation' &&
                    (item.outcome === 'imported' || item.outcome === 'replaced')
                  )
                    tellWrote({ presentationId: item.target.id, replaced: item.outcome === 'replaced' });
                },
                failed: (error) =>
                  failed(
                    { ...where, sourcePath },
                    'kirtan-bundle',
                    basename(file.path),
                    `Could not import this kirtan. ${unwritten(error)}`,
                    [],
                    at,
                  ),
              },
            );
            maybeCommit();
            await giveWay();
          },
        });
        commit();
        return;
      case 'text':
        await importText(file, where);
        return;
      case 'media':
        await importMedia(file, where);
        return;
      case 'pictures':
        await importPictures(file, where);
        return;
      case 'pp6':
        if (ext === 'pro6x' || ext === 'pro6plx') await importBundle(file, where, 'pp6');
        else await importPp6(file, where);
        return;
      case 'pp7':
        if (ext === 'probundle' || ext === 'proplaylist') await importBundle(file, where, 'pp7');
        else await importPp7(file, where, pp7KindOf(file.path));
        return;
      default: {
        if (where.bundle === 'pp7' && name === 'data') {
          await importPp7(file, where, 'playlist');
          return;
        }
        record({
          sourcePath: where.sourcePath,
          format: 'unknown',
          outcome: 'unsupported',
          name: basename(file.path),
          target: null,
          counts: NO_COUNTS,
          message: ext
            ? `Drashti doesn’t read .${ext} files. Save it in a supported format and import it again.`
            : 'This file has no extension Drashti can read. Add its file extension and import it again.',
          issues: [],
        });
      }
    }
  }

  // ---- the run ---------------------------------------------------------------------

  try {
    imports.startRun(ctx.runId, ctx.paths, ctx.options);
    progress('scanning', 0, 0, null, true);
    const scanStarted = performance.now();
    const scan = await scanPaths(ctx.paths, { skip: ctx.skipDir, signal: ctx.signal });
    time('scan', scanStarted);
    folderRoots = scan.folderRoots;
    explicitFiles = scan.explicitFiles;
    const top: Omit<Where, 'sourcePath' | 'nearby'> = {
      mediaByName: scan.mediaByName,
      docsByName: docsIndex(scan.files),
    };
    for (const skipped of scan.skipped) skippedOutside(skipped.path, formatOf(skipped.path), skipped.message);
    for (const m of scan.missing) {
      record({
        sourcePath: m.path,
        format: 'unknown',
        outcome: 'failed',
        name: basename(m.path),
        target: null,
        counts: NO_COUNTS,
        message: m.message,
        issues: [
          {
            severity: 'error',
            code: 'not-found',
            message: `${m.path}: ${m.message}`,
            fix: { kind: 'import-again', sourcePath: m.path },
          },
        ],
      });
    }

    // A followed folder's files are taken in the folder's own order: each joins its playlist as soon as it is in.
    const files =
      ctx.options.automatic && scan.files.every(({ format }) => format === 'media' || format === 'pictures')
        ? scan.files
        : sortForImport(scan.files);
    // "Song.txt" beside "song.txt", as a stick from Linux has them: two files, though a playlist may name either.
    const seen = new Set<string>();
    const twins = new Set<string>();
    for (const { path } of files) {
      const key = normalizePath(path);
      if (seen.has(key)) twins.add(key);
      seen.add(key);
    }
    const total = files.length;
    let done = 0;
    let status: ImportRunStatus = ctx.signal?.aborted ? 'cancelled' : 'done';
    progress('importing', 0, total, null, true);
    ctx.way?.loop(true);
    for (const [at, file] of files.entries()) {
      if (ctx.isCancelled?.()) {
        status = 'cancelled';
        break;
      }
      progress('importing', done, total, basename(file.path));
      const where: Where = { ...top, sourcePath: file.path, nearby: [dirname(file.path)] };
      // A playlist may have imported this presentation already, for its own sake.
      const key = normalizePath(file.path);
      if (written.byPath.has(key) && !twins.has(key)) {
        done++;
        continue;
      }
      const over = new AbortController();
      let looking: ReturnType<typeof setInterval> | undefined;
      if (ctx.wide && (ahead.size > 0 || files[at + 1]?.format === 'media')) {
        const look = () => lookAhead(files, at, over.signal);
        await look();
        // Again as it goes: large ones join once the first of them says how fast the disk is, and stop as something
        // goes up.
        looking = setInterval(() => void look(), LOOK_AHEAD_MS);
      }
      try {
        await importOne(file, where);
      } catch (error) {
        // Stopped in the middle of a file (a bundle being unpacked): the file did not fail.
        if (ctx.signal?.aborted || ctx.isCancelled?.()) {
          status = 'cancelled';
          break;
        }
        if (error instanceof OutsideImportFolder)
          skippedOutside(where.sourcePath, file.format, error.message);
        else
          failed(
            where,
            file.format,
            basename(file.path),
            `Could not import this file. ${unread(file, error)}`,
          );
      } finally {
        over.abort();
        clearInterval(looking);
      }
      done++;
      if (file.format === 'kirtan-bundle' && (ctx.signal?.aborted || ctx.isCancelled?.())) {
        status = 'cancelled';
        break;
      }
      maybeCommit();
      await giveWay();
    }
    // From here on the import writes little: the main process need not wait for it to give way.
    ctx.way?.loop(false);

    commit();

    const message =
      status === 'cancelled'
        ? `Cancelled after ${done} of ${total} files.`
        : scan.truncated
          ? `Stopped after ${total.toLocaleString('en')} files. Import the rest in smaller parts.`
          : total + scan.missing.length + scan.skipped.length === 0
            ? 'There was nothing to bring in: no files were found there.'
            : null;
    imports.finishRun(ctx.runId, status, totals, message);
    if (timings) {
      for (const key of Object.keys(timings) as (keyof ImportTimings)[])
        timings[key] = Math.round(timings[key] ?? 0);
      timings.total = Math.round(performance.now() - runStarted);
      timings.commits = batch.commits;
    }
    progress('finished', done, total, null, true);
  } finally {
    // Read before their turn, which never came (cancelled): nothing names them, so they do not stay on the disk.
    for (const { stage } of ahead.values()) await ctx.media.letGo(await stage.catch(() => null));
    // Whatever happens, never leave a group of writes open: files written so far are whole
    // (each is its own savepoint), so they are kept.
    if (batch.isOpen) commit();
  }
  const summary = imports.summary(ctx.runId);
  if (!summary) throw new Error('The import run disappeared from the library.');
  return summary;
}
