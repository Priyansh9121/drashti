import { startLiveHealth } from '../engine/start-live-health';
import { loudnessEase } from './loudness-ease';
import { retainCueSounds } from './cue-start-sounds';
import { CuedStartKeeper } from '../render/video/start/cued-start';
import { applyVideoEnvelope } from './video-envelope';
import { reportVideoCue, reportLoadedVideoCue } from '../render/video/start/video-cue-report';
import { videoSoundGain } from './sounds';
import { bandsText, type ToneChain, toneThrough } from './tone-chain';
import type { AudioDevice } from '../../../shared/video-and-sound/audio';
import { resolveOutput } from '../../../shared/video-and-sound/audio';
import type { EngineState } from '../../../shared/engine/state';
import { playbackSpanMs, SOUND_LIMITS } from '../../../shared/video-and-sound/media';
import { kindLevel, musicAside, soundGain, StepAside } from '../../../shared/video-and-sound/sound';
import { connectEngine, useEngine } from '../engine/engine-store';
import { engineNow } from '../render/timer/clock';
import { startPlayback } from '../render/video/playback';
import { type Sound, soundMoved, soundsOf } from './sounds';

/*
 * The audio player: the one place Drashti makes sound. A hidden window of
 * its own (so an operator-window crash never cuts the sound), it follows the
 * show engine like an output and plays every sound on the output the
 * operator chose, in step with the pictures.
 *
 * Session 55, Part 7 (shared/video-and-sound/sound.ts): every sound goes through Web Audio, each through a gain of its own, so a file
 * plays at its even loudness (a quiet one made louder than an element's volume can) and the music steps aside under a
 * video with sound, fading over about a second. Its element's volume still carries its own volume and fades.
 *
 * X33: the operator's Audio and Video levels and mutes are in that gain too (shared/video-and-sound/sound.ts soundGain, the one sum the
 * stream's page plays by as well). Moving one only eases each gain there, in a few tens of milliseconds, so it never
 * clicks, and never stops, starts again or moves a sound in its file.
 */

interface Player {
  el: HTMLAudioElement;
  stop: () => void;
  /** Its own volume (0 to 1), which a fade works towards. */
  volume: number;
  fadeOutMs: number;
  /** A fade under way. */
  fade: ReturnType<typeof setInterval> | null;
  /** The sound as the show has it now (its start and end points, a jump). */
  sound: Sound;
  resync: () => void;
  /** Its gain (Part 7): even loudness, and the music stepping aside; null where Web Audio could not be had. */
  level: GainNode | null;
  videoLevel: GainNode | null;
  /** Its element's way into Web Audio, and its tone's filters once its file has had a tone (alpha.20). */
  source: MediaElementAudioSourceNode | null;
  tone: ToneChain | null;
  /** What its gain was last given (-1: nothing yet). */
  levelSet: number;
}

/** How often the music's step aside and each file's gain are looked at (ms). */
const LEVEL_MS = 50;

/** An AudioContext that can play on a chosen output (Chromium's setSinkId, which TypeScript's DOM types lack). */
type SinkContext = AudioContext & {
  readonly sinkId?: string;
  setSinkId?: (sinkId: string) => Promise<void>;
};

/**
 * Every sound's way out (Part 7): one AudioContext on the chosen output, made with the first sound. Null where it
 * could not be made (each file then plays as it is, straight to the output, as before Part 7).
 */
let context: SinkContext | null = null;
let contextTried = false;
/** A running context must advance every few audio buffers. Device loss can stop it without a statechange. */
const CONTEXT_STALL_MS = 150;
let contextProgress: { time: number; at: number } | null = null;
let contextRecovering = false;
/**
 * With nothing playing for this long, the way out rests until the next sound (alpha.31): once a sound had played, the
 * page went on working out silence some hundreds of times a second for the rest of the service. Chromium lets go of the
 * output itself after 30 s of silence, so the next sound has no more to start than it had before.
 */
