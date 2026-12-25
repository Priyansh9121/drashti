import { type ChildProcess, spawn } from 'node:child_process';
import { libraryInput, ownNameInput } from '../../media/playing/ffmpeg-input';
import { ffmpegEnv } from '../../stream/worker/ffmpeg-env';
import { type MediaInfo, parseFfmpegInfo } from './plan';

/*
 * Reading what a file holds with the bundled FFmpeg (`ffmpeg -i`): for a conversion, and (Session 50) for
 * each video and sound at import, in the import worker. A module of its own, so the worker needs nothing
 * of the conversions' service.
 */

/** The longest FFmpeg may take to read what a file holds (Session 31, MED-6). */
export const PROBE_MS = 30_000;
/** The most kept of what it says: a file can hold as many tags as it likes, and FFmpeg prints them all. */
const MOST_TEXT = 4 * 1024 * 1024;

/**
 * What FFmpeg says the file holds (it prints this and stops: there is no output), within `timeoutMs`
 * (30 s): longer, it is stopped and `timedOut` says so. Only files may be opened, and FFmpeg gets the
 * stream's clean environment (Session 31, MED-6). `onSpawn` lets a caller stop it meanwhile.
 */
export function readInfo(
  ffmpeg: string,
  file: string,
  options: { timeoutMs?: number; onSpawn?(child: ChildProcess): void } = {},
): Promise<MediaInfo & { timedOut?: true }> {
  return new Promise((resolve) => {
    // A file on its way in still has its owner's name: a picture's that is a numbered sequence's is read as itself.
    const input = [...libraryInput('image', 'video', 'audio'), ...ownNameInput(file)];
    const child = spawn(ffmpeg, ['-hide_banner', ...input, '-i', file], {
      windowsHide: true,
      env: ffmpegEnv(),
    });
    options.onSpawn?.(child);
    let text = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, options.timeoutMs ?? PROBE_MS);
    child.stderr.on('data', (d: Buffer) => {
      if (text.length < MOST_TEXT) text += d.toString();
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve(parseFfmpegInfo(''));
    });
    // Once it has exited and all it wrote has been read: its exit alone can be told first, and a busy computer then
    // had read none of it (x58: a 2.4 s clip read as no length).
    child.on('close', () => {
      clearTimeout(timer);
      resolve(timedOut ? { ...parseFfmpegInfo(''), timedOut: true } : parseFfmpegInfo(text));
    });
  });
}
