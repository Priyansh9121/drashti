import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  combineRequestSchema,
  COMBINE_MOST,
  type CombineInto,
  type CombineJob,
  type CombineResult,
} from '../../shared/video-copies';
import type { DetailsRow } from '../media/media-details';
import {
  COMBINE_LIST,
  COMBINE_SOUND,
  combinedName,
  combineJoin,
  combineJoins,
  combineList,
  combinePlan,
  type CombineChoice,
  type CombineInput,
  type CombinePiece,
  type CombinePlan,
  combineProof,
  combineReadArgs,
} from './combine-plan';
import type { ExportFileResult } from '../../shared/export-file';
import { exportMediaFile } from './export-file';
import type { ConvertService, CopyOptions } from './convert-service';
import type { PiecesDone } from './pieces';
import type { MediaInfo } from './plan';
import { TimeLeft } from './time-left';
import { Written } from './written';

/*
 * Combine videos… (alpha.22; the owner, 24 Nov 2026: "new feature, combine 2 videos", "Yes, one after other"): the
 * chosen videos, in the operator's order, joined end to end into ONE new video added to Media. It runs as Edit Video's
 * export does, in conversion's one idle worker: at the lowest priority (verified, else refused), waiting while a video
 * or a sound plays, the stream is on air or a recording goes on (a still slide, a picture or the Wallpaper up never
 * holds it; a22-save-trim's save gate), starting again from the beginning when one starts while it runs, with its
 * progress and Stop. The originals are only read: the new video is made in a work folder of its own, checked (its
 * picture, sound and length), copied into Media and listed only then. A combine failing, stopped or let go of late
 * (after its copy into Media) leaves nothing behind: that copy, never listed, is removed with its file, and what a quit
 * or a crash left goes at the next start (a22-review-combine S4). A combine waiting or going when Drashti quits is let
 * go of; combine them again after the restart.
 */
export interface CombineSource {
  mediaId: string;
  name: string;
  path: string;
  sha256: string;
}
export interface CombineDeps {
  mediaDir: string;
  /** Where the new video is made, before it is copied into Media (emptied at the start). */
  workDir: string;
  row(
    mediaId: string,
  ): Pick<DetailsRow, 'name' | 'kind' | 'path' | 'sha256' | 'missing' | 'deleted' | 'durationMs'> | null;
  conversions: Pick<ConvertService, 'saveCopy' | 'cancelFile'>;
  idle(): boolean;
  /** Copy the checked file into Media as a new video, not listed yet: its media id. */
  prepareImport(file: string, info: MediaInfo, name: string, signal: AbortSignal): Promise<string>;
  /** List it in Media. */
  publishImport(mediaId: string): Promise<boolean>;
  /**
   * What prepareImport copied into Media from `file` (this combine's work file) and never listed, removed with its file;
   * with `folder` (the work folder, at the start), what a quit or a crash left. `keep` (rows live combines hold, the
   * one listed) stays; nothing goes unless `allowed` says so (null: left for later).
   */
  discardUnlisted(
    made: { file: string } | { folder: string },
    keep: ReadonlySet<string>,
    allowed: () => boolean,
  ): Promise<unknown>;
  /** An import or a deck's source preparation is going: it may take up a file or a row by its bytes (R-S1). */
  importing(): boolean;
  /**
   * The system's save dialog, offering Downloads and `name` (Also save a copy to a file, and Export…): the file chosen,
   * or null when cancelled. The system's own dialog asks before replacing a file there.
   */
  pickCopy(name: string): Promise<string | null>;
  /**
   * Combined from the open playlist (combine27): the new video, listed in Media, put into that playlist too
   * (combine-into.ts, which reads the playlist again and trusts nothing it was given). Left out: Media only.
   */
  place?(into: CombineInto, mediaId: string): Promise<void>;
}
interface Entry {
  job: CombineJob;
  sources: CombineSource[];
  conversionId: string | null;
  /** Also save a copy to a file: where, chosen before it combined. */
  copyTo: string | null;
  /** Combined from the open playlist: that playlist and its chosen rows (combine27). */
  into: CombineInto | null;
  /** How much work it is, once its videos are read (combine-plan.ts). */
  work: number | null;
}
/** How many combines may wait at once. */
const WAITING_MOST = 5;
/** A chosen video whose file Media now holds as other bytes (or elsewhere) than when it was chosen. */
const CHANGED = 'One of the videos changed in Media. Choose them again, then Combine.';
/** One FFmpeg could not read (after its name): which video, and what to do. */
const UNREADABLE =
  'could not be read all through: its file may be damaged. Play it in Media to check, import it again, or leave it out, then Combine again.';