const REST_MS = 30_000;
let rest: ReturnType<typeof setTimeout> | null = null;
let resting = false;
/** What every sound goes through on its way out, and a meter on it, in the tests alone (data-level: audio-window.ts). */
let master: GainNode | null = null;
let meter: AnalyserNode | null = null;
const METERED =
  new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('meter') === '1';

function audioContext(): AudioContext | null {
  // A sound is about to play (one cued too, well before its Go): no rest now, and none any more.
  if (rest) clearTimeout(rest);
  rest = null;
  if (resting) {
    resting = false;
    void context?.resume().catch(() => undefined);
  }
  if (contextTried) return context;
  contextTried = true;
  try {
    const made: SinkContext = new AudioContext();
    if (typeof made.setSinkId !== 'function') {
      void made.close();
      return null;
    }
    master = made.createGain();
    master.connect(made.destination);
    if (METERED) {
      meter = made.createAnalyser();
      meter.fftSize = 2048;
      master.connect(meter);
    }
    // Never left waiting: the page plays without a gesture, and an output that came back carries on.
    made.addEventListener('statechange', () => {
      if (made.state === 'suspended' && !contextRecovering && !resting)
        void made.resume().catch(() => undefined);
    });
    void made.resume().catch(() => undefined);
    context = made;
    moveOutput(outputTarget);
    // The choice can predate the first sound. A failed first application must enter the same recovery path.
    void outputMoves.then(() => {
      if (outputFailed) void findOutputs();
    });
  } catch {
    context = null;
  }
  return context;
}

/** The context's output: the chosen one, or the system default when it cannot be used. */
async function playOn(id: string): Promise<string | null> {
  const set = context?.setSinkId?.bind(context);
  if (!set) return id;
  try {
    await set(id);
    return id;
  } catch {
    try {
      await set('');
      return '';
    } catch {
      return null;
    }
  }
}

/** The music's own level as it steps aside and comes back (Part 7, K). */
const aside = new StepAside();
const cueState = new CuedStartKeeper();
let cueStop: ReturnType<typeof setTimeout> | null = null;
let levels: ReturnType<typeof setInterval> | null = null;
const meterSamples = new Float32Array(2048);
/** The meter's spectrum, for its two bands (alpha.20, the tests' data-bands). */
const meterSpectrum = new Float32Array(1024);

/**
 * Give a player's gain its level: its file's even gain, times the music's step aside for the music, times its kind's
 * level (Audio's or Video's, X33: 0 while muted). `now`: the engine's time its caller read once for every player.
 */
function setLevel(player: Player, musicLevel: number, now: number): void {
  const c = context;
  if ((player.sound.prepared || player.sound.envelope) && !player.videoLevel && player.level && c && master) {
    player.videoLevel = c.createGain();
    player.level.disconnect();
    player.level.connect(player.videoLevel).connect(master);
  }
  const state = useEngine.getState().state;
  const envelope = videoSoundGain(player.sound, engineNow());
  // For the tests and diagnostics: its crossfade gain at the moment every player's is read for (as the stream's page
  // does, a22-review-fade R2-S3), so a fade's two gains are of one moment, never split by a pause of this page's thread
  // between two players (GA29l's Mac: the two summed to 1.013). The sound itself is untouched.
  if (player.sound.envelope) {
    player.el.dataset['crossfadeGain'] = String(Math.round(videoSoundGain(player.sound, now) * 1e6) / 1e6);
    player.el.dataset['crossfadeAt'] = String(now);
  } else delete player.el.dataset['crossfadeGain'];
  if (player.videoLevel) applyVideoEnvelope(player.videoLevel, player.sound, engineNow());
  const value = Math.round(soundGain(player.sound, musicLevel, state) * 1000) / 1000;
  // Where Web Audio could not be had, the file plays as it is (as before Part 7), and silent while its kind is muted
  // or at 0 %: a mute always holds.
  if (!player.level) {
    player.el.muted = kindLevel(state, player.sound.kind) === 0;
    if (player.sound.envelope || player.sound.prepared) player.el.volume = player.volume * envelope;
  }
  const ease =
    player.level && c
      ? loudnessEase(
          player.level.gain,
          player.sound.gain ?? 1,
          kindLevel(state, player.sound.kind),
          value,
          c.currentTime,
        )
      : 0;
  if (player.levelSet === value) return;
  const first = player.levelSet < 0;
  player.levelSet = value;
  // For the tests and diagnostics: the gain this sound plays with now.
  player.el.dataset['gain'] = String(value);
  // Its first level at once; after that, smoothly (a few milliseconds), so no change clicks.
  if (player.level && c) {
    if (first) player.level.gain.value = value;
    else player.level.gain.setTargetAtTime(value, c.currentTime, ease);
  }
}

