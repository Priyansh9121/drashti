import { STREAM_SOUND_QUIET_MS } from '../../../shared/stream/stream';

/**
 * How many of Chromium's 10 ms sound chunks the capture holds for its worker when the worker is held up. Chromium's
 * own default is 10 (100 ms), and it drops the oldest when full: on a two-core PC a worker that did not run for 335 ms
 * lost about 230 ms of the stream's sound (a22-fadeskip, run 45513574785). As much as the encoder waits for before it
 * fills silence, so a shorter stall of a worker that was keeping up loses none. A longer one loses all but its newest
 * 300 ms, which the encoder places after the silence it has filled (the stream then runs up to 300 ms longer). A worker
 * held while already behind can lose some sooner (P1, rc3: 61 ms in a 273 ms stall): each chunk goes with the time the
 * capture took it, and the encoder keeps the lost sound's place as silence (main/stream/worker/sound-timeline.ts).
 */
export const PCM_QUEUE_CHUNKS = Math.ceil(STREAM_SOUND_QUIET_MS / 10);

/** The audio source is transferred to its worker's native queue, independently of drawing or video-buffer copies. */
export class EncoderAudio {
  private worker: Worker | null = null;
  private track: MediaStreamTrack | null = null;

  constructor(
    private readonly failed: () => void,
    private readonly makeWorker: () => Worker = () =>
      new Worker(new URL('./encoder-audio-worker.ts', import.meta.url), {
        type: 'module',
        name: 'Drashti stream sound',
      }),
    private readonly sourceOf: (track: MediaStreamTrack) => ReadableStream<AudioData> = (track) =>
      new MediaStreamTrackProcessor<AudioData>({ track, maxBufferSize: PCM_QUEUE_CHUNKS }).readable,
  ) {}

  pair(port: MessagePort, track: MediaStreamTrack | null): void {
    if (this.worker && this.track === track && track?.readyState === 'live') {
      this.worker.postMessage({ type: 'pair', port }, [port]);
      return;
    }
    this.stop();
    if (!track) {
      port.close();
      return;
    }
    let worker: Worker | null = null;
    let source: ReadableStream<AudioData> | null = null;
    try {
      worker = this.makeWorker();
      source = this.sourceOf(track);
      const active = worker;
      this.worker = active;
      this.track = track;
      const fail = () => {
        active.terminate();
        if (this.worker !== active) return;
        this.worker = null;
        this.track = null;
        this.failed();
      };
      active.addEventListener('error', fail);
      active.addEventListener('message', (event: MessageEvent<{ type?: string }>) => {
        if (event.data.type === 'stopped') {
          active.terminate();
          return;
        }
        if (event.data.type === 'failed' || event.data.type === 'ended') fail();
      });
      active.postMessage({ type: 'start', port, source }, [port, source]);
    } catch {
      worker?.terminate();
      if (source && !source.locked) void source.cancel().catch(() => undefined);
      if (this.worker === worker) {
        this.worker = null;
        this.track = null;
      }
      port.close();
      this.failed();
    }
  }

  stop(): void {
    const worker = this.worker;
    this.worker = null;
    this.track = null;
    worker?.postMessage({ type: 'stop' });
  }
}
