import { spawn } from 'node:child_process';
import { constants, setPriority } from 'node:os';
import { libraryInput } from '../../media/playing/ffmpeg-input';
import { ffmpegEnv } from '../../stream/worker/ffmpeg-env';
import { KILL_AFTER_TERM_MS, letGo } from '../../system/let-go';

const FRAME_READ_MS = 15_000;
/**
 * How long an answer waits for its FFmpeg to have gone once let go (review 9): past letGo's kill, so a wedged one is
 * gone too, but never for ever. Trim's cut and the snapshot open the same file next, and on Windows a file an FFmpeg
 * still holds cannot be moved or deleted.
 */
const GONE_WAIT_MS = KILL_AFTER_TERM_MS + 1000;

/** Read from the preceding keyframe, then stop as soon as the next displayed frame is known. */
export function frameAtOrBefore(ffmpeg: string, file: string, atMs: number): Promise<number | null> {
  if (atMs <= 0) return Promise.resolve(0);
  return new Promise((resolve) => {
    const child = spawn(
      ffmpeg,
      [
        '-hide_banner',
        '-nostats',
        '-nostdin',
        ...libraryInput('video'),
        '-copyts',
        '-start_at_zero',
        '-noaccurate_seek',
        '-ss',
        (atMs / 1000).toFixed(3),
        '-i',
        file,
        '-map',
        '0:V:0',
        '-an',
        '-sn',
        '-vf',
        'showinfo',
        // With the original timestamps, stop a second past the requested point even if Main goes away.
        '-to',
        ((atMs + 1000) / 1000).toFixed(3),
        '-fps_mode:v',
        'passthrough',
        '-f',
        'null',
        '-',
      ],
      { windowsHide: true, env: ffmpegEnv() },
    );
    try {
      if (child.pid !== undefined) setPriority(child.pid, constants.priority.PRIORITY_LOW);
    } catch {
      // Some systems only let the app run it at normal priority.
    }
    let timeBaseMs = 0;
    let previous: number | null = null;
    let partial = '';
    let done = false;
    // `ended`: it has gone already (its close) or never started (its error): answered at once.
    const finish = (at: number | null, ended = false) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (ended || child.exitCode !== null || child.signalCode !== null) {
        resolve(at);
        return;
      }
      // Answered once it has gone, or GONE_WAIT_MS on whatever happens.
      const answer = () => {
        clearTimeout(bound);
        resolve(at);
      };
      const bound = setTimeout(answer, GONE_WAIT_MS);
      child.once('exit', answer);
      // Let go: asked to end, then killed 3 s later if it has not gone (robust27 R27-1).
      letGo(child);
    };
    const timer = setTimeout(() => finish(null), FRAME_READ_MS);
    child.stderr.on('data', (chunk: Buffer) => {
      const lines = (partial + chunk.toString()).split('\n');
      partial = lines.pop() ?? '';
      for (const line of lines) {
        // The filter's own line, never a file's title that says the same (media/playing/ffmpeg-words.ts).
        if (!line.startsWith('[Parsed_showinfo_')) continue;
        const base = /config in time_base:\s*(\d+)\/(\d+)/u.exec(line);
        if (base) timeBaseMs = (1000 * Number(base[1])) / Number(base[2]);
        const frame = /\bn:\s*\d+\s+pts:\s*(-?\d+)/u.exec(line);
        if (!frame || timeBaseMs === 0) continue;
        const at = Math.max(0, Number(frame[1]) * timeBaseMs);
        if (at > atMs + 0.000_001) {
          finish(previous ?? at);
          return;
        }
        previous = at;
      }
    });
    child.on('error', () => {
      finish(null, true);
    });
    child.on('close', (code) => {
      finish(code === 0 ? previous : null, true);
    });
  });
}
