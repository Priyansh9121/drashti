import { lstatSync, mkdirSync, statSync } from 'node:fs';
import type { BigIntStats } from 'node:fs';
import { join } from 'node:path';
import type { LinkCaptionTrack, YouTubeType } from '../../shared/library/links';
import type { FromWorker, ToWorker } from './protocol';
import {
  captionArgs,
  DOWNLOAD_STEM,
  downloadArgs,
  lookArgs,
  parseDetails,
  parseProgress,
  youtubeProblem,
  youtubeProblemMessage,
} from './youtube';
import { runYtDlp, type ToolRun, type YtDlpLaunch } from './youtube-run';

/*
 * YouTube in the download process (Session 25c): yt-dlp runs here, one run
 * at a time. While the stream is on air or recording nothing starts, and a
 * look or a download going on stops (yt-dlp, Deno and FFmpeg alike) and
 * starts again afterwards with the same command: a download carries on from
 * its part-file, a look asks again (since 1.0.0-alpha.3). A download stops
 * too when the disk would have less than 2 GB free.
 */

export interface YoutubeWorker {
  look(m: Extract<ToWorker, { type: 'yt-look' }>): void;
  download(m: Extract<ToWorker, { type: 'yt-download' }>): void;
  hold(on: boolean): void;
  stop(): void;
}

/** How often the free space is looked at while yt-dlp writes. */
const SPACE_EVERY_MS = 2000;

interface CompletedMedia {
  file: string;
  bytes: number;
  identity: BigIntStats;
  directory: BigIntStats;
}
const sameInode = (a: BigIntStats, b: BigIntStats) => a.dev === b.dev && a.ino === b.ino;
const sameFile = (a: BigIntStats, b: BigIntStats) =>
  sameInode(a, b) && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;

