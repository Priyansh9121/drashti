import { constants, lstatSync, realpathSync, type BigIntStats } from 'node:fs';
import { copyFile, open, rm, type FileHandle } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import type { ExportFileResult } from '../../../shared/library/export-file';
import { safeName } from '../../links/names';
import { freeFileName } from '../trim/trim';
import type { TrimMediaKind } from '../../../shared/video-and-sound/trim';

/*
 * Export… (alpha.22, the owner: "export button as well to download"): a finished video in Media (a row's trimmed video,
 * a combined video) copied where the operator chooses, a save dialog beginning in Downloads, byte for byte: never
 * encoded again, never over a file already there (a free name beside it then), the library's own file never changed.
 */

export interface ExportFileDeps {
  /** A video in Media there to play: its file (absolute) and its name; null otherwise. */
  video(mediaId: string): { path: string; name: string } | null;
  /** Main's actual library kind; legacy video callers retain their original lookup. */
  media?(mediaId: string): { kind: TrimMediaKind; path: string; name: string } | null;
  /** Where to save it: a save dialog with this name to begin with (null: closed). */
  pickDest(name: string, kind?: TrimMediaKind): Promise<string | null>;
}

const GONE = 'That video is no longer in Media to export.';
const FAILED = {
  ok: false as const,
  message: 'Drashti could not export it there. Check the folder and its free space, then try Export… again.',
};
const AUDIO_FAILED = {
  ok: false as const,
  message:
    'Drashti could not finish this audio export. A file may remain in the selected folder. Check it before trying Export… again.',
};

const identityOf = (stat: BigIntStats) =>
  [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');

function audioIdentity(file: string): string | null {
  try {
    const stat = lstatSync(file, { bigint: true, throwIfNoEntry: false });
    return stat?.isFile() && realpathSync.native(file) === file ? identityOf(stat) : null;
  } catch {
    return null;
  }
}

/** Bind audio output to exclusive creation; uncertain or refused exports stay for the operator to check. */
async function copyOwnedAudio(
  source: string,
  destination: string,
  accepted: string,
  current: () => boolean,
): Promise<void> {
  let input: FileHandle | undefined,
    output: FileHandle | undefined,
    reader: FileHandle | undefined,
    owned: BigIntStats | undefined;
  let failure: unknown;
  try {
    input = await open(source, 'r');
    const before = await input.stat({ bigint: true });
    if (!before.isFile() || identityOf(before) !== accepted || before.size > BigInt(Number.MAX_SAFE_INTEGER))
      throw new Error('The source audio changed.');
    output = await open(destination, 'wx');
    const creation = await output.stat({ bigint: true });
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    let remaining = Number(before.size);
    while (remaining > 0) {
      const { bytesRead } = await input.read(buffer, 0, Math.min(buffer.length, remaining), null);
      if (bytesRead === 0) throw new Error('The source audio ended before its accepted length.');
      for (let written = 0; written < bytesRead;) {
        const { bytesWritten } = await output.write(buffer, written, bytesRead - written, null);
        if (bytesWritten === 0) throw new Error('The audio copy could not be written.');
        written += bytesWritten;
      }
      remaining -= bytesRead;
    }
    if (identityOf(await input.stat({ bigint: true })) !== accepted)
      throw new Error('The source audio changed while it was copied.');
    reader = await open(destination, 'r');
    const reading = await reader.stat({ bigint: true });
    if (!reading.isFile() || reading.dev !== creation.dev || reading.ino !== creation.ino)
      throw new Error('The audio export was replaced while it was written.');
    await output.close();
    output = undefined;
    // Windows can finish LastWriteTime on writer close. This reader already names our creation inode,
    // so the stable post-close identity is never adopted from an unbound replacement pathname.
    owned = await reader.stat({ bigint: true });
    if (owned.size !== before.size) throw new Error('The audio export changed before it completed.');
  } catch (error) {
    failure = error;
  } finally {
    const closed = await Promise.allSettled([input?.close(), output?.close(), reader?.close()]);
    for (const result of closed)
      if (result.status === 'rejected' && failure === undefined) failure = result.reason as unknown;
  }
  const ours = () => {
    const now = lstatSync(destination, { bigint: true, throwIfNoEntry: false });
    return owned !== undefined && now?.isFile() === true && identityOf(now) === identityOf(owned);
  };
  try {
    if (failure === undefined && (!current() || !ours()))
      failure = new Error('The audio export changed before it completed.');
  } catch (error) {
    failure = error;
  }
  if (failure !== undefined) {
    // A final authority refusal does not establish ownership of the current bytes. Even identical
    // metadata can hide a later in-place edit, as on Windows; retain completed and uncertain output.
    throw failure instanceof Error ? failure : new Error('The audio export failed.');
  }
}

/**
 * A name that ends with the file's own extension (".mp4"), any case: added when it does not (the save-trim review's
 * nit: the dialog has no filters, so a name typed without it saved a file with no extension). A dot in the name is
 * not its type: "Talk 1.5" becomes "Talk 1.5.mp4".
 */
function withExtension(name: string, extension: string): string {
  return extension === '' || name.toLowerCase().endsWith(extension.toLowerCase())
    ? name
    : `${name}${extension}`;
}

/** The name a save dialog begins with: a name in Media may hold what Windows refuses in a file's ("Sabha 7:30"). */
export function offeredName(name: string, extension: string): string {
  return safeName(withExtension(name, extension).replace(/[\\/]/gu, '_'), `Video${extension}`);
}

export async function exportMediaFile(deps: ExportFileDeps, mediaId: string): Promise<ExportFileResult> {
  const lookup = () => {
    if (deps.media) return deps.media(mediaId);
    const old = deps.video(mediaId);
    return old ? { ...old, kind: 'video' as const } : null;
  };
  const video = lookup();
  if (!video) return { ok: false, message: GONE };
  const audio = video.kind === 'audio',
    identity = audio ? audioIdentity(video.path) : null;
  const gone = audio ? 'That audio is no longer in Media to export.' : GONE;
  if (audio && !identity) return { ok: false, message: gone };
  // Its own type kept: a video renamed in Media without its extension is offered with it, and so saved.
  const extension = extname(video.path);
  const picked = audio
    ? await deps.pickDest(offeredName(video.name, extension), 'audio')
    : await deps.pickDest(offeredName(video.name, extension));
  if (picked === null) return { ok: true, path: null };
  // Read again: it may have gone while the dialog was open.
  const current = () => {
    const now = lookup();
    return (
      now?.path === video.path &&
      now.kind === video.kind &&
      (!audio || audioIdentity(video.path) === identity)
    );
  };
  if (!current()) return { ok: false, message: gone };
  const chosen = withExtension(picked, extension);
  const dest = join(dirname(chosen), freeFileName(dirname(chosen), basename(chosen)));
  if (audio) {
    try {
      await copyOwnedAudio(video.path, dest, identity ?? '', current);
      return { ok: true, path: dest };
    } catch {
      return AUDIO_FAILED;
    }
  }
  try {
    await copyFile(video.path, dest, constants.COPYFILE_EXCL);
    return { ok: true, path: dest };
  } catch (error) {
    // A file that came there meanwhile (EEXIST) is not ours to remove; only a part this copy made is.
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST')
      await rm(dest, { force: true }).catch(() => undefined);
    return FAILED;
  }
}
