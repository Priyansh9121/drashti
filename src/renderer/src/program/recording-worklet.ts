import { RECORDING_RATE, RecordingResampler } from './recording-resampler';

// AudioWorkletGlobalScope is separate from Window; TypeScript's DOM library does not describe its processor API.
declare const sampleRate: number;
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
  abstract process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;

/** Only raw mono sound crosses the port, in 100 ms batches. The branch itself always outputs silence. */
class RecordingProcessor extends AudioWorkletProcessor {
  private readonly resampler = new RecordingResampler();
  private mono = new Float32Array(128);
  private batch = new Int16Array(RECORDING_RATE / 10);
  private count = 0;
  private startAt = 0;
  private stopped = false;

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<unknown>) => {
      if (event.data === 'stop') this.stopped = true;
    };
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    for (const channel of outputs[0] ?? []) channel.fill(0);
    if (this.stopped) return false;
    const channels = inputs[0];
    const frames = channels?.[0]?.length ?? 0;
    if (!channels?.length || !frames) return true;
    if (this.mono.length !== frames) this.mono = new Float32Array(frames);
    this.mono.fill(0);
    for (const channel of channels)
      for (let i = 0; i < frames; i += 1)
        this.mono[i] = (this.mono[i] ?? 0) + (channel[i] ?? 0) / channels.length;
    const samples = this.resampler.push(this.mono, sampleRate);
    // eslint-disable-next-line no-restricted-properties -- raw microphone capture time, never a picture-frame decision
    const heardAt = Date.now();
    for (let i = 0; i < samples.length; i++) {
      const at = heardAt - ((samples.length - 1 - i) / RECORDING_RATE) * 1000;
      if (this.count === 0) this.startAt = at;
      this.batch[this.count++] = samples[i] ?? 0;
      if (this.count === this.batch.length) {
        this.port.postMessage({ samples: this.batch, startAt: this.startAt, endAt: at }, [this.batch.buffer]);
        this.batch = new Int16Array(RECORDING_RATE / 10);
        this.count = 0;
      }
    }
    return true;
  }
}
registerProcessor('drashti-recording-input', RecordingProcessor);