/** The music's level now, and every player's gain to go with it (each LEVEL_MS while anything plays). */
function applyLevels(): void {
  const now = engineNow();
  const musicLevel = aside.levelAt(musicAside(cueState.at(useEngine.getState().state, now), now), now);
  for (const player of [...players.values(), ...fadingOut]) setLevel(player, musicLevel, now);
  keepContextPlaying();
  document.body.dataset['aside'] = String(musicLevel < 1);
  if (meter) {
    meter.getFloatTimeDomainData(meterSamples);
    let sum = 0;
    for (const v of meterSamples) sum += v * v;
    const rms = Math.sqrt(sum / meterSamples.length);
    // For the tests: how loud the way out is now (dBFS, -100 for silence).
    document.body.dataset['level'] = String(
      rms > 0 ? Math.max(-100, Math.round(20 * Math.log10(rms))) : -100,
    );
    // And how loud it is low down and high up (alpha.20, Sound and picture…'s tones): "low,high" in dB.
    document.body.dataset['bands'] = bandsText(meter, meterSpectrum);
  }
  if (players.size === 0 && fadingOut.size === 0) {
    if (levels) clearInterval(levels);
    levels = null;
    if (context && !resting)
      rest ??= setTimeout(() => {
        rest = null;
        resting = true;
        void context?.suspend().catch(() => undefined);
      }, REST_MS);
  }
}

/** Ramp an element's volume to `to` over `ms` (an audio playlist's short fades); then `done`. */
function fadeTo(player: Player, to: number, ms: number, done?: () => void): void {
  if (player.fade) clearInterval(player.fade);
  player.fade = null;
  const from = player.el.volume;
  if (ms <= 0 || from === to) {
    player.el.volume = to;
    done?.();
    return;
  }
  const start = performance.now();
  player.fade = setInterval(() => {
    const t = Math.min(1, (performance.now() - start) / ms);
    player.el.volume = Math.max(0, Math.min(1, from + (to - from) * t));
    if (t >= 1) {
      if (player.fade) clearInterval(player.fade);
      player.fade = null;
      done?.();
    }
  }, 25);
}

/**
 * How loud a deck's video or sound is where it plays now (Session 54, C2): its own volume, faded in from its start
 * point and out before its end point as its deck says, by where the element is (which the engine's time keeps it at).
 */
function fadedVolume(player: Player): number {
  const f = player.sound.fades;
  const el = player.el;
  if (!f || !Number.isFinite(el.duration) || el.duration <= 0) return player.volume;
  const { start, end } = playbackSpanMs(player.sound.clip, el.duration * 1000);
  const at = el.currentTime * 1000;
  const k = Math.min(1, f.inMs > 0 ? (at - start) / f.inMs : 1, f.outMs > 0 ? (end - at) / f.outMs : 1);
  return Math.max(0, Math.min(1, player.volume * k));
}

/** How often a deck's fades are applied (ms). */
const DECK_FADE_MS = 50;

/** Players fading out after they stopped (still sounding for a moment). */
const fadingOut = new Set<Player>();

const players = new Map<string, Player>();
/** The route actually applied, rather than the one a native switch was merely asked to use. */
let sinkId = '';
let outputTarget = '';
let outputFailed = false;
let chosen: AudioDevice | null = null;
/** The choice the current output belongs to: a different operator choice never inherits its hold. */
let sinkChoice: AudioDevice | null = null;
/** A TV can disappear briefly while its HDMI connection renegotiates. Confirm the loss before moving sound. */
const OUTPUT_HOLD_MS = 2000;
const OUTPUT_RECHECK_MS = 500;
let missingOutputAt: number | null = null;
let outputRecheck: ReturnType<typeof setTimeout> | null = null;
/** Older device lists and probes must never override a newer list or the operator's next choice. */
let outputCheck = 0;
/** Device moves finish in order, even when the operator chooses again during a slow switch. */
let outputMoves = Promise.resolve();

