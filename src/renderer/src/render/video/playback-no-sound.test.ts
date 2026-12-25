import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SOUND_LIMITS } from '../../../../shared/video-and-sound/media';
import { playsNoSound } from './audio-only-tracks';
import { startPlayback } from './playback';

/*
 * pip10 (alpha.27, the owner's review item 3 and the Intel Mac's lag): the audio page plays every video's sound with an
 * <audio> of the same file, its picture track off (AudioVideoTracks). A video file with no sound track then has nothing
 * left to play, and Chromium's player neither plays nor rests: measured on the dev Mac (9 Dec 2026), stuck at its
 * file's start with its metadata only, it kept 116 % of a core busy on the audio page and 82 % in the browser process
 * while the video played (a file with a sound track: 1.5 % each). Now a sound player whose file has no sound lets go of
 * it at once and is ready (a cue waits on nothing); a file with sound, and every picture, plays as before.
 *
 * The stand-in is such an element: with a sound track it loads its first data; with none (its picture track off) it
 * stops at its metadata, as Chromium's does.
 */

class SoundMedia extends EventTarget {
  duration = NaN;
  seeking = false;
  readyState = 0;
  loop = false;
  muted = false;
  error = null;
  playbackRate = 1;
  plays = 0;
  seeks = 0;
  loads = 0;
  private source: string | null = null;
  private stopped = true;
  private time = 0;
  readonly videoTracks = [{ selected: true }];
  readonly audioTracks: { enabled: boolean }[];

  constructor(
    readonly tagName: 'AUDIO' | 'VIDEO',
    sound: boolean,
  ) {
    super();
    this.audioTracks = sound ? [{ enabled: true }] : [];
  }

  get paused(): boolean {
    return this.stopped;
  }

  readonly ended = false;

  get currentTime(): number {
    return this.time;
  }

  set currentTime(value: number) {
    this.seeks++;
    this.time = value;
    this.seeking = true;
    setTimeout(() => {
      this.seeking = false;
      this.dispatchEvent(new Event('seeked'));
    }, 5);
  }

  set src(url: string) {
    this.source = url;
    setTimeout(() => {
      this.duration = 20;
      this.readyState = 1;
      this.dispatchEvent(new Event('loadedmetadata'));
      // Something to play once its picture track is off: its first data comes.
      if (this.audioTracks.length > 0 || this.tagName === 'VIDEO') {
        this.readyState = 4;
        this.dispatchEvent(new Event('loadeddata'));
      }
    }, 10);
  }

  play(): Promise<void> {
    this.plays++;
    this.stopped = false;
    return Promise.resolve();
  }

  pause(): void {
    this.stopped = true;
  }

  load(): void {
    this.loads++;
    this.readyState = 0;
  }

  getAttribute(name: string): string | null {
    return name === 'src' ? this.source : null;
  }

  removeAttribute(name: string): void {
    if (name === 'src') this.source = null;
  }
}

describe('a sound player whose file has no sound (pip10)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-12-09T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_METADATA: 1, HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Played as the audio page plays a video's sound (or, `audible` false, as a screen plays its picture): 3 s in. */
  const start = (v: SoundMedia, audible = true) => {
    const onFrame = vi.fn();
    const onError = vi.fn();
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'video',
      startedAt: Date.now() - 3000,
      audible,
      ...(audible ? { limits: SOUND_LIMITS } : {}),
      timing: () => ({ loop: true }),
      onFrame,
      onError,
    });
    return { playback, onFrame, onError };
  };

  it('is said by its tracks: an audio element with none of sound; not one whose tracks are not known, nor a picture', () => {
    expect(playsNoSound(new SoundMedia('AUDIO', false) as unknown as HTMLMediaElement)).toBe(true);
    expect(playsNoSound(new SoundMedia('AUDIO', true) as unknown as HTMLMediaElement)).toBe(false);
    expect(playsNoSound({ tagName: 'AUDIO' } as HTMLMediaElement), 'its tracks not known').toBe(false);
    expect(playsNoSound(new SoundMedia('VIDEO', false) as unknown as HTMLMediaElement), 'a picture').toBe(
      false,
    );
  });

  it('lets go of its file at once and is ready, never played or sent anywhere, whatever comes after', () => {
    const v = new SoundMedia('AUDIO', false);
    const { playback, onFrame, onError } = start(v);
    vi.advanceTimersByTime(20);
    expect(v.videoTracks[0]?.selected, 'its picture track off, as before').toBe(false);
    expect(onFrame, 'ready at once: a cue waits on nothing').toHaveBeenCalledTimes(1);
    expect(v.getAttribute('src'), 'its file let go').toBeNull();
    expect(v.loads, 'its player let go').toBe(1);
    expect(v.paused).toBe(true);
    // Its checks, a jump the engine sends, and a second's play: nothing.
    vi.advanceTimersByTime(2000);
    playback.resync();
    vi.advanceTimersByTime(1000);
    expect({ plays: v.plays, seeks: v.seeks }).toEqual({ plays: 0, seeks: 0 });
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    playback();
  });

  it('is never held ahead nor let go there (HOLD_AHEAD is a slow picture’s): its speed never touched, whatever its clock does', () => {
    const v = new SoundMedia('AUDIO', false);
    let seek: { at: number; toMs: number } | undefined;
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'video',
      startedAt: Date.now() - 3000,
      audible: true,
      limits: SOUND_LIMITS,
      // A cue's sound, as the audio page plays one (its rate 0 told apart from a hold: preparedStart).
      prepareScheduledStart: true,
      timing: () => ({ loop: true, ...(seek ? { seek } : {}) }),
    });
    vi.advanceTimersByTime(20);
    expect(v.getAttribute('src'), 'let go').toBeNull();
    // Sent far ahead, back, and on again: the moves a slow picture is held ahead for.
    for (const toMs of [15_000, 2000, 18_000]) {
      seek = { at: Date.now(), toMs };
      playback.resync();
      vi.advanceTimersByTime(1000);
    }
    expect({ rate: v.playbackRate, plays: v.plays, seeks: v.seeks }).toEqual({ rate: 1, plays: 0, seeks: 0 });
    playback();
  });

  it('a file with sound plays as before: its file kept, put in place and played', () => {
    const v = new SoundMedia('AUDIO', true);
    const { playback, onFrame, onError } = start(v);
    vi.advanceTimersByTime(100);
    expect(v.getAttribute('src')).not.toBeNull();
    expect(v.seeks, 'put where the engine has it, 3 s in').toBeGreaterThanOrEqual(1);
    expect(v.plays).toBeGreaterThanOrEqual(1);
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    playback();
  });

  it('a picture with no sound track plays as before on its screen', () => {
    const v = new SoundMedia('VIDEO', false);
    const { playback } = start(v, false);
    vi.advanceTimersByTime(100);
    expect(v.getAttribute('src')).not.toBeNull();
    expect(v.plays).toBeGreaterThanOrEqual(1);
    playback();
  });
});
