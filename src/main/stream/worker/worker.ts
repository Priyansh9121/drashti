import { freeBytesOf } from '../recording/recording-drive';
import { monotonic } from './encoder-watch';
import { STOP_EXIT_MS, StreamPipeline } from './pipeline';
import type { FromProgram, FromStreamWorker, ToStreamWorker } from './protocol';

/*
 * The stream worker: an Electron utility process (started by
 * src/main/stream/stream-worker.ts), so the main process, which carries
 * every slide change, never touches a frame. It receives the Program's
 * frames and sound straight from the stream's page on a port, runs FFmpeg
 * to encode, send and record, and reports how it is going.
 */

const port = process.parentPort;
const send = (message: FromStreamWorker) => {
  port.postMessage(message);
};

/** Recordings closed that Main has not said it heard of: a process that exits takes what it said last with it. */
let unheard = 0;
let allHeard: (() => void) | null = null;

const pipeline = new StreamPipeline({
  status: (status) => {
    send({ type: 'status', status });
  },
  log: (level, message) => {
    send({ type: 'log', level, message });
  },
  drained: (id) => {
    send({ type: 'drained', id });
  },
  freeBytesLater: freeBytesOf,
  recordClosed: (file, elapsedMs) => {
    unheard += 1;
    send({ type: 'recordClosed', file, elapsedMs });
  },
  // The encoder watchdog, on the monotonic clock (alpha.27 encwatch, ./encoder-watch.ts).
  encoderWatch: { now: monotonic },
});

port.on('message', (event) => {
  const message = event.data as ToStreamWorker | { type: 'frames' };
  switch (message.type) {
    case 'frames': {
      const frames = event.ports[0];
      if (!frames) return;
      frames.on('message', (e) => {
        pipeline.fromProgram(e.data as FromProgram);
      });
      frames.start();
      return;
    }
    case 'start':
      void pipeline.start(message);
      return;
    case 'live':
      pipeline.goLive(message.url, message.key, message.more ?? []);
      return;
    case 'endLive':
      pipeline.endLive(message.id);
      return;
    case 'stopWaiting':
      pipeline.stopWaiting();
      return;
    case 'record':
      pipeline.record(message.file, message.keepFreeBytes, message.partBytes, message.ask);
      return;
    case 'stopRecording':
      pipeline.stopRecording(message.message);
      return;
    case 'resume':
      pipeline.resumed();
      return;
    case 'recordHeard':
      unheard -= 1;
      if (unheard === 0) allHeard?.();
      return;
    case 'stop':
      pipeline.stop();
      // FFmpeg gets a moment to finish. The worker exits once every FFmpeg it started has gone and the recording's file
      // has closed and Main has heard that it did, and at STOP_EXIT_MS whatever happens: by then the pipeline has killed
      // any still running (robust27 R27-1).
      void pipeline.allGone().then(() => {
        allHeard = () => process.exit(0);
        if (unheard === 0) allHeard();
      });
      setTimeout(() => {
        process.exit(0);
      }, STOP_EXIT_MS);
      return;
  }
});