function moveOutput(id: string): void {
  outputTarget = id;
  outputMoves = outputMoves.then(async () => {
    if (id !== outputTarget) return;
    // Several lists can arrive during one native move. Once it succeeds, queued copies must not rebuild it again.
    if (id === sinkId && !outputFailed && (!context || context.sinkId === id)) return;
    const applied = await Promise.all([
      playOn(id),
      ...[...players.values(), ...fadingOut]
        .filter((p) => !p.level)
        .map(async (p) => {
          try {
            await p.el.setSinkId(id);
            return id;
          } catch {
            return null;
          }
        }),
    ]);
    outputFailed = applied.some((route) => route !== id);
    sinkId = outputFailed ? (applied.find((route) => route !== id) ?? sinkId) : id;
    if (outputFailed) recheckOutputs(OUTPUT_RECHECK_MS);
  });
}

function recheckOutputs(ms: number): void {
  if (outputRecheck) clearTimeout(outputRecheck);
  outputRecheck = setTimeout(() => {
    outputRecheck = null;
    void findOutputs();
  }, ms);
}

/** Resume alone is a no-op on a context that still says running: stop and resume that same graph once. */
function keepContextPlaying(): void {
  const c = context;
  const soundingAt = engineNow();
  const sounding = [...players.values(), ...fadingOut].some(
    (p) =>
      p.level &&
      videoSoundGain(p.sound, soundingAt) > 0 &&
      p.levelSet > 0 &&
      p.el.volume > 0 &&
      !p.el.muted &&
      !p.el.paused &&
      p.el.playbackRate !== 0 &&
      !p.el.ended &&
      p.el.readyState >= 2,
  );
  if (c?.state !== 'running' || !sounding || contextRecovering) {
    contextProgress = null;
    return;
  }
  const time = c.currentTime;
  const now = performance.now();
  if (time !== contextProgress?.time) {
    contextProgress = { time, at: now };
    return;
  }
  if (now - contextProgress.at < CONTEXT_STALL_MS) return;
  contextProgress = null;
  contextRecovering = true;
  void c
    .suspend()
    .then(() => c.resume())
    .catch(() => undefined)
    .finally(() => {
      contextRecovering = false;
      contextProgress = null;
    });
}

