import type { RecordingGraph } from './recording-input';
import { loudnessEase } from '../audio/loudness-ease';
import { retainCueSounds } from '../audio/cue-start-sounds';
import { CuedStartKeeper } from '../render/video/start/cued-start';
import { applyVideoEnvelope } from '../audio/video-envelope';
import { reportVideoCue, reportLoadedVideoCue } from '../render/video/start/video-cue-report';
import { videoSoundGain } from '../audio/sounds';
import {
  CROSSFADE_GO_LEAD_MS,
  type VideoCrossfade,
  videoFadeProgress,
} from '../../../shared/video-and-sound/video-cue';
import { bandsText, type ToneChain, toneThrough } from '../audio/tone-chain';
import type { EngineState } from '../../../shared/engine/state';
import {
  FADE_SOUND_LIMITS,
  type PlaybackSeek,
  playbackPosition,
  STREAM_SOUND_LIMITS,
} from '../../../shared/video-and-sound/media';
import { kindLevel, musicAside, soundGain, StepAside } from '../../../shared/video-and-sound/sound';
import { STREAM_SOUND_LATENCY, type DeviceChoice, type StreamTestSound } from '../../../shared/stream/stream';
import type { Sound } from '../audio/sounds';
import { soundMoved, soundsOf } from '../audio/sounds';
import { engineNow } from '../render/timer/clock';
import { startPlayback } from '../render/video/playback';
import { failureState, findDevice, setSoundState } from './camera';
import { useProgram } from './program-store';
import { keepSoundAhead, STREAM_SOUND_AHEAD_S } from './sound-ahead';
import { KEEP_OUTPUT_LEVEL } from '../render/video/start/cue-clock';

/*
 * The stream's sound: one input (the mixer's line in), held back by the
 * delay that lines it up with the camera's picture, and, when asked,
 * Drashti's own sound (videos and audio cues) for mandirs whose mixer
 * cannot send the hall's sound back. All of it is mixed here, in the
 * stream's sound page, at 48 kHz: none of it reaches a loudspeaker.
 *
 * Session 55, Part 7 (shared/video-and-sound/sound.ts): Drashti's own sound here plays as the hall's audio player plays it, each file
 * at its even loudness and the music stepping aside under a video with sound. X33: and at the operator's Audio and
 * Video levels, silent while one is muted (soundGain, the hall's own sum): the stream hears what the hall hears.
 */

/** How often the music's step aside is looked at (ms), as the audio player does. */
const LEVEL_MS = 50;

export const STREAM_SAMPLE_RATE = 48_000;

/**
 * The most a crossfade's incoming sound is started ahead of its fade (QA23-FADE-4; its lead's delay, s): an automatic
 * crossfade's Go comes a second ahead (QA23-FADE-9, CROSSFADE_GO_LEAD_MS), with room for a page whose clock reads it a
 * little early.
 */
const FADE_LEAD_MAX_S = (CROSSFADE_GO_LEAD_MS + 500) / 1000;

/** How long after its lead is set an incoming player's start is looked at (ms; QFP-7): it has played a moment. */
const LEAD_TRIM_AFTER_MS = 250;
/** A start this close to its aim is left as it is (ms). */
const LEAD_TRIM_MIN_MS = 5;
/** The lead is changed only this long, or more, before its first sound comes out of the delay (ms). */
const LEAD_TRIM_MARGIN_MS = 50;

/** Its clock `leadMs` earlier (QA23-FADE-4): a crossfade's incoming sound, aimed that far ahead and heard as late. */
function aheadBy(sound: Sound, leadMs: number): PlaybackSeek | undefined {
  if (leadMs <= 0) return sound.seek;
  const seek = sound.seek ?? { at: sound.startedAt, toMs: 0 };
  return { ...seek, at: seek.at - leadMs };
}

