import { readFileSync, rmSync } from 'node:fs';
import { Worker } from 'node:worker_threads';

/*
 * The last deadline of a quit (alpha.31). Each wait of a quit has a bound of its own, but what stops last (lifecycle.ts)
 * runs on the main thread, and some of it waits for the disk or the system: one that never comes back kept a Drashti that
 * nobody sees, for ever, and starting Drashti again only found that one. So a thread of its own, since the main one may be
 * what stands still, ends the process. It marks the quit as one on purpose first, or the next start would take it for a
 * crash and put the show back on the screens.
 */

/** Far more than a slow computer's quit takes (the stops took 2.2 s on CI's Windows, the stream's wait is 5 s at most). */
export const QUIT_DEADLINE_MS = 30_000;

/**
 * For the last step, an update's install on Windows: it reads its own signature and the installer's (30 s each at most)
 * and the installer's bytes, on a slow computer too.
 */
export const UPDATE_DEADLINE_MS = 120_000;

/** The deadline counts its own beats, not the clock: a computer that slept in the middle of a quit has used up one. */
const DEADLINE_BEAT_MS = 100;
const DEADLINE = `
  const { parentPort, workerData } = require('node:worker_threads');
  const { writeFile } = require('node:fs');
  let { mark, ms: left } = workerData;
  const beat = setInterval(() => {
    left -= ${String(DEADLINE_BEAT_MS)};
    if (left > 0) return;
    clearInterval(beat);
    // Never waited for: the disk may be what does not answer.
    setTimeout(() => process.kill(process.pid, 'SIGKILL'), 1000);
    if (mark) writeFile(mark.file, mark.text, () => undefined);
  }, ${String(DEADLINE_BEAT_MS)});
  parentPort.on('message', (ms) => {
    mark = null;
    left = ms;
  });
`;

export interface QuitDeadline {
  /** Its thread runs, or came to nothing. A process that ends while one is being born ends with an error on Windows. */
  readonly begun: Promise<void>;
  /** The library is closed and the quit marked: the rest has `ms` more, from now, and no mark is written any more. */
  later(ms: number): void;
  /** The quit was taken back after all: Drashti runs on. */
  stop(): void;
}

/** From here the process ends within `ms`, whatever its main thread does. Never throws: the quit's steps come first. */
export function quitDeadline(
  mark: { file: string; text: string } | null,
  ms = QUIT_DEADLINE_MS,
): QuitDeadline | null {
  try {
    const worker = new Worker(DEADLINE, { eval: true, workerData: { mark, ms } });
    worker.on('error', () => undefined);
    worker.unref();
    return {
      begun: new Promise((done) => {
        worker.once('online', done);
        worker.once('exit', () => {
          done();
        });
      }),
      later: (more) => {
        worker.postMessage(more);
      },
      stop: () => {
        void worker.terminate();
      },
    };
  } catch {
    // No thread to be had: the quit goes without a last deadline, as before alpha.31.
    return null;
  }
}

/** The watch's thread: `beats` of its own with no word from the main one, and it ends the process as above does. */
const WATCH = `
  const { parentPort, workerData } = require('node:worker_threads');
  const { writeFile } = require('node:fs');
  const { mark, step, beats } = workerData;
  let missed = 0;
  let end;
  parentPort.on('message', () => {
    missed = 0;
    clearTimeout(end);
  });
  setInterval(() => {
    missed++;
    if (missed !== beats) return;
    // One second more, for the mark: as above, it may never be written.
    end = setTimeout(() => process.kill(process.pid, 'SIGKILL'), 1000);
    if (mark) writeFile(mark.file, mark.text, () => undefined);
  }, step);
`;
const BEATS = 30;
/** So many beats answered since the quit began: its main thread does not stand still, and the watch is over. */
const LIVING = 10;

/**
 * From a quit's first step until will-quit (above): its windows close then, and with the graphics process hung, closing
 * one never came back. But until then a quit can still be refused, and Drashti goes on with its show. So this ends only a
 * process whose main thread says nothing at all for `ms`, never one that answers, whether it was told of the refusal or
 * not; and once the main thread has answered for a while, it is over by itself. It counts beats, as above. Gives back what
 * ends the watch at once, and takes its mark away: one written as the main thread came back in the very last second would
 * have the next start take a later crash for a quit on purpose. Never throws.
 */
export function watchQuit(mark: { file: string; text: string } | null, ms = QUIT_DEADLINE_MS): () => void {
  const step = ms / BEATS;
  let worker: Worker;
  try {
    worker = new Worker(WATCH, { eval: true, workerData: { mark, step, beats: BEATS } });
  } catch {
    return () => undefined;
  }
  worker.on('error', () => undefined);
  worker.unref();
  let answered = 0;
  const beat = setInterval(() => {
    answered++;
    if (answered >= LIVING) stop();
    else worker.postMessage(null);
  }, step);
  beat.unref();
  let over = false;
  const stop = () => {
    if (over) return;
    over = true;
    clearInterval(beat);
    void worker.terminate();
    try {
      // The run before this one's own stays.
      if (!mark) return;
      if (readFileSync(mark.file, 'utf8') === mark.text) rmSync(mark.file, { force: true });
    } catch {
      // None was written.
    }
  };
  return stop;
}