function play(state: EngineState | null): void {
  cueState.at(state, engineNow());
  if (cueStop) clearTimeout(cueStop);
  cueStop = null;
  const wanted = new Map((state ? soundsOf(state) : []).map((s) => [s.key, s]));
  const release = retainCueSounds(
    wanted,
    [...players.values()].map((p) => p.sound),
    state,
    engineNow(),
  );
  if (release !== null)
    cueStop = setTimeout(
      () => {
        cueStop = null;
        play(useEngine.getState().state);
      },
      Math.max(0, release - engineNow()),
    );
  for (const [key, player] of players) {
    if (wanted.has(key)) continue;
    players.delete(key);
    const end = () => {
      fadingOut.delete(player);
      player.stop();
      player.level?.disconnect();
      player.videoLevel?.disconnect();
      player.tone?.disconnect();
      player.el.remove();
    };
    // An audio playlist's track fades out (it was paused, moved on, or cleared); other sounds stop at once.
    if (player.fadeOutMs > 0) {
      fadingOut.add(player);
      fadeTo(player, 0, player.fadeOutMs, end);
    } else end();
  }
  for (const sound of wanted.values()) {
    const current = players.get(sound.key);
    if (current) {
      // A jump, or new start or end points: it lands there at once, with its picture (Session 52).
      const moved = soundMoved(current.sound, sound);
      current.sound = sound;
      if (sound.prepared) reportLoadedVideoCue(sound.cueId, 'sound', current.el);
      if (moved) current.resync();
      // Its tone (alpha.20), eased there while it plays.
      if (context && current.source && current.level)
        current.tone = toneThrough(context, current.source, current.level, current.tone, sound.tone ?? null);
      current.el.loop = sound.loop && !sound.clip;
      if (current.volume !== sound.volume) {
        current.volume = sound.volume;
        if (!current.fade) current.el.volume = sound.volume;
      }
      continue;
    }
    const el = document.createElement('audio');
    el.loop = sound.loop && !sound.clip;
    el.volume = sound.fadeInMs || sound.fades?.inMs ? 0 : sound.volume;
    el.preload = 'auto';
    // Read by Web Audio (Part 7): the file is fetched as Drashti's media scheme allows any of its pages to.
    el.crossOrigin = 'anonymous';
    el.dataset['key'] = sound.key;
    el.dataset['mediaId'] = sound.mediaId;
    // Which of the operator's levels it plays under (X33): for the tests and diagnostics.
    el.dataset['kind'] = sound.kind;
    document.body.append(el);
    // Through its own gain to the chosen output (Part 7); straight out where Web Audio could not be had.
    const c = audioContext();
    let level: GainNode | null = null;
    let source: MediaElementAudioSourceNode | null = null;
    let tone: ToneChain | null = null;
    if (c && master) {
      try {
        level = c.createGain();
        source = c.createMediaElementSource(el);
        source.connect(level).connect(master);
        // Its file's tone (alpha.20): filters between its source and its gain, only for a file that has one.
        tone = toneThrough(c, source, level, null, sound.tone ?? null);
      } catch {
        level = null;
        source = null;
      }
    }
    if (!level) void el.setSinkId(sinkId).catch(() => undefined);
    // Sound jumps later, and changes speed less, than pictures do: a skip or a pitch change is heard.
    const player: Player = {
      el,
      volume: sound.volume,
      fadeOutMs: sound.fadeOutMs ?? 0,
      fade: null,
      sound,
      stop: () => undefined,
      resync: () => undefined,
      level,
      videoLevel: null,
      levelSet: -1,
      source,
      tone,
    };
    // Its level before it makes a sound: the music already aside under a video playing, a file at its even loudness.
    const now = engineNow();
    setLevel(player, aside.levelAt(musicAside(cueState.at(useEngine.getState().state, now), now), now), now);
    const playback = startPlayback(el, {
      mediaId: sound.mediaId,
      startedAt: sound.startedAt,
      prepareScheduledStart: sound.cueId !== undefined,
      audible: true,
      limits: SOUND_LIMITS,
      timing: () => ({ loop: player.sound.loop, clip: player.sound.clip, seek: player.sound.seek }),
      onFrame: () => reportVideoCue(sound.cueId, 'sound', true),
      onError: () => reportVideoCue(sound.cueId, 'sound', false),
      // An audio playlist's track fades in once it has its first sound.
      ...(sound.fadeInMs
        ? {
            onFrame: () => {
              fadeTo(player, player.volume, sound.fadeInMs ?? 0);
            },
          }
        : {}),
    });
    // A deck's fades (Session 54, C2), by where it plays, while it plays.
    const deckFade = sound.fades
      ? setInterval(() => {
          if (!player.fade) player.el.volume = fadedVolume(player);
        }, DECK_FADE_MS)
      : null;
    player.stop = () => {
      if (deckFade) clearInterval(deckFade);
      playback();
    };
    player.resync = playback.resync;
    players.set(sound.key, player);
  }
  document.body.dataset['fading'] = String(fadingOut.size);
  // The gains follow at once (a file measured, a video come or gone), then every LEVEL_MS while anything plays.
  applyLevels();
  if (!levels && (players.size > 0 || fadingOut.size > 0)) levels = setInterval(applyLevels, LEVEL_MS);
}

