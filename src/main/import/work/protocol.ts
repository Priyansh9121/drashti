import type { ReadCaptionFile } from '../media/video-captions';
import type { DisplayCandidate, DisplayResult } from '../../media/pictures/display-copies';
import type { KirtanBundleExportResult } from '../../../shared/library/kirtan-bundles';
import type {
  ImportOptions,
  ImportProgress,
  ImportRunSummary,
  ImportTimings,
} from '../../../shared/library/import';
import type { PicturesResult } from '../../../shared/slides/pictures';
import type { HevcKinds } from '../../convert/plan/plays-hevc';

/* Messages between the main process and the import worker (a utility process). */

export interface ExportKirtansMessage {
  type: 'export-kirtans';
  requestId: string;
  dbFile: string;
  mediaDir: string;
  schemaVersion: number;
  presentationIds: string[];
  output: string;
  includeMedia: boolean;
}

/** A file with its row in the library already, playing from where it lies (instant/coming-media.ts). */
export interface ComingFile {
  id: string;
  /** Where it lies. */
  path: string;
  /** Drashti's own clone of it, if one could be made. */
  held: string | null;
}

export interface StartMessage {
  type: 'start';
  /** Import files and folders, or relink missing media from a folder (paths[0]). */
  job: 'import' | 'relink';
  runId: string;
  paths: string[];
  options: ImportOptions;
  /** Relink: only these missing media items (default: all). */
  mediaIds?: string[];
  /** Files of this import that have their rows already. */
  coming?: ComingFile[];
  /** When it was asked for (an ISO time): a file deleted since stays deleted. */
  askedAt?: string;
  /** The library database (already migrated by the main process). */
  dbFile: string;
  mediaDir: string;
  /** Drashti's own data folder: never imported from. */
  userDataDir: string;
  /** The schema version the main process opened; the worker refuses any other. */
  schemaVersion: number;
  /**
   * Whether Keynote or PowerPoint may be asked to save files as PDF (tests can say no), or 'stand-in':
   * tests only, a stand-in saves PowerPoint files as PDF (./stand-in-converter.ts).
   */
  converters?: boolean | 'stand-in';
  /**
   * Whether a PowerPoint or Keynote deck comes in with its animations where PowerPoint or Keynote can make them
   * (Session 54, C2; tests can say no), or 'stand-in': tests only, a stand-in makes the movie (deck/keynote/stand-in-baker.ts).
   */
  baker?: boolean | 'stand-in';
  /**
   * The bundled FFmpeg (Session 50): each video and sound is read with it at import, and what Drashti's
   * player cannot play is marked to be converted by itself. Null or left out where it is missing.
   */
  ffmpeg?: string | null;
  /**
   * Whether this computer plays HEVC video (Session 51), as Chromium said (convert/plan/plays-hevc.ts); null or left out
   * while it is not known. Where it cannot, an import converts HEVC by itself.
   */
  playsHevc?: boolean | null;
  /**
   * HEVC's other kinds (Session 60, x36: Main 10, and 4:2:2, 4:4:4 or 12-bit), as Chromium said with that answer; null
   * or left out while not known (then every kind is as playsHevc says).
   */
  hevcKinds?: HevcKinds | null;
  /** Tests only (Session 56's timing check): the stand-in's movie this many lines high (else 180). */
  standInLines?: number | null;
  /** Tests only (the timing check): only these apps make a deck's movie or PDF, in this order (else every one here). */
  deckApps?: ('powerpoint' | 'keynote')[] | null;
  /** Tests only (Session 56): the stand-in makes its movie only once this file is there (a deck seen preparing). */
  standInHold?: string | null;
}

export interface CancelMessage {
  type: 'cancel';
  runId: string;
}

/** A PDF drawn as pictures by the main process (the worker cannot open a window), for its request. */
export interface DrawnMessage {
  type: 'drawn';
  requestId: string;
  result: PicturesResult;
}