interface OwnSound {
  el: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  /** Between its source and its level: no delay, or a crossfade's incoming sound's lead (QA23-FADE-4, leadIn). */
  lead: DelayNode;
  /**
   * How far ahead it is aimed, heard that much later through `lead` (ms; 0 for none). Set at its Go (trimmed once,
   * QFP-7), and let go of by a pause or a jump; never set again.
   */
  leadMs: number;
  gain: GainNode;
  videoGain: GainNode | null;
  /** What it plays now (its start and end points and a jump, as the audio player follows them). */
  sound: Sound;
  /** Its tone's filters once its file has had a tone (alpha.20): as the hall hears it. */
  tone: ToneChain | null;
  stop: () => void;
  resync: () => void;
}

/** Tests only (alpha.23, the stream-clock seam): Main's clip in place of the sound input, asked once; null packaged. */
let testClip: Promise<StreamTestSound | null> | null = null;
const streamTestSound = (): Promise<StreamTestSound | null> =>
  (testClip ??= Promise.resolve()
    .then(() => window.drashti.stream.page.testSound())
    .catch(() => null));

export class StreamSound {
  readonly ctx = new AudioContext({ sampleRate: STREAM_SAMPLE_RATE, latencyHint: STREAM_SOUND_LATENCY });
  /** Everything the stream hears. */
  private readonly mix = this.ctx.createGain();
  private readonly delay = this.ctx.createDelay(1.5);
  private readonly meter = this.ctx.createAnalyser();
  private readonly out = this.ctx.createMediaStreamDestination();
  /**
   * Never silent to Chromium while its sound is in use (as a cued picture's graph, render/video/start/cue-clock.ts, QA21-S5-3; the
   * lead's limit, a22-cue): its device output hears nothing else, and 30 s after the page opened Chromium moved the
   * whole mix to a stand-in sink paced by a timer, 0.13-0.45 of real time on CI's Mac. This constant, below half a
   * 24-bit step, keeps the device's own real-time thread pulling it while connected; nothing reaches the mix, the
   * encoder or a loudspeaker. Off (an idle page): no sound output is held open.
   */
  private readonly keep = this.ctx.createConstantSource();
  private awake = false;
  private input: { key: string; stream: MediaStream; source: AudioNode; stop?: () => void } | null = null;
  /** The input last asked for, until it stops: asked again (inputs-in-turn.ts), it is not said to be starting again. */
  private asked: string | null = null;
  private own = new Map<string, OwnSound>();
  private ownOn = false;
  private readonly samples = new Float32Array(2048);
  /** The meter's spectrum, for its two bands (alpha.20, the tests' data-bands). */
  private readonly spectrum = new Float32Array(1024);
  /** The music's own level as it steps aside and comes back (Part 7, K), and the show it follows. */
  private readonly aside = new StepAside();
  private state: EngineState | null = null;
  private readonly cueState = new CuedStartKeeper();
  private cueStop: ReturnType<typeof setTimeout> | null = null;
  private levels: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.meter.fftSize = 2048;
    this.delay.connect(this.mix);
    this.mix.connect(this.meter);
    this.mix.connect(this.out);
    this.keep.offset.value = KEEP_OUTPUT_LEVEL;
    this.keep.start();
    document.body.dataset['audio'] = this.ctx.state;
    this.ctx.addEventListener('statechange', () => {
      document.body.dataset['audio'] = this.ctx.state;
    });
    void this.ctx.resume();
  }

  /** Keep the device output awake (live, recording, a sound tap listening, a cue waiting), or let it rest. */
  keepOutputAwake(on: boolean): void {
    if (on === this.awake) return;
    this.awake = on;
    if (on) this.keep.connect(this.ctx.destination);
    else this.keep.disconnect();
  }

  /** The stream's sound as a track, for the encoder. */
  track(): MediaStreamTrack | null {
    return this.out.stream.getAudioTracks()[0] ?? null;
  }

  recordingTrack(): MediaStreamTrack | null {
    return this.input?.stream.getAudioTracks()[0] ?? null;
  }
  /** The existing raw input, and a silent branch into the same graph for local recording. */
  recordingGraph(): RecordingGraph | null {
    return this.input ? { context: this.ctx, source: this.input.source, sink: this.mix } : null;
  }

  setDelay(ms: number): void {
    this.delay.delayTime.setValueAtTime(Math.max(0, Math.min(1000, ms)) / 1000, this.ctx.currentTime);
  }

  /** The loudest point just now, in dBFS (-100 for silence). */
  level(): number {
    this.meter.getFloatTimeDomainData(this.samples);
    let peak = 0;
    for (const v of this.samples) peak = Math.max(peak, Math.abs(v));
    return peak > 0 ? Math.max(-100, 20 * Math.log10(peak)) : -100;
  }

  /** Open the chosen sound input (or close it). */
  async useInput(choice: DeviceChoice | null): Promise<void> {
    const device = findDevice(choice, useProgram.getState().microphones);
    const key = choice ? (device?.id ?? 'missing') : '';
    if (this.input?.key === key) return;
    const again = key === this.asked;
    this.asked = key;
    this.closeInput();
    if (!choice) {
      setSoundState('none');
      return;
    }
    if (!device) {
      setSoundState('missing');
      return;
    }
    if (!again) setSoundState('starting');
    try {
      // Tests only (alpha.23, the stream-clock seam): Main's generated clip in place of the device, played on this
      // graph's own clock. Main never has one in a packaged Drashti.
      const clip = await streamTestSound();
      if (clip) {
        if (this.input) return;
        this.playClip(key, clip);
        setSoundState('on');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: { exact: device.id },
          // A mixer's feed as it is: no voice-call processing.
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: { ideal: 2 },
          sampleRate: { ideal: STREAM_SAMPLE_RATE },
        },
        video: false,
      });
      const source = this.ctx.createMediaStreamSource(stream);
      source.connect(this.delay);
      this.input = { key, stream, source };
      for (const t of stream.getAudioTracks())
        t.addEventListener('ended', () => {
          this.asked = null;
          this.closeInput();
          setSoundState('missing');
        });
      setSoundState('on');
    } catch (error) {
      setSoundState(failureState(error));
    }
  }

  private closeInput(): void {
    if (!this.input) return;
    this.input.stop?.();
    this.input.source.disconnect();
    for (const t of this.input.stream.getTracks()) t.stop();
    this.input = null;
  }

  /**
   * Tests only (the stream-clock seam): the clip as the sound input, from its first sample now, on this graph's clock.
   * Into the delay as a device's sound goes, and its own silent track for the speech tap's checks.
   */
  private playClip(key: string, clip: StreamTestSound): void {
    const buffer = this.ctx.createBuffer(1, Math.max(1, clip.samples.length), clip.rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < clip.samples.length; i++) data[i] = (clip.samples[i] ?? 0) / 32768;
    const player = this.ctx.createBufferSource();
    player.buffer = buffer;
    const track = this.ctx.createMediaStreamDestination();
    player.connect(track);
    player.connect(this.delay);
    player.start();
    this.input = {
      key,
      stream: track.stream,
      source: player,
      stop: () => {
        try {
          player.stop();
        } catch {
          // Already ended.
        }
        player.disconnect(track);
      },
    };
  }

  /** Drashti's own sound in the stream: what the audio player plays, in step with it. */
  setOwnSound(on: boolean, state: EngineState | null): void {
    this.ownOn = on;
    this.state = state;
    this.cueState.at(state, engineNow());
    if (this.cueStop) clearTimeout(this.cueStop);
    this.cueStop = null;
    // A stream page prepares the cue's silent sound even when its own mix is switched off.
    const wanted = new Map(
      (state ? soundsOf(state).filter((s) => on || s.prepared) : []).map((s) => [s.key, s]),
    );
    const release = on
      ? retainCueSounds(
          wanted,
          [...this.own.values()].map((p) => p.sound),
          state,
          engineNow(),
        )
      : null;
    if (release !== null)
      // eslint-disable-next-line no-restricted-syntax -- Dispose silent old players after the audio-thread gain step; no frame or sound start is timed here.
      this.cueStop = setTimeout(
        () => {
          this.cueStop = null;
          this.setOwnSound(this.ownOn, this.state);
        },
        Math.max(0, release - engineNow()),
      );
    for (const [key, own] of this.own) {
      if (wanted.has(key)) continue;
      own.stop();
      own.source.disconnect();
      own.lead.disconnect();
      own.videoGain?.disconnect();
      own.tone?.disconnect();
      own.el.remove();
      this.own.delete(key);
    }
    for (const sound of wanted.values()) {
      const current = this.own.get(sound.key);
      if (current) {
        // A jump, or new start or end points: it lands there at once, as the audio player's does (Session 52).
        const moved = soundMoved(current.sound, sound);
        const jumped = current.sound.seek?.at !== sound.seek?.at;
        const wasPrepared = current.sound.prepared === true;
        current.sound = sound;
        // A crossfade's Go reaching its cue's prepared player: started now, heard from the fade's moment (QA23-FADE-4).
        if (wasPrepared) this.leadIn(current);
        // Held paused, it lets go of its lead (a22-review-fade R2-M1): nothing plays into the delay then, so no pitch
        // changes, and Play resumes it in place, as it did before the lead, rather than a lead behind and a jump.
        if (current.leadMs > 0 && sound.seek?.paused) {
          current.lead.delayTime.setValueAtTime(0, this.ctx.currentTime);
          current.leadMs = 0;
          delete current.el.dataset['leadMs'];
        }
        // A jump lets go of it too (ui3-help-rail's A/V review, M1): kept, its delay would still hold the old place's
        // last second, heard over the new picture, and the new place a second late, for the rest of the video. Aimed
        // there without it, then its delay emptied once the player is sent, in the jump's own silence. Never at the Go
        // that set it, nor for new start or end points alone (no jump).
        const letGo = jumped && !wasPrepared && current.leadMs > 0;
        if (letGo) {
          current.leadMs = 0;
          delete current.el.dataset['leadMs'];
        }
        if (sound.prepared) reportLoadedVideoCue(sound.cueId, 'sound', current.el);
        if (moved) current.resync();
        if (letGo) current.lead.delayTime.setValueAtTime(0, this.ctx.currentTime);
        current.el.loop = sound.loop && !sound.clip;
        // Its tone (alpha.20), as the hall hears it, eased there while it plays.
        current.tone = toneThrough(this.ctx, current.lead, current.gain, current.tone, sound.tone ?? null);
        continue;
      }
      const el = document.createElement('audio');
      el.loop = sound.loop && !sound.clip;
      el.preload = 'auto';
      // Read by Web Audio: fetched as Drashti's media scheme allows any of its pages to (Part 7).
      el.crossOrigin = 'anonymous';
      el.dataset['key'] = sound.key;
      el.dataset['kind'] = sound.kind;
      // Sound decoded ahead (a21-s5b), asked before its file loads: retained after moving sound off the picture renderer.
      if (keepSoundAhead(el)) el.dataset['soundAhead'] = String(STREAM_SOUND_AHEAD_S);
      document.body.append(el);
      // Into the stream's mix only (an element taken into Web Audio no longer plays out loud).
      const source = this.ctx.createMediaElementSource(el);
      // No delay unless it is a crossfade's incoming sound started ahead of its fade (QA23-FADE-4, leadIn).
      const lead = this.ctx.createDelay(FADE_LEAD_MAX_S);
      source.connect(lead);
      const gain = this.ctx.createGain();
      gain.gain.value = this.levelOf(sound);
      lead.connect(gain).connect(this.mix);
      // Its file's tone (alpha.20), as the hall hears it: only Drashti's own sounds, never the sound input.
      const tone = toneThrough(this.ctx, lead, gain, null, sound.tone ?? null);
      const own: OwnSound = {
        el,
        source,
        lead,
        leadMs: 0,
        gain,
        videoGain: null,
        sound,
        tone,
        stop: () => undefined,
        resync: () => undefined,
      };
      // QA22-FADE-1 (alpha.23, the owner: "±8%, jump past 0.5 s"): in a crossfade, out of step, by speed and not a
      // jump: while it carries a real crossfade's envelope (a length, not a manual Go's 0 ms pair) and that fade is not
      // over by the engine's time (from the crossfade's state, a second before an automatic one's start, QA23-FADE-9,
      // or one Go lead before a press's, to its end; held while it is paused), never until the pair's take-away reaches
      // this page (a22-review-fade M1). Only a player there before its fade (the outgoing one, or the cue's prepared
      // one): one made inside a fade (this page started again in it) is put in place as ever, by a jump
      // (a22-review-x86 E5: 0.3 s at 8% would outlast it).
      const easeable = !sound.envelope || sound.prepared === true;
      const inFade = () => {
        const fade = own.sound.envelope?.fade;
        return !!fade && fade.durationMs > 0 && videoFadeProgress(fade, engineNow()) < 1;
      };
      const playback = startPlayback(el, {
        mediaId: sound.mediaId,
        startedAt: sound.startedAt,
        prepareScheduledStart: sound.cueId !== undefined,
        audible: true,
        limits: STREAM_SOUND_LIMITS,
        ease: () => (easeable && inFade() ? FADE_SOUND_LIMITS : null),
        onFrame: () => reportVideoCue(sound.cueId, 'sound', true),
        onError: () => reportVideoCue(sound.cueId, 'sound', false),
        timing: () => ({ loop: own.sound.loop, clip: own.sound.clip, seek: aheadBy(own.sound, own.leadMs) }),
      });
      own.stop = playback;
      own.resync = playback.resync;
      this.own.set(sound.key, own);
    }
    this.applyLevels();
    if (this.own.size > 0 && !this.levels)
      // eslint-disable-next-line no-restricted-syntax -- never decides a frame: how loud Drashti's own sound is in the stream's mix
      this.levels = setInterval(() => {
        this.applyLevels();
      }, LEVEL_MS);
    else if (this.own.size === 0 && this.levels) {
      clearInterval(this.levels);
      this.levels = null;
    }
  }

  /**
   * QA23-FADE-4 (the owner: "A: strict test, fix late start (Rec.)"): a crossfade's incoming sound is started as its
   * Go reaches this page, not when a timer comes at the fade's moment. On CI's two-core Windows that timer fired
   * 34-228 ms late (this page's main thread starved) and the sound began the fade up to 0.2 s behind. From now on its
   * player is aimed that far ahead, and its sound goes into the mix through a delay of just that much, set once before
   * it plays (a delay changed while it plays would change its pitch): heard from the fade's own moment, by the audio
   * clock. Only a real crossfade's (a length), from its cue's prepared player, once; a Go that comes after its moment,
   * a manual Go (no crossfade) and the outgoing sound start as before. An automatic crossfade's Go comes a second ahead
   * (QA23-FADE-9, the owner: "Start it early, unheard (Rec.)"), so its lead is about a second: the incoming sound is
   * playing, unheard behind it, before the fade's own busy moment (on CI's two-core Windows, 0.77 s with nothing done on
   * this page's main thread from a fade's start).
   */
  private leadIn(own: OwnSound): void {
    const s = own.sound;
    const fade = s.envelope?.role === 'in' ? s.envelope.fade : null;
    if (own.leadMs > 0 || !fade || fade.durationMs <= 0 || !s.seek || s.seek.paused) return;
    const ahead = Math.min(FADE_LEAD_MAX_S * 1000 - 10, s.seek.at - engineNow());
    if (ahead < 5) return;
    own.lead.delayTime.setValueAtTime(ahead / 1000, this.ctx.currentTime);
    own.leadMs = ahead;
    own.el.dataset['leadMs'] = String(Math.round(ahead));
    // eslint-disable-next-line no-restricted-syntax -- looks once where its start landed; never times a frame or a sound's start
    setTimeout(() => {
      this.trimLead(own, fade);
    }, LEAD_TRIM_AFTER_MS);
  }

  /**
   * QFP-7 (lead 2, answered by lead, owner away): with its lead, a crossfade's incoming player still started about
   * 0.1 s late on CI's two-core Windows (its play() from paused on a busy page; a22-fadeprep-1125-115335-81323), and was
   * heard that much behind from the fade's start. Its sound is in the delay's leading silence until then, so the delay
   * is shortened by how late the start landed (lengthened for an early one), and its aim with it: heard on time, and
   * nothing passes the delay yet, so no pitch changes and no jump. Once, and only while that silence lasts with room
   * to spare; a player not yet playing is looked at again a little later.
   */
  private trimLead(own: OwnSound, fade: VideoCrossfade): void {
    if (this.own.get(own.sound.key) !== own || own.leadMs <= 0) return;
    const el = own.el;
    const now = engineNow();
    if (el.paused || el.seeking || !(el.readyState >= 3) || !Number.isFinite(el.currentTime)) {
      if (now + LEAD_TRIM_AFTER_MS < fade.at)
        // eslint-disable-next-line no-restricted-syntax -- looks again where its start landed; never times a frame or a sound's start
        setTimeout(() => {
          this.trimLead(own, fade);
        }, 100);
      return;
    }
    const s = own.sound;
    const aimed = { startedAt: s.startedAt, loop: s.loop, clip: s.clip, seek: aheadBy(s, own.leadMs) };
    const lateMs = (playbackPosition(aimed, el.duration, now) - el.currentTime) * 1000;
    // Its first sound comes out of the delay at the fade's moment plus how late it is: change nothing that close.
    if (Math.abs(lateMs) < LEAD_TRIM_MIN_MS || now + LEAD_TRIM_MARGIN_MS >= fade.at + lateMs) return;
    const lead = own.leadMs - lateMs;
    if (lead < 0 || lead > FADE_LEAD_MAX_S * 1000 - 10) return;
    own.lead.delayTime.setValueAtTime(lead / 1000, this.ctx.currentTime);
    own.leadMs = lead;
    el.dataset['leadMs'] = String(Math.round(lead));
    el.dataset['leadTrimMs'] = String(Math.round(lateMs));
  }

  /**
   * How loud a sound plays in the mix now: its volume, its file's even gain, the music's step aside (Part 7), and its
   * kind's level, 0 while muted (X33).
   */
  private levelOf(sound: Sound, musicLevel = this.musicLevel()): number {
    return sound.volume * soundGain(sound, musicLevel, this.state);
  }

  /** The music's level now (Part 7, K), by the engine's time. */
  private musicLevel(): number {
    const now = engineNow();
    return this.aside.levelAt(musicAside(this.cueState.at(this.state, now), now), now);
  }

  /** Every own sound's gain, as the show has it now, eased there so no change clicks. */
  private applyLevels(): void {
    const musicLevel = this.musicLevel();
    // One reading of the engine's time for every sound (a22-review-fade R2-S3): a fade's two gains from the same
    // moment, never split by a pause of this page's thread between two reads (one of ~100 was 63 ms stale on CI).
    const now = engineNow();
    for (const own of this.own.values()) {
      if ((own.sound.prepared || own.sound.envelope) && !own.videoGain) {
        own.videoGain = this.ctx.createGain();
        own.gain.disconnect();
        own.gain.connect(own.videoGain).connect(this.mix);
      }
      if (own.videoGain) applyVideoEnvelope(own.videoGain, own.sound, now);
      if (own.sound.envelope)
        own.el.dataset['crossfadeGain'] = String(Math.round(videoSoundGain(own.sound, now) * 1e6) / 1e6);
      else delete own.el.dataset['crossfadeGain'];
      const value = this.levelOf(own.sound, musicLevel);
      const level = kindLevel(this.state, own.sound.kind);
      const ease = loudnessEase(own.gain.gain, own.sound.gain ?? 1, level, value, this.ctx.currentTime);
      own.gain.gain.setTargetAtTime(value, this.ctx.currentTime, ease);
    }
    // How loud the stream is low down and high up (alpha.20, the tests' meter of Sound and picture…'s tones).
    document.body.dataset['bands'] = bandsText(this.meter, this.spectrum);
  }

  /** Whether Drashti's own sound is going in. */
  get ownSound(): boolean {
    return this.ownOn;
  }
}