/** How far its length may be from the plan (ms): a picture's time at 25 a second, the slowest usual rate. */
const ONE_FRAME_MS = 40;
/** The work (combine-plan.ts) a usual computer does a second, until a first combine shows this one's pace. */
const USUAL_PACE = 300;

export class CombineVideos {
  private readonly entries: Entry[] = [];
  private closed = false;
  /** One at a time in the idle worker, so one clock is enough: how long the one going still takes. */
  private readonly time = new TimeLeft(USUAL_PACE);
  /** Copies into Media going now (a copy of the same bytes takes up an earlier leftover's row): nothing is removed. */
  private copying = 0;
  /** The rows live combines hold (copied into Media, not listed yet): never removed. */
  private readonly holding = new Set<string>();
  constructor(private readonly deps: CombineDeps) {
    // What a quit or a crash left of a combine (copied into Media, never listed): chosen now, removed shortly.
    void this.discard({ folder: deps.workDir });
    // A work file still held (Windows: an FFmpeg that outlived its stop, a scanner) never stops Drashti starting: the
    // folder is emptied at a later start (a22-review-combine2 S6).
    try {
      rmSync(deps.workDir, { recursive: true, force: true });
    } catch {
      /* Left for the next start. */
    }
    try {
      mkdirSync(deps.workDir, { recursive: true });
    } catch {
      /* A combine then says it could not write in its own folder. */
    }
  }
  /**
   * Whether what a combine left in Media may be removed now (a22-review-combine2 R-S1, R-S2): nothing playing, on air or
   * recording (its library-wide scan runs on Main), no import or deck preparation going, and no copy into Media going.
   * When in doubt, it is left: the next start's sweep finds it.
   */
  private quiet(): boolean {
    if (this.closed || this.copying > 0) return false;
    try {
      return this.deps.idle() && !this.deps.importing();
    } catch {
      return false;
    }
  }
  /** deps.discardUnlisted at a quiet moment, never throwing nor failing: what it leaves, the next start finds. */
  private discard(made: { file: string } | { folder: string }): Promise<void> {
    try {
      return this.deps
        .discardUnlisted(made, new Set(this.holding), () => this.quiet())
        .then(
          () => undefined,
          () => undefined,
        );
    } catch {
      return Promise.resolve();
    }
  }
  /** Read afresh after an await (the save dialog): Drashti may have started closing meanwhile. */
  private closing(): boolean {
    return this.closed;
  }
  list(): CombineJob[] {
    return this.entries.map((entry) => this.told(entry));
  }
  private told(entry: Entry): CombineJob {
    const { job, work } = entry;
    const going = job.state === 'preparing' && job.progress !== null && work !== null;
    return {
      ...job,
      leftMs: going ? this.time.left(work * (job.progress ?? 0), work) : null,
      mediaIds: [...job.mediaIds],
      short: [...job.short],
      damaged: [...job.damaged],
    };
  }
  /** Each chosen video as Media holds it now, or why it cannot be combined. */
  private resolve(mediaId: string): CombineSource | string {
    const row = this.deps.row(mediaId);
    if (!row || row.deleted) return 'One of the chosen videos is no longer in Media. Choose them again.';
    if (row.kind !== 'video') return `“${row.name}” is not a video. Choose videos only, then Combine.`;
    if (row.missing || !row.sha256 || !row.path)
      return `“${row.name}”’s file is missing. Restore it, then Combine again.`;
    const path = join(this.deps.mediaDir, row.path);
    if (!existsSync(path)) return `“${row.name}”’s file is missing. Restore it, then Combine again.`;
    return { mediaId, name: row.name, path, sha256: row.sha256 };
  }
  /** Why a chosen video is no longer the very file it was when its combine was asked for, in its own words; or null. */
  private changed(sources: readonly CombineSource[]): string | null {
    for (const source of sources) {
      const now = this.resolve(source.mediaId);
      if (typeof now === 'string') return now;
      if (now.path !== source.path || now.sha256 !== source.sha256) return CHANGED;
    }
    return null;
  }
  /** Whether each chosen video is still the very file it was when its combine was asked for. */
  private current(sources: readonly CombineSource[]): boolean {
    return this.changed(sources) === null;
  }
  async start(raw: unknown): Promise<CombineResult> {
    if (this.closed)
      return { ok: false, message: 'Drashti is closing. Combine the videos after restarting.' };
    const parsed = combineRequestSchema.safeParse(raw);
    if (!parsed.success)
      return {
        ok: false,
        message: `Choose two or more videos (at most ${String(COMBINE_MOST)}), each once, and a transition of 0.5 to 3 seconds, then Combine.`,
      };
    if (
      this.entries.filter((e) => e.job.state === 'waiting' || e.job.state === 'preparing').length >=
      WAITING_MOST
    )
      return {
        ok: false,
        message: 'Several combines are waiting. Let one finish or stop one, then Combine again.',
      };
    const sources: CombineSource[] = [];
    for (const id of parsed.data.mediaIds) {
      const source = this.resolve(id);
      if (typeof source === 'string') return { ok: false, message: source };
      sources.push(source);
    }
    const request = parsed.data;
    const choice = { transition: request.transition, transitionMs: request.transitionMs };
    const known = combineJoins(
      request.mediaIds.map((id) => this.deps.row(id)?.durationMs ?? 0),
      choice,
    );
    const name = combinedName(sources.map((s) => s.name));
    // Also save a copy to a file: chosen now, before anything is made (cancelled: nothing is).
    let copyTo: string | null = null;
    if (request.saveCopy) {
      copyTo = await this.deps.pickCopy(name);
      if (copyTo === null) return { ok: true, job: null };
      if (this.closing() || !this.current(sources))
        return { ok: false, message: 'The videos changed while the save dialog was open. Combine again.' };
    }
    const entry: Entry = {
      sources,
      conversionId: null,
      copyTo,
      into: request.into ?? null,
      work: null,
      job: {
        id: randomUUID(),
        name,
        mediaIds: [...request.mediaIds],
        transition: request.transition,
        transitionMs: request.transitionMs,
        short: known.short.map((at) => sources[at]?.name ?? ''),
        damaged: [],
        state: 'waiting',
        progress: null,
        leftMs: null,
        note: 'Waiting for an idle moment.',
        message: null,
        mediaId: null,
        savedTo: null,
      },
    };
    if (this.entries.length >= 50) {
      const at = this.entries.findIndex((e) => e.job.state !== 'waiting' && e.job.state !== 'preparing');
      if (at >= 0) this.entries.splice(at, 1);
    }
    this.entries.push(entry);
    void this.run(entry, choice, known.lengthMs);
    return { ok: true, job: this.told(entry) };
  }
  private async run(entry: Entry, choice: CombineChoice, knownMs: number): Promise<void> {
    const { job, sources } = entry;
    const [first, ...rest] = sources;
    if (!first) return;
    const info: MediaInfo = { durationMs: null, video: null, audio: null };
    const folder = join(this.deps.workDir, job.id);
    const done: PiecesDone = { moments: new Map(), damaged: new Set(), slow: false };
    const made: {
      inputs: CombineInput[];
      plan: CombinePlan | null;
      /** The pieces it was joined from, and what the join wrote (combineWhole). */
      pieces: readonly CombinePiece[];
      written: Written;
      info: MediaInfo | null;
      importId: string | null;
      /** The work file its copy into Media was made from (each attempt's is the same): what to remove if not listed. */
      temporary: string | null;
      /** That copy being removed as it waits (S4): the next copy into Media waits for it. */
      discarding: Promise<void>;
    } = {
      inputs: [],
      plan: null,
      pieces: [],
      written: new Written(),
      info: null,
      importId: null,
      temporary: null,
      discarding: Promise.resolve(),
    };
    /** The videos that are not copied, though they looked as if they could be: they did not pass (combineProof). */
    const anew = new Set<number>();
    const plan = () =>
      combinePlan(
        made.inputs.map(({ packets, ...input }, at) =>
          anew.has(at) || !packets ? input : { ...input, packets },
        ),
        choice,
      );
    // The new file is new: its size is about the chosen ones' together (reserved half as much again).
    const bytes = sources.reduce(
      (sum, s) => sum + (statSync(s.path, { throwIfNoEntry: false })?.size ?? 0),
      0,
    );
    const options: CopyOptions = {
      // As Export clip… (alpha.22, a22-save-trim): only what plays, the stream or a recording holds it.
      waitForPlaying: true,
      strictPriority: true,
      kind: 'clip',
      // Its progress and its time limit (four times its length, and 5 minutes more) by all of them together, as Media
      // knows them and then as the worker read them.
      lengthMs: knownMs,
      // Its pieces and the new file made of them, both there for a moment.
      estimatedBytes: Math.ceil(bytes * 2),
      alsoRead: rest.map((s) => s.path),
      readArgs: combineReadArgs,
      inspect: (read, words) => {
        Object.assign(info, read);
        // A new attempt after a wait that came just after its copy into Media (the gate open again now): that copy,
        // never listed, goes before this attempt copies again; never as the show starts (a22-review-combine2 R-S2).
        if (made.importId !== null && made.temporary !== null) {
          this.holding.delete(made.importId);
          made.importId = null;
          made.discarding = this.discard({ file: made.temporary });
        }
        const changed = this.changed(sources);
        if (changed) return changed;
        if (words.more.length !== rest.length) return 'Drashti could not read every chosen video. Try again.';
        try {
          const none: MediaInfo = { durationMs: null, video: null, audio: null };
          made.inputs = sources.map(({ path: file, sha256, name }, at) => ({
            ...{ file, sha256, name, info: none, words: '' },
            ...(at === 0 ? { ...words, info: read } : words.more[at - 1]),
          }));
          made.plan = plan();
          options.lengthMs = Math.max(knownMs, made.plan.lengthMs);
          entry.work = made.plan.pieces.reduce((sum, piece) => sum + piece.work, 0);
          this.time.begin(entry.work * (job.progress ?? 0));
        } catch (error) {
          return error instanceof Error
            ? error.message
            : 'These videos cannot be combined. Check them, then try again.';
        }
        return undefined;
      },
      pieces: {
        folder,
        done,
        list: () => made.plan?.pieces ?? [],
        made: async (pieces) => {
          // The sound's pieces end to end, and the list of the picture's (combine-plan.ts), for the join.
          const sound = join(folder, COMBINE_SOUND);
          await writeFile(sound, '');
          const all = pieces as readonly CombinePiece[];
          for (const { kind, name } of all)
            if (kind === 'sound') await appendFile(sound, await readFile(join(folder, name)));
          await writeFile(join(folder, COMBINE_LIST), combineList(all));
          made.pieces = all;
          job.damaged = [...done.damaged].sort((a, b) => a - b).map((at) => sources[at]?.name ?? '');
        },
        proof: (file) =>
          made.plan ? combineProof(made.plan, made.pieces, done.moments, made.written, file) : { off: [] },
        again: (off) => {
          // The copied ones where it went wrong are made anew; were none copied there, all of it, by the processor.
          const copied = made.pieces.flatMap(({ kind, from }) => (kind === 'copy' ? from : []));
          const wrong = copied.filter((at) => off.includes(at));
          if (wrong.length === 0) {
            if (done.slow) return false;
            done.slow = true;
            done.moments.clear();
          }
          for (const at of wrong.length > 0 ? wrong : copied) anew.add(at);
          made.plan = plan();
          return true;
        },
        failed: (from) =>
          from.length === 0
            ? 'The combined video did not come out right, so it was not kept. Combine again, or combine fewer videos at once.'
            : `${from.map((at) => `“${sources[at]?.name ?? ''}”`).join(' or ')} ${UNREADABLE}`,
      },
      args: (temporary) => {
        made.written = new Written();
        return combineJoin(folder, temporary);
      },
      stdout: (chunk) => {
        made.written.push(chunk);
      },
      validate: (read) => {
        const plan = made.plan;
        if (
          !plan ||
          !read.video ||
          !read.audio ||
          !read.durationMs ||
          Math.abs(read.durationMs - plan.lengthMs) > ONE_FRAME_MS ||
          read.video.width !== plan.width ||
          read.video.height !== plan.height
        )
          return 'The combined video did not have the expected picture, sound or length. Check the videos, then Combine again.';
        made.info = read;
        return undefined;
      },
      preparePublish: async (temporary, signal) => {
        await made.discarding;
        if (!made.info || !this.current(sources) || !this.deps.idle())
          throw new Error('The combined video is no longer ready to keep.');
        made.temporary = temporary;
        this.copying += 1;
        try {
          made.importId = await this.deps.prepareImport(temporary, made.info, job.name, signal);
          this.holding.add(made.importId);
        } finally {
          this.copying -= 1;
        }
      },
      beforePublish: () => {
        if (!this.current(sources)) throw new Error('A chosen video changed.');
      },
      waiting: (note) => {
        if (job.state !== 'waiting' && job.state !== 'preparing') return;
        job.note = note;
        job.state = note ? 'waiting' : 'preparing';
      },
      progress: (fraction) => {
        if (job.state !== 'waiting' && job.state !== 'preparing') return;
        // What is made stays made, over a show too: its bar never goes back.
        job.progress = Math.max(job.progress ?? 0, fraction);
        if (!job.note) job.state = 'preparing';
      },
    };
    const copy = this.deps.conversions.saveCopy(
      first.path,
      join(this.deps.workDir, `${job.id}.mp4`),
      info,
      options,
    );
    entry.conversionId = copy.id;
    if (job.note === 'Waiting for an idle moment.') job.note = null;
    const result = await copy.done;
    entry.conversionId = null;
    if (result.ok) this.time.end(entry.work ?? 0);
    // The work file and the pieces are only steps: Media keeps its own copy.
    for (const step of [folder, ...(result.ok && result.copy ? [result.copy] : [])])
      try {
        rmSync(step, { recursive: true, force: true });
      } catch {
        /* Still held (Windows): the folder is emptied at the next start. */
      }
    const listed =
      !this.closed &&
      job.state !== 'stopped' &&
      result.ok &&
      result.copy !== null &&
      made.importId !== null &&
      (await this.deps.publishImport(made.importId).catch(() => false));
    if (listed) {
      // In Media now: from here Stop stops nothing (a22-review-combine S1).
      job.progress = 1;
      job.mediaId = made.importId;
    }
    if (made.importId !== null) this.holding.delete(made.importId);
    // What it copied into Media and did not list goes, with its file: failing late, a wait just after that copy, Stop
    // or Drashti closing leaves nothing behind (a22-review-combine S4). Once listed, only an earlier attempt's copy is
    // left to remove: it never holds "done" (a22-review-combine2 S3).
    if (made.temporary !== null) {
      const discarding = this.discard({ file: made.temporary });
      if (!listed) await Promise.all([made.discarding, discarding]);
    }
    if (this.closed || job.state === 'stopped') return;
    job.note = null;
    if (!result.ok || !result.copy) {
      job.state = result.ok ? 'failed' : result.stopped ? 'stopped' : 'failed';
      // A video changed while it was made says so in its own words, wherever that was seen (not "free disk space").
      const unread = !result.ok && result.about !== undefined ? sources[result.about]?.name : undefined;
      job.message = result.ok
        ? 'The combined video was not kept. Try Combine again.'
        : result.stopped
          ? result.message
          : (this.changed(sources) ?? (unread === undefined ? result.message : `“${unread}” ${UNREADABLE}`));
      return;
    }
    if (!listed) {
      job.state = 'failed';
      job.message =
        'The combined video could not be added to Media. Check free disk space, then Combine again.';
      return;
    }
    // Also save a copy to a file: Media's new copy copied there, never encoded again.
    if (entry.copyTo) {
      job.note = 'Saving a copy to the file chosen…';
      const saved = await this.copyOut(made.importId, entry.copyTo);
      job.note = null;
      if (saved.ok) job.savedTo = saved.path;
      else
        job.message = `Added to Media, but the copy could not be saved: ${saved.message} Use Export… to try again.`;
    }
    // Combined from the open playlist: into it too (combine27). Media has the video, so it is done whatever happens.
    if (entry.into && this.deps.place && made.importId !== null)
      try {
        await this.deps.place(entry.into, made.importId);
      } catch {
        // placeCombined logs its own failures; Media keeps the video either way.
      }
    job.state = 'done';
  }
  /** Media's own copy of a finished combine copied to `dest` by Export…'s one helper (never over a file there). */
  private copyOut(mediaId: string | null, dest: string): Promise<ExportFileResult> {
    return exportMediaFile(
      {
        video: (id) => {
          const row = this.deps.row(id);
          return row && !row.deleted && !row.missing && row.path
            ? { path: join(this.deps.mediaDir, row.path), name: row.name }
            : null;
        },
        pickDest: () => Promise.resolve(dest),
      },
      mediaId ?? '',
    );
  }
  stop(id: string): boolean {
    const entry = this.entries.find(
      (e) => e.job.id === id && (e.job.state === 'waiting' || e.job.state === 'preparing'),
    );
    // Once the new video is in Media (its copy to a file being saved), there is nothing left to stop: never both
    // added and stopped (a22-review-combine S1).
    if (entry?.job.mediaId !== null) return false;
    entry.job.state = 'stopped';
    entry.job.note = null;
    entry.job.message = 'Stopped. Nothing was added to Media.';
    if (entry.conversionId) this.deps.conversions.cancelFile(entry.conversionId);
    return true;
  }
  close(): void {
    this.closed = true;
    for (const entry of this.entries)
      if (entry.conversionId) this.deps.conversions.cancelFile(entry.conversionId);
  }
}