/** Whether the stream is on air or recording now (Session 54, C2), for its 'ask-on-air' of this id. */
export interface OnAirMessage {
  type: 'on-air';
  requestId: string;
  onAir: boolean;
}

/** Whether files may be read several at once now, for its 'ask-wide' of this id. */
export interface WideMessage {
  type: 'wide';
  requestId: string;
  wide: boolean;
}

/**
 * The main process is about to write to the library (an operator's edit; Session 16): the import
 * gives way between files, answering 'gave-way' with its group committed, and waits for 'go-on'.
 */
export interface GiveWayMessage {
  type: 'give-way';
  id: string;
}

/** The main process has written: the import may carry on (for the 'gave-way' of this id). */
export interface GoOnMessage {
  type: 'go-on';
  id: string;
}

/** Nothing more is asked of the process: it ends itself. */
export interface EndMessage {
  type: 'end';
}

export type ToWorker =
  | { type: 'display-prepared'; requestId: string; result: DisplayResult }
  | { type: 'read-captions'; requestId: string; file: string }
  | ExportKirtansMessage
  | StartMessage
  | CancelMessage
  | DrawnMessage
  | GiveWayMessage
  | GoOnMessage
  | OnAirMessage
  | WideMessage
  | EndMessage;

export type FromWorker =
  | { type: 'prepare-display'; requestId: string; candidate: DisplayCandidate }
  | { type: 'read-captions'; requestId: string; result: ReadCaptionFile }
  | { type: 'exported-kirtans'; requestId: string; result: KirtanBundleExportResult }
  | { type: 'progress'; progress: ImportProgress }
  /** Draw this PDF's pages as pictures into `outDir` (Session 15); the answer comes as 'drawn'. */
  | { type: 'draw-pdf'; requestId: string; pdf: string; outDir: string; readPageText?: boolean }
  /** Draw this deck's slides as pictures by macOS's Quick Look into `outDir` (alpha.28); the answer comes as 'drawn'. */
  | { type: 'quicklook'; requestId: string; file: string; outDir: string }
  /** Is the stream on air or recording (Session 54, C2: no deck's movie is made then)? The answer comes as 'on-air'. */
  | { type: 'ask-on-air'; requestId: string }
  /** Is nothing up, on air or recording: may files be read several at once (alpha.33)? The answer comes as 'wide'. */
  | { type: 'ask-wide'; requestId: string }
  /** A group of an automatic import's files is in the library, with what the report says of each (alpha.33). */
  | { type: 'came'; runId: string }
  /** A presentation committed; `mediaChanged`: media other presentations show changed with it (F1, alpha.27). */
  | { type: 'wrote'; runId: string; presentationId: string; replaced: boolean; mediaChanged?: true }
  /** Files the import gave start and end points or markers (Session 54), once their group is committed. */
  | { type: 'marked'; runId: string; mediaIds: string[] }
  /**
   * The run's end. `shownChanged`: media other presentations show changed since its last 'wrote' (F6, alpha.27), so its
   * end may have changed presentations no 'wrote' named.
   */
  | {
      type: 'finished';
      run: ImportRunSummary;
      timings?: ImportTimings;
      shownChanged?: boolean;
      recoveredMediaIds?: string[];
    }
  /** A line for Drashti's log (Keynote and PowerPoint's steps, Session 16). */
  | { type: 'log'; level: 'info' | 'warn'; message: string }
  /** Keynote or PowerPoint took the front with a message: Drashti's window should have it back. */
  | { type: 'refocus' }
  /** Drashti started Keynote or PowerPoint itself (Session 31), and when the deck is done with it. */
  | { type: 'app-started'; pid: number; app: 'PowerPoint' | 'Keynote' }
  | { type: 'app-ended'; pid: number }
  /** The library is free for the main process's write (`waiting`: the import waits for 'go-on'). */
  | { type: 'gave-way'; id: string; waiting: boolean }
  | { type: 'failed'; runId: string; message: string };