export function youtubeWorker(
  post: (message: FromWorker) => void,
  freeBytes: (dir: string) => number,
  run: (
    launch: YtDlpLaunch,
    args: string[],
    cwd: string,
    onLine: (line: string) => void,
  ) => ToolRun = runYtDlp,
): YoutubeWorker {
  let held = false;
  let stopped = false;
  let current: ToolRun | null = null;
  /** The download asked for, while it is still to finish (started again after a hold). */
  let pending: Extract<ToWorker, { type: 'yt-download' }> | null = null;
  /** The look asked for, while it is still to finish (asked again after a hold). */
  let pendingLook: Extract<ToWorker, { type: 'yt-look' }> | null = null;
  let space: NodeJS.Timeout | null = null;
  let why: 'hold' | 'space' | null = null;
  /** The most said of the download's progress so far. */
  let said = 0;
  let media: CompletedMedia | null = null;
  let captionIndex = 0;
  let captions: (LinkCaptionTrack & { file: string })[] = [];
  let captionFailures: LinkCaptionTrack[] = [];

  const fail = (code: Parameters<typeof youtubeProblemMessage>[0]) => {
    post({ type: 'failed', code, message: youtubeProblemMessage(code) });
  };

  const started = (r: ToolRun) => {
    current = r;
    post({ type: 'tool', pid: r.pid });
  };
  const ended = () => {
    current = null;
    post({ type: 'tool', pid: null });
  };

  /** The finished file yt-dlp left: download.mp4 or download.mp3, never a part-file. */
  const finished = (workDir: string, type: YouTubeType): CompletedMedia | null => {
    const name = `${DOWNLOAD_STEM}.${type}`;
    try {
      const directory = lstatSync(workDir, { bigint: true });
      if (!directory.isDirectory()) return null;
      const file = join(workDir, name);
      const entry = lstatSync(file, { bigint: true });
      // Never publish a partial/empty result, directory, symlink or another file's hard link.
      return entry.isFile() &&
        entry.nlink === 1n &&
        entry.size > 0n &&
        entry.size <= BigInt(Number.MAX_SAFE_INTEGER)
        ? { file, bytes: Number(entry.size), identity: entry, directory }
        : null;
    } catch {
      return null;
    }
  };

  const complete = () => {
    if (!pending || !media || stopped) return;
    const current = finished(pending.workDir, pending.choice.type);
    if (
      !current ||
      !sameInode(current.directory, media.directory) ||
      !sameFile(current.identity, media.identity)
    ) {
      pending = null;
      media = null;
      post({
        type: 'failed',
        code: 'processing',
        message: 'The downloaded file changed before it could be saved. Try again to start a fresh download.',
      });
      return;
    }
    const hasCaptions = (pending.captions?.length ?? 0) > 0;
    pending = null;
    post({
      type: 'yt-downloaded',
      file: media.file,
      bytes: media.bytes,
      ...(hasCaptions ? { captions, captionFailures } : {}),
    });
  };

  const startCaptions = () => {
    const m = pending;
    if (!m || held || stopped || current || !media) return;
    const tracks = m.captions ?? [];
    const track = tracks[captionIndex];
    if (!track) {
      complete();
      return;
    }
    why = null;
    const r = run(m.launch, captionArgs(m.launch, m.link, track, m.workDir), m.cwd, () => undefined);
    started(r);
    space = setInterval(() => {
      try {
        if (freeBytes(m.workDir) < m.keepFree) {
          why = 'space';
          r.stop();
        }
      } catch {
        /* Stop clears the folder. */
      }
    }, SPACE_EVERY_MS);
    space.unref();
    void r.done.then(({ code }) => {
      if (space) clearInterval(space);
      space = null;
      ended();
      if (stopped) return;
      if (why === 'hold') {
        startCaptions();
        return;
      }
      if (why === 'space') {
        captionFailures.push(...tracks.slice(captionIndex));
        complete();
        return;
      }
      const file = join(m.workDir, `caption-${track.kind}.${track.source}.srt`);
      let valid = false;
      try {
        valid = code === 0 && statSync(file).isFile() && statSync(file).size > 0;
      } catch {
        /* Missing/failed caption. */
      }
      if (valid) captions.push({ ...track, file });
      else captionFailures.push(track);
      captionIndex++;
      startCaptions();
    });
  };

  const startDownload = () => {
    const m = pending;
    if (!m || held || stopped || current) return;
    if (media) {
      startCaptions();
      return;
    }
    try {
      mkdirSync(m.workDir, { recursive: true });
    } catch {
      pending = null;
      post({
        type: 'failed',
        code: 'start',
        message: 'Drashti couldn’t make a place for the download. Check the downloads folder and try again.',
      });
      return;
    }
    why = null;
    // yt-dlp counts each part on its own (the picture, then the sound): add them up, and only ever
    // say more than before (a run started again after a hold counts its parts again).
    let offset = 0;
    let partDone = 0;
    let partTotal: number | null = null;
    const r = run(m.launch, downloadArgs(m.launch, m.link, m.choice, m.workDir), m.cwd, (line) => {
      const p = parseProgress(line);
      if (!p) return;
      if (p.done < partDone) offset += partTotal ?? partDone;
      partDone = p.done;
      partTotal = p.total;
      if (offset + p.done > said) {
        said = offset + p.done;
        post({ type: 'progress', done: said, total: null });
      }
    });
    started(r);
    space = setInterval(() => {
      try {
        if (freeBytes(m.workDir) < m.keepFree) {
          why = 'space';
          r.stop();
        }
      } catch {
        // The folder is gone (a stop): nothing to look at.
      }
    }, SPACE_EVERY_MS);
    space.unref();
    void r.done.then(({ code, errors }) => {
      if (space) clearInterval(space);
      space = null;
      ended();
      if (stopped) return;
      // Stopped for the stream: it starts again when the hold ends (now, if it ended meanwhile).
      if (why === 'hold' && code !== 0) {
        // ExtractAudio can leave a nonempty final while killed. yt-dlp's no-overwrite resume may
        // accept it as already complete: never relaunch into that unproven file or remove it.
        let candidate = true;
        try {
          lstatSync(join(m.workDir, `${DOWNLOAD_STEM}.${m.choice.type}`));
        } catch (error) {
          candidate = (error as NodeJS.ErrnoException).code !== 'ENOENT';
        }
        if (candidate) {
          pending = null;
          post({
            type: 'failed',
            code: 'processing',
            message:
              'The download was interrupted before conversion finished. Try again to start a fresh download.',
          });
          return;
        }
        startDownload();
        return;
      }
      if (why === 'space') {
        pending = null;
        fail('space');
        return;
      }
      const result = code === 0 ? finished(m.workDir, m.choice.type) : null;
      if (result === null) {
        pending = null;
        const problem = youtubeProblem(errors);
        post({ type: 'failed', code: problem.code, message: problem.message });
        return;
      }
      media = result;
      startCaptions();
    });
  };

  const startLook = () => {
    const m = pendingLook;
    if (!m || held || stopped || current) return;
    why = null;
    let json = '';
    const r = run(m.launch, lookArgs(m.launch, m.link), m.cwd, (line) => {
      if (line.trimStart().startsWith('{')) json = line;
    });
    started(r);
    void r.done.then(({ code, errors }) => {
      ended();
      if (stopped) return;
      // Stopped for the stream: it asks again when the hold ends (now, if it ended meanwhile).
      if (why === 'hold') {
        startLook();
        return;
      }
      pendingLook = null;
      if (code !== 0 || json === '') {
        const problem = youtubeProblem(errors);
        post({ type: 'failed', code: problem.code, message: problem.message });
        return;
      }
      const details = parseDetails(json);
      if (!details.ok) post({ type: 'failed', code: details.problem.code, message: details.problem.message });
      else post({ type: 'yt-looked', details: details.details });
    });
  };

  return {
    look: (m) => {
      pendingLook = m;
      startLook();
    },
    download: (m) => {
      pending = m;
      media = null;
      captionIndex = 0;
      captions = [];
      captionFailures = [];
      said = 0;
      startDownload();
    },
    hold: (on) => {
      held = on;
      if (on && current && (pending || pendingLook)) {
        why = 'hold';
        current.stop();
      } else if (!on) {
        startDownload();
        startLook();
      }
    },
    stop: () => {
      stopped = true;
      pending = null;
      pendingLook = null;
      current?.stop();
    },
  };
}
