import { z } from 'zod';
import { daysSchema, hhmmSchema } from '../calendar/schedule';
import { cutText, plural } from '../words/text';

/*
 * Scheduled backups (Session 14). On chosen days at a time (like the arti),
 * Drashti backs the library up into a folder an admin picks: a USB drive or
 * another disk, never inside Drashti's own data folder. They go into a
 * folder of their own there, "Drashti scheduled backups", beside one shared
 * media folder: media files are named by their hash, so each is copied once
 * and every backup lists the ones it needs. The last few are kept, and older
 * ones Drashti made there are removed (nothing else), with any media file no
 * kept backup still needs. A backup never slows the show: it runs in a
 * process of its own at the lowest priority, at a limited speed, and waits
 * while the stream is on air or recording. A time when the folder is not
 * there (the USB drive is out) is skipped, with a warning in the status bar.
 * A time missed while Drashti was closed is not run late. A scheduled backup
 * restores like one made by hand (File > Restore Library…).
 */

/** The folder Drashti makes in the chosen folder, holding the scheduled backups and their shared media. */
export const SCHEDULED_FOLDER = 'Drashti scheduled backups';

export const BACKUP_KEEP_DEFAULT = 7;
export const BACKUP_KEEP_MAX = 60;

export interface BackupSchedule {
  /** Off: kept, but nothing runs. */
  enabled: boolean;
  /** The folder chosen (a USB stick or another drive), or null until one is. */
  folder: string | null;
  /** Every week on these days (0 Sunday … 6 Saturday). */
  days: number[];
  /** "HH:MM", this computer's time. */
  time: string;
  /** How many of the scheduled backups to keep there. */
  keep: number;
  /** With the media (pictures, videos and sounds), copied once into the shared folder. */
  media: boolean;
}

export const NO_BACKUP_SCHEDULE: BackupSchedule = {
  enabled: false,
  folder: null,
  days: [0, 1, 2, 3, 4, 5, 6],
  time: '23:00',
  keep: BACKUP_KEEP_DEFAULT,
  media: true,
};

const schedule = z.object({
  enabled: z.boolean(),
  folder: z.string().min(1).max(4096).nullable(),
  days: daysSchema.refine((d) => d.length > 0, 'Choose at least one day.'),
  time: hhmmSchema,
  keep: z.number().int().min(1).max(BACKUP_KEEP_MAX),
  media: z.boolean(),
});
export const backupScheduleSchema = schedule
  .strict()
  .refine((s) => !s.enabled || s.folder !== null, { message: 'Choose the folder to back up into.' });

const eachKept = z.object({
  enabled: schedule.shape.enabled.catch(NO_BACKUP_SCHEDULE.enabled),
  folder: schedule.shape.folder.catch(NO_BACKUP_SCHEDULE.folder),
  days: schedule.shape.days.catch(NO_BACKUP_SCHEDULE.days),
  time: schedule.shape.time.catch(NO_BACKUP_SCHEDULE.time),
  // Never fewer than were asked for: the others would be deleted.
  keep: schedule.shape.keep.catch(BACKUP_KEEP_MAX),
  media: schedule.shape.media.catch(NO_BACKUP_SCHEDULE.media),
});

/** The schedule as kept (alpha.31): what a later Drashti added to it, or a value only that one knows, stops no backup. */
export function keptBackupSchedule(raw: unknown): BackupSchedule {
  const { data } = eachKept.safeParse(raw);
  return data && (!data.enabled || data.folder !== null) ? data : NO_BACKUP_SCHEDULE;
}

/** How a scheduled time went. */
export interface BackupRun {
  /** The time it was for (ms since the epoch, this computer's clock). */
  at: number;
  /** When it ended. */
  endedAt: number;
  outcome: 'done' | 'skipped' | 'failed';
  /** In words: where it went, or why it was skipped or stopped. */
  message: string;
  /** Media files copied this time, of those the backup lists. */
  copied?: number;
  files?: number;
  /** A finished backup that had to leave out original documents (alpha.15) or media (alpha.31): which, in words. */
  leftOut?: string;
  /** An older backup that cannot be read, so nothing was cleared from the shared media (alpha.31): which, in words. */
  older?: string;
}

/** A retained original document a backup left out, as the operator knows it (alpha.15). */
export interface LeftOutName {
  ext: string;
  /** The presentation made from it, or the file it came from; none when neither is known. */
  name?: string;
}

const leftOutLabel = ({ ext, name }: LeftOutName): string =>
  name ? `“${name}”` : ext === 'pdf' ? 'a PDF' : ext === 'key' ? 'a Keynote file' : 'a PowerPoint file';

