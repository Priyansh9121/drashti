import { MEDIA_SCHEME } from '../../../shared/video-and-sound/media';
import { OPENING_MS, openingSoundCurve } from '../../../shared/wallpapers/opening';

/*
 * The opening pack's sound as the opening plays (alpha.16, the owner's words of 11 Nov 2026; shared/wallpapers/opening.ts): in the
 * operator window only, through Web Audio to this computer's own sound as the system has it, never the show's chosen
 * sound output, the stream, a node or a phone. Its loudness for the whole two seconds is given to the audio thread as
 * it starts (in from silence, gently, out to silence: openingSoundCurve), so the window's busy start never makes it
 * uneven; a longer file is silent by then and stopped, and one ended sooner (a key, a click) fades out in about a tenth
 * of a second, never cut.
 *
 * Played from its own bytes (alpha.28, a28-hidden): Main gives the kept copy through the bridge (opening:sound), Web
 * Audio decodes it, and a buffer source plays it. Until alpha.27 an <audio> element fed it in; on CI's Mac a launch's
 * media were held about 15-16 s (until the GPU process said which video decoders it has), and that element, made
 * inside the hold, stayed at readyState 0: silent (P10, macp9). Web Audio's decoding waits on no media pipeline.
 * Decoded only after it was started, it starts where its two seconds have got to, with the photo; after them, never.
 *
 * Its mark is in the page (data-opening-sound, hidden), for the tests, as the audio player's element is: how loud its
 * way out is now (data-level, dBFS, -100 for silence), where it is in its file (data-at, s), its file's length once
 * decoded (data-decoded, s; 0 before), where its bytes came from (data-from), and data-state: loading, ready, playing,
 * done, or failed (no bytes, or bytes it cannot decode: then it is silent).
 */

/** How often its way out is measured, and its end looked for (ms). */
const METER_MS = 50;
/** Ended sooner: it fades out over about this long (ms), then stops. */
const STOP_MS = 120;
/** Its end on the audio clock is waited for this much longer on the page's own, should that clock never run (ms). */
const LATE_MS = 1000;

const SOUND_ADDRESS = new RegExp(`^${MEDIA_SCHEME}://opening-sound/([0-9a-f]{64})$`, 'u');

export interface OpeningSoundPlayer {
  /** Play it now, with the photo (once: asked again, nothing). */
  start(): void;
  /** Stop it (faded out quickly if it still sounds) and let it go. */
  stop(): void;
}

type SoundState = 'loading' | 'ready' | 'playing' | 'done' | 'failed';

/** The sound at `url` (its kept copy's address), loading, ready to start; null where it cannot be had (then none). */
export function openingSound(url: string): OpeningSoundPlayer | null {
  const sha256 = SOUND_ADDRESS.exec(url)?.[1];
  if (!sha256) return null;
  let context: AudioContext;
  try {
    context = new AudioContext();
  } catch {
    return null;
  }
  let graph: { shape: GainNode; end: GainNode; meter: AnalyserNode };
  try {
    graph = { shape: context.createGain(), end: context.createGain(), meter: context.createAnalyser() };
  } catch {
    void context.close().catch(() => undefined);
    return null;
  }
  const { shape, end, meter } = graph;
  shape.gain.value = 0;
  meter.fftSize = 2048;
  shape.connect(end).connect(context.destination);
  end.connect(meter);
  // Never left waiting: the operator window plays without a gesture.
  void context.resume().catch(() => undefined);
  const mark = document.createElement('span');
  mark.hidden = true;
  mark.dataset['openingSound'] = '';
  mark.dataset['level'] = '-100';
  mark.dataset['at'] = '0';
  mark.dataset['decoded'] = '0';
  mark.dataset['from'] = 'bridge';
  const say = (state: SoundState) => {
    mark.dataset['state'] = state;
  };
  say('loading');
  document.body.append(mark);

  const samples = new Float32Array(meter.fftSize);
  let buffer: AudioBuffer | null = null;
  let failed = false;
  /** Its buffer source, once it sounds, with where in its file it began and when on the audio clock. */
  let playing: { source: AudioBufferSourceNode; offset: number; at: number } | null = null;
  /** Its two seconds on the audio clock, once started: from, and how long (s). */
  let span: { from: number; seconds: number } | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let late: ReturnType<typeof setTimeout> | null = null;
  let gone = false;

  /** Where it is in its file (s): never past where its two seconds end. */
  const position = () => {
    if (!playing || !span) return 0;
    const until = Math.min(context.currentTime, span.from + span.seconds);
    return Math.max(0, playing.offset + (until - playing.at));
  };
  /** Silent: stopped where it is, and measured no more. */
  const hush = () => {
    if (timer) clearInterval(timer);
    if (late) clearTimeout(late);
    timer = null;
    late = null;
    mark.dataset['at'] = String(position());
    mark.dataset['level'] = '-100';
    try {
      playing?.source.stop();
    } catch {
      // Already stopped.
    }
    if (!failed) say('done');
  };
  /** Sound now, if it is decoded and started, from where its two seconds have got to; after them, never. */
  const sound = () => {
    if (!buffer || !span || playing || gone) return;
    const into = context.currentTime - span.from;
    if (into >= span.seconds) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(shape);
    const now = context.currentTime;
    source.start(now, into);
    source.stop(span.from + span.seconds);
    playing = { source, offset: into, at: now };
    say('playing');
  };

  void window.drashti.opening
    .sound(sha256)
    .then(async (bytes) => {
      if (!bytes) throw new Error('no sound');
      // decodeAudioData takes its buffer away: given a copy of exactly these bytes.
      const decoded = await context.decodeAudioData(bytes.slice().buffer);
      if (gone) return;
      buffer = decoded;
      mark.dataset['decoded'] = String(decoded.duration);
      if (span) sound();
      else say('ready');
    })
    .catch(() => {
      if (gone) return;
      failed = true;
      say('failed');
    });

  return {
    start() {
      if (span || gone) return;
      // The two seconds, or the file's own length when it is shorter (known once decoded).
      const length = buffer ? Math.min(OPENING_MS, buffer.duration * 1000) : OPENING_MS;
      const from = context.currentTime;
      span = { from, seconds: length / 1000 };
      shape.gain.setValueCurveAtTime(Float32Array.from(openingSoundCurve(length)), from, length / 1000);
      sound();
      timer = setInterval(() => {
        meter.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const v of samples) sum += v * v;
        const rms = Math.sqrt(sum / samples.length);
        mark.dataset['level'] = String(rms > 0 ? Math.max(-100, Math.round(20 * Math.log10(rms))) : -100);
        mark.dataset['at'] = String(position());
        // Its two seconds are over on the audio clock (silent since): stopped.
        if (context.currentTime >= from + length / 1000 + METER_MS / 1000) hush();
      }, METER_MS);
      late = setTimeout(hush, length + LATE_MS);
    },
    stop() {
      if (gone) return;
      gone = true;
      const done = () => {
        hush();
        playing?.source.disconnect();
        mark.remove();
        void context.close().catch(() => undefined);
      };
      if (!playing || mark.dataset['state'] !== 'playing') {
        done();
        return;
      }
      // Ended sooner: out quickly, never cut.
      end.gain.setTargetAtTime(0, context.currentTime, STOP_MS / 4000);
      setTimeout(done, STOP_MS);
    },
  };
}