/** Look at the sound outputs, keeping a playing choice through a brief HDMI/device-list interruption. */
async function findOutputs(): Promise<void> {
  const check = ++outputCheck;
  const choice = chosen;
  if (outputRecheck) clearTimeout(outputRecheck);
  outputRecheck = null;
  let all: MediaDeviceInfo[];
  try {
    all = await navigator.mediaDevices.enumerateDevices();
  } catch {
    // A failed scan says nothing about the output that is already playing.
    if (check === outputCheck) recheckOutputs(OUTPUT_RECHECK_MS);
    return;
  }
  if (check !== outputCheck) return;
  const devices = all
    .filter((d) => d.kind === 'audiooutput' && d.deviceId !== '')
    .map((d) => ({ id: d.deviceId, label: d.label || 'Sound output' }));
  let { sinkId: next, state } = resolveOutput(choice, devices);
  if (next !== '' && (next !== sinkId || outputFailed)) {
    // Probe a new route only. Re-probing the route already playing can fail during HDMI renegotiation and would
    // needlessly move the entire graph to the default, then back to the very same device.
    const probe = new Audio();
    await probe.setSinkId(next).catch(() => {
      next = '';
      state = 'missing';
    });
    if (check !== outputCheck) return;
  }
  const sameChoice = choice?.id === sinkChoice?.id && choice?.label === sinkChoice?.label;
  if (state === 'missing' && sinkId !== '' && !outputFailed && sameChoice) {
    const now = performance.now();
    missingOutputAt ??= now;
    const left = OUTPUT_HOLD_MS - (now - missingOutputAt);
    if (left > 0) {
      next = sinkId;
      state = 'chosen';
      // The operator's controlled selector needs the held route as an option, including an id resolved by label.
      if (choice) devices.push({ id: sinkId, label: choice.label });
      recheckOutputs(left);
    } else missingOutputAt = null;
  } else missingOutputAt = null;
  if (next !== sinkId || next !== outputTarget || outputFailed) moveOutput(next);
  await outputMoves;
  if (check !== outputCheck) return;
  if (outputFailed || next !== sinkId) state = 'missing';
  sinkChoice = state === 'chosen' ? choice : null;
  if (state === 'missing') recheckOutputs(OUTPUT_RECHECK_MS);
  document.body.dataset['sinkId'] = sinkId;
  document.body.dataset['output'] = state;
  await window.drashti.audio.reportDevices(devices, state);
}

connectEngine('silent');
useEngine.subscribe((view) => {
  play(view.state);
  // For the watchdog self-test: the revision this window follows.
  document.body.dataset['rev'] = String(view.rev);
});
window.drashti.audio.onChosen((device) => {
  chosen = device;
  void findOutputs();
});
// The setup wizard's test tone: a short, soft beep on the output being tried (nothing is chosen yet).
window.drashti.audio.onTestTone((deviceId) => {
  void playTestTone(deviceId);
});

async function playTestTone(deviceId: string): Promise<void> {
  const ctx = new AudioContext();
  // Through an audio element, which can play on any output (as every sound here does).
  const out = ctx.createMediaStreamDestination();
  const el = new Audio();
  try {
    await ctx.resume();
    el.srcObject = out.stream;
    await el.setSinkId(deviceId);
    const tone = ctx.createOscillator();
    const level = ctx.createGain();
    tone.frequency.value = 440;
    level.gain.setValueAtTime(0, ctx.currentTime);
    level.gain.linearRampToValueAtTime(0.2, ctx.currentTime + 0.05);
    level.gain.setValueAtTime(0.2, ctx.currentTime + 0.7);
    level.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.8);
    tone.connect(level).connect(out);
    await el.play();
    tone.start();
    tone.stop(ctx.currentTime + 0.8);
    // For tests and diagnostics: where the last test tone played.
    document.body.dataset['testTone'] = deviceId === '' ? 'default' : deviceId;
    await new Promise((resolve) => setTimeout(resolve, 900));
  } catch {
    document.body.dataset['testTone'] = 'failed';
  } finally {
    el.pause();
    el.srcObject = null;
    await ctx.close();
  }
}

navigator.mediaDevices.addEventListener('devicechange', () => {
  void findOutputs();
});
void window.drashti.audio.getOutput().then((status) => {
  chosen = status.chosen;
  return findOutputs();
});

startLiveHealth();