/**
 * Original documents (the PDF and PowerPoint files kept for editing) that were missing or damaged when a
 * backup was made (alpha.15): the backup went ahead without them, and says so in these words once it has
 * finished. Their slides are in the library, so in the backup.
 */
export function leftOutText(leftOut: readonly LeftOutName[]): string {
  const labels = [...new Set(leftOut.map(leftOutLabel))];
  const shown = labels.slice(0, 3);
  const more = labels.length - shown.length;
  const last = more > 0 ? `${String(more)} more` : shown.pop();
  const names = shown.length ? `${shown.join(', ')} and ${last ?? ''}` : (last ?? '');
  const one = leftOut.length === 1;
  return `${plural(leftOut.length, 'original document')} ${one ? 'was' : 'were'} missing or damaged, so ${
    one ? 'it isn’t' : 'they aren’t'
  } in this backup: ${names}. ${one ? 'Its' : 'Their'} slides are in the backup.`;
}

/** The first three, each cut to a line's length: “A”, “B”, “C” and 2 more. */
function quoted(names: readonly string[]): string {
  const shown = names.slice(0, 3).map((name) => `“${cutText(name, 120, '…')}”`);
  return `${shown.join(', ')}${names.length > 3 ? ` and ${String(names.length - 3)} more` : ''}`;
}

/** Media files that could not be read when a backup was made (alpha.31), by name: it went ahead without them. */
export const unreadText = (names: readonly string[]): string =>
  `${plural(names.length, 'media file')} could not be read, so ${
    names.length === 1 ? 'it is' : 'they are'
  } not in this backup: ${quoted(names)}.`;

/** What a backup went without, or did not take from this computer (alpha.31); nothing where it has all. */
export interface LeftOut {
  originalsLeftOut?: readonly LeftOutName[];
  /** Media files that could not be read, by name: the next backup tries them again. */
  mediaUnread?: string[];
  /** Media files damaged or not read here that an earlier backup copied whole: its copies stay in use. */
  mediaKept?: string[];
  /** The same of media files gone from this computer, though the library still has them. */
  mediaGone?: string[];
  /** Media files whose copy in this backup is damaged: no whole one is here, or it could not be read. */
  mediaDamaged?: string[];
}

/** That in words, for a backup that has finished: '' where it has all. */
export function withoutText(left: LeftOut): string {
  const { originalsLeftOut = [], mediaUnread = [], mediaKept = [], mediaGone = [], mediaDamaged = [] } = left;
  const kept = (names: readonly string[], what: string): string[] => {
    if (!names.length) return [];
    const [is, copy] =
      names.length === 1
        ? ['is', 'copy the backup already had was']
        : ['are', 'copies the backup already had were'];
    return [
      `${plural(names.length, 'media file')} ${is} ${what} on this computer, so the ${copy} kept: ${quoted(names)}.`,
    ];
  };
  const damaged =
    mediaDamaged.length === 1
      ? 'is damaged in this backup, as no whole copy of it'
      : 'are damaged in this backup, as no whole copies of them';
  return [
    ...(originalsLeftOut.length ? [leftOutText(originalsLeftOut)] : []),
    ...(mediaUnread.length ? [`${unreadText(mediaUnread)} The next backup tries again.`] : []),
    ...kept(mediaKept, 'damaged or could not be read'),
    ...kept(mediaGone, 'missing'),
    ...(mediaDamaged.length
      ? [
          `${plural(mediaDamaged.length, 'media file')} ${damaged} could be taken from this computer: ${quoted(mediaDamaged)}.`,
        ]
      : []),
  ].join(' ');
}

/** A backup's folder that cannot be read (alpha.31): it may be whole, so nothing it may need is removed. */
export const olderUnreadText = (folder: string): string =>
  `The backup “${folder}” in ${SCHEDULED_FOLDER} can’t be read, so media files that no backup needs any more stay on the backup drive. If this is still here after the next backup, and you do not need that one, delete its folder.`;

export interface ScheduledBackupsView {
  schedule: BackupSchedule;
  /** The next time (this computer's clock), or null when off or no folder is chosen. */
  nextAt: number | null;
  /** What is happening now. */
  state: 'idle' | 'waiting' | 'running';
  /** While waiting: why ("the stream is on air"). */
  waitingFor: string | null;
  /** While running: media bytes copied of those to copy. */
  progress: { done: number; total: number } | null;
  last: BackupRun | null;
  /** The status bar's warning (a time skipped or a backup that stopped), until the next good one or dismissed. */
  warning: string | null;
  /** The schedule's clock ahead of the engine's: 0, except while a test moves it. */
  offsetMs: number;
}

export type BackupsResult = { ok: true; view: ScheduledBackupsView } | { ok: false; message: string };
export type PickFolderResult = { ok: true; folder: string | null } | { ok: false; message: string };
