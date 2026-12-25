import { afterEach, expect, it, vi } from 'vitest';
import type { EngineState } from '../../../shared/engine/state';
import { FADE_SOUND_LIMITS, SOUND_LIMITS, STREAM_SOUND_LIMITS } from '../../../shared/video-and-sound/media';
import type { VideoCrossfade } from '../../../shared/video-and-sound/video-cue';
import type { Sound } from '../audio/sounds';

/*
 * QA22-FADE-1 (alpha.23, the owner: "Correct by speed"; "±8%, jump past 0.5 s"): the stream's own sound in a crossfade
 * is brought back by speed, not a jump. StreamSound asks its players to ease (render/video/playback.ts's `ease`) exactly while
 * a sound carries its crossfade envelope: from the crossfade's state until the engine takes the pair away at its end.
 */

const h = vi.hoisted(() => ({
  sounds: [] as Sound[],
  started: [] as {
    key: string;
    el: { dataset: Record<string, string> };
    options: {
      limits?: unknown;
      ease?: () => unknown;
      timing?: () => { seek?: { at: number; toMs: number; paused?: boolean } };
    };
  }[],
  /** Every delay the stream's graph made, as its value is set. */
  delays: [] as { value: number }[],
  /** Each resync (a move the engine sent: a cue's Go), with what its player's ease said just then. */
  resyncs: [] as { key: string; ease: unknown }[],
  /** Where each resync aimed its player just then (its timing's seek). */
  aims: [] as { key: string; seek: unknown }[],
}));
vi.mock('../audio/sounds', () => ({
  soundsOf: () => h.sounds,
  soundMoved: (was: Sound, now: Sound) => was.seek?.at !== now.seek?.at,
  videoSoundGain: () => 1,
}));
vi.mock('../render/video/playback', () => ({
  startPlayback: (
    el: { dataset: Record<string, string> },
    options: (typeof h.started)[number]['options'],
  ) => {
    const key = el.dataset['key'] ?? '';
    h.started.push({ key, el, options });
    return Object.assign(() => undefined, {
      resync: () => {
        h.resyncs.push({ key, ease: options.ease?.() ?? null });
        h.aims.push({ key, seek: options.timing?.().seek });
      },
    });
  },
}));
vi.mock('../audio/tone-chain', () => ({ toneThrough: () => null, bandsText: () => '' }));
vi.mock('../audio/video-envelope', () => ({ applyVideoEnvelope: () => undefined }));
vi.mock('../audio/cue-start-sounds', () => ({ retainCueSounds: () => null }));

/** A Web Audio context whose nodes only connect. */
class GeneratedContext extends EventTarget {
  state: AudioContextState = 'running';
  currentTime = 0;
  readonly destination = {};
  private node() {
    return { connect: (to: unknown) => to, disconnect: () => undefined };
  }
  createGain() {
    return { ...this.node(), gain: { value: 1, setTargetAtTime: () => undefined } };
  }
  createDelay() {
    const delayTime = {
      value: 0,
      setValueAtTime(v: number) {
        delayTime.value = v;
      },
    };
    h.delays.push(delayTime);
    return { ...this.node(), delayTime };
  }
  createAnalyser() {
    return { ...this.node(), fftSize: 2048 };
  }
  createMediaStreamDestination() {
    return { ...this.node(), stream: { getAudioTracks: () => [] } };
  }
  createMediaElementSource() {
    return this.node();
  }
  createConstantSource() {
    return { ...this.node(), offset: { value: 0 }, start: () => undefined };
  }
  resume() {
    return Promise.resolve();
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
  h.sounds = [];
  h.started = [];
  h.resyncs = [];
  h.aims = [];
  h.delays = [];
});

it('the stream’s own sounds ease by speed exactly while they carry their crossfade envelope, through the cue’s Go (QA22-FADE-1)', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('AudioContext', GeneratedContext);
  vi.stubGlobal('document', {
    body: { dataset: {}, append: () => undefined },
    createElement: () => ({ dataset: {}, remove: () => undefined }),
  });
  const { StreamSound } = await import('./sound');
  const sound = new StreamSound();
  // Only what StreamSound reads beside its sounds (soundsOf is the test's): no audio layer, no cue.
  const show = { layers: {} } as unknown as EngineState;
  const fadeAt = Date.now() + 120;
  const fade = {
    id: 'generated cue',
    from: {
      kind: 'media',
      media: 'video',
      mediaId: 'generated red',
      startedAt: 1000,
      loop: true,
      fit: 'fit',
    },
    at: fadeAt,
    durationMs: 2000,
  } as unknown as VideoCrossfade;
  const own = (id: string, startedAt: number, more: Partial<Sound> = {}): Sound => ({
    key: `background:${id}@${String(startedAt)}`,
    mediaId: id,
    startedAt,
    loop: true,
    volume: 1,
    kind: 'video',
    ...more,
  });
  const ease = (key: string) => {
    const started = h.started.filter((s) => s.key === key);
    expect(started, `${key}: one player`).toHaveLength(1);
    expect(started[0]?.options.limits, `${key} plays with the stream's own sound's limits`).toBe(
      STREAM_SOUND_LIMITS,
    );
    return started[0]?.options.ease?.() ?? null;
  };
  // Before: the background plays, the next video's cue waits prepared (held at its first frame), music under them.
  const playing = own('generated red', 1000);
  const music = own('generated music', 500);
  const waiting = own('generated blue', 2000, {
    cueId: 'generated cue',
    prepared: true,
    seek: { at: Date.now(), toMs: 0, paused: true },
  });
  h.sounds = [playing, waiting, music];
  sound.setOwnSound(true, show);
  expect(h.started).toHaveLength(3);
  for (const s of [playing, waiting, music]) expect(ease(s.key), `${s.key} before the fade`).toBeNull();
  // The cue's Go starts the crossfade: both carry its envelope; the cue's own player goes on (same key, a22-review-x86
  // E2), sent to the fade's moment, and is already easing as that move reaches it (E1: the Go's resync).
  const { cueId: _cue, prepared: _prepared, ...started } = waiting;
  h.sounds = [
    own('generated red', 1000, { envelope: { fade, role: 'out' } }),
    { ...started, seek: { at: fadeAt, toMs: 0 }, envelope: { fade, role: 'in' } },
    music,
  ];
  sound.setOwnSound(true, show);
  expect(h.started, 'the same three players: none made afresh at Go').toHaveLength(3);
  expect(ease(playing.key), 'the outgoing sound, through its fade').toEqual(FADE_SOUND_LIMITS);
  expect(ease(waiting.key), 'the incoming sound, through its fade').toEqual(FADE_SOUND_LIMITS);
  expect(ease(music.key), 'a sound in no fade: as before').toBeNull();
  expect(h.resyncs, 'the Go reached the incoming player already easing').toEqual([
    { key: waiting.key, ease: FADE_SOUND_LIMITS },
  ]);
  // A player first made inside a fade (this page started again in it) is put in place as ever (E5).
  const fresh = own('generated green', 3000, { envelope: { fade, role: 'in' } });
  h.sounds = [...h.sounds, fresh];
  sound.setOwnSound(true, show);
  expect(ease(fresh.key), 'a player made inside a fade: as before').toBeNull();
  // The fade over: the engine takes the pair away, and the incoming sound carries on without its envelope.
  h.sounds = [{ ...started, seek: { at: fadeAt, toMs: 0 } }, music];
  sound.setOwnSound(true, show);
  expect(ease(waiting.key), 'the incoming sound after its fade: as before').toBeNull();
});

it('eases only inside a real crossfade: never for a manual Go’s 0 ms pair, nor once its fade is over (a22-review-fade M1)', async () => {
  // The engine also makes a 0 ms pair at every manual Go from a playing video (show-engine.ts goVideoCue), and a pair
  // stays on the sound page until its take-away gets there (up to ~0.6 s on CI's two-core Windows). Eased then, an
  // ordinary Go's late start lost its re-aim and stayed 0.05-0.17 s off for ~7 s; a real fade kept 8% past its end.
  vi.useFakeTimers();
  vi.stubGlobal('AudioContext', GeneratedContext);
  vi.stubGlobal('document', {
    body: { dataset: {}, append: () => undefined },
    createElement: () => ({ dataset: {}, remove: () => undefined }),
  });
  const { StreamSound } = await import('./sound');
  const sound = new StreamSound();
  const show = { layers: {} } as unknown as EngineState;
  const own = (id: string, startedAt: number, more: Partial<Sound> = {}): Sound => ({
    key: `background:${id}@${String(startedAt)}`,
    mediaId: id,
    startedAt,
    loop: true,
    volume: 1,
    kind: 'video',
    ...more,
  });
  const pair = (at: number, durationMs: number) =>
    ({
      id: `generated cue ${String(at)}`,
      from: { kind: 'media', media: 'video', mediaId: 'generated', startedAt: 1, loop: true, fit: 'fit' },
      at,
      durationMs,
    }) as unknown as VideoCrossfade;
  const ease = (key: string) => h.started.find((s) => s.key === key)?.options.ease?.() ?? null;
  const prepared = (id: string, startedAt: number) =>
    own(id, startedAt, {
      cueId: `cue ${id}`,
      prepared: true,
      seek: { at: Date.now(), toMs: 0, paused: true },
    });
  const started = (s: Sound, envelope: Sound['envelope'], at: number): Sound => {
    const { cueId: _cue, prepared: _prepared, ...rest } = s;
    return { ...rest, seek: { at, toMs: 0 }, ...(envelope ? { envelope } : {}) };
  };
  // A manual Go from a playing video: a 0 ms pair, still carried a moment after it.
  const red = own('generated red', 1000);
  const blue = prepared('generated blue', 2000);
  h.sounds = [red, blue];
  sound.setOwnSound(true, show);
  const go = pair(Date.now() + 120, 0);
  h.sounds = [
    own('generated red', 1000, { envelope: { fade: go, role: 'out' } }),
    started(blue, { fade: go, role: 'in' }, go.at),
  ];
  sound.setOwnSound(true, show);
  for (const ms of [0, 120, 400]) {
    vi.advanceTimersByTime(ms === 0 ? 0 : ms - (ms === 400 ? 120 : 0));
    expect(ease(red.key), `the outgoing sound at a manual Go, ${String(ms)} ms on`).toBeNull();
    expect(ease(blue.key), `the incoming sound at a manual Go, ${String(ms)} ms on`).toBeNull();
  }
  // A real 2 s crossfade: eased through it, and not once it is over, though its envelope is still carried.
  const green = own('generated green', 3000);
  const yellow = prepared('generated yellow', 4000);
  h.sounds = [green, yellow];
  sound.setOwnSound(true, show);
  const fade = pair(Date.now() + 120, 2000);
  h.sounds = [
    own('generated green', 3000, { envelope: { fade, role: 'out' } }),
    started(yellow, { fade, role: 'in' }, fade.at),
  ];
  sound.setOwnSound(true, show);
  vi.advanceTimersByTime(1120);
  expect(ease(green.key), 'the outgoing sound inside its fade').toEqual(FADE_SOUND_LIMITS);
  expect(ease(yellow.key), 'the incoming sound inside its fade').toEqual(FADE_SOUND_LIMITS);
  vi.advanceTimersByTime(1000);
  expect(ease(green.key), 'the outgoing sound after its fade’s end').toBeNull();
  expect(ease(yellow.key), 'the incoming sound after its fade’s end').toBeNull();
});

it('starts a crossfade’s incoming sound at the fade’s own moment, not when a late timer comes (QA23-FADE-4)', async () => {
  // CI's two-core Windows (a22-fade-1124-103850-84620 and -84601): the crossfade's Go reached the stream's sound page
  // 47-124 ms before the fade, but the timer that was to start the incoming sound at that moment fired 34-228 ms late,
  // so it began the fade up to 0.2 s behind. Now its player starts it as the Go arrives, aimed that far ahead, and its
  // sound goes into the mix through a delay of just that much: heard from the fade's own moment, by the audio clock.
  vi.useFakeTimers();
  vi.stubGlobal('AudioContext', GeneratedContext);
  vi.stubGlobal('document', {
    body: { dataset: {}, append: () => undefined },
    createElement: () => ({ dataset: {}, remove: () => undefined }),
  });
  const { StreamSound } = await import('./sound');
  const sound = new StreamSound();
  const show = { layers: {} } as unknown as EngineState;
  const own = (id: string, startedAt: number, more: Partial<Sound> = {}): Sound => ({
    key: `background:${id}@${String(startedAt)}`,
    mediaId: id,
    startedAt,
    loop: true,
    volume: 1,
    kind: 'video',
    ...more,
  });
  const pair = (at: number, durationMs: number) =>
    ({
      id: `generated cue ${String(at)}`,
      from: { kind: 'media', media: 'video', mediaId: 'generated', startedAt: 1, loop: true, fit: 'fit' },
      at,
      durationMs,
    }) as unknown as VideoCrossfade;
  const prepared = (id: string, startedAt: number) =>
    own(id, startedAt, {
      cueId: `cue ${id}`,
      prepared: true,
      seek: { at: Date.now(), toMs: 0, paused: true },
    });
  const started = (s: Sound, envelope: Sound['envelope'], at: number): Sound => {
    const { cueId: _cue, prepared: _prepared, ...rest } = s;
    return { ...rest, seek: { at, toMs: 0 }, ...(envelope ? { envelope } : {}) };
  };
  const player = (key: string) => {
    const p = h.started.find((s) => s.key === key);
    if (!p) throw new Error(`${key} was not played`);
    return p;
  };
  const go = (outgoing: Sound, incoming: Sound, fade: VideoCrossfade) => {
    h.sounds = [outgoing, incoming];
    sound.setOwnSound(true, show);
    h.sounds = [
      { ...outgoing, envelope: { fade, role: 'out' } },
      started(incoming, { fade, role: 'in' }, fade.at),
    ];
    sound.setOwnSound(true, show);
  };
  // A crossfade whose Go reaches the page 120 ms before its moment.
  const red = own('generated red', 1000);
  const blue = prepared('generated blue', 2000);
  const fade = pair(Date.now() + 120, 2000);
  go(red, blue, fade);
  expect(
    player(blue.key).options.timing?.().seek?.at,
    'the incoming player starts now, aimed 120 ms ahead',
  ).toBe(fade.at - 120);
  expect(player(blue.key).el.dataset['leadMs'], 'and says so').toBe('120');
  expect(
    h.delays.some((d) => Math.abs(d.value - 0.12) < 1e-9),
    'its sound reaches the mix 0.12 s later: heard from the fade’s own moment',
  ).toBe(true);
  expect(player(red.key).el.dataset['leadMs'], 'the outgoing sound plays on as it was').toBeUndefined();
  expect(player(red.key).options.timing?.().seek).toBeUndefined();
  // The lead is for the Go alone: a later move (Back or Forward 15 s, a marker, the time bar) lets go of
  // it, aimed at the move itself with no delay (the lead's ruling, 3 Dec 2026, on ui3-help-rail's A/V
  // review M1).
  vi.advanceTimersByTime(3000);
  h.sounds = [{ ...started(blue, undefined, fade.at), seek: { at: Date.now(), toMs: 4000 } }];
  sound.setOwnSound(true, show);
  expect(player(blue.key).options.timing?.().seek).toEqual({ at: Date.now(), toMs: 4000 });
  expect(player(blue.key).el.dataset['leadMs']).toBeUndefined();
  expect(h.delays.some((d) => Math.abs(d.value - 0.12) < 1e-9)).toBe(false);
  // A Go that reaches the page after its moment, and a manual Go (no crossfade): started as before, no lead.
  const green = own('generated green', 3000);
  const yellow = prepared('generated yellow', 4000);
  const late = pair(Date.now() - 50, 2000);
  go(green, yellow, late);
  expect(player(yellow.key).options.timing?.().seek?.at).toBe(late.at);
  expect(player(yellow.key).el.dataset['leadMs']).toBeUndefined();
  const white = own('generated white', 5000);
  const black = prepared('generated black', 6000);
  const manual = pair(Date.now() + 120, 0);
  go(white, black, manual);
  expect(player(black.key).options.timing?.().seek?.at).toBe(manual.at);
  expect(player(black.key).el.dataset['leadMs']).toBeUndefined();
});

it('starts a crossfade’s incoming sound a second early when its Go comes a second ahead, unheard behind that lead (QA23-FADE-9)', async () => {
  // The owner, QA23-FADE-9 QFP-4: "Start it early, unheard (Rec.)". The engine sends an automatic crossfade's Go a
  // second before its moment; the incoming player starts as it arrives, aimed a second ahead, and its sound reaches the
  // mix through a delay of that second: the audio clock says when it is heard, however late this page's main thread is
  // at the moment itself (CI's two-core Windows: nothing for 0.77 s from a fade's start).
  vi.useFakeTimers();
  vi.stubGlobal('AudioContext', GeneratedContext);
  vi.stubGlobal('document', {
    body: { dataset: {}, append: () => undefined },
    createElement: () => ({ dataset: {}, remove: () => undefined }),
  });
  const { StreamSound } = await import('./sound');
  const sound = new StreamSound();
  const show = { layers: {} } as unknown as EngineState;
  const red: Sound = {
    key: 'background:generated red@1000',
    mediaId: 'generated red',
    startedAt: 1000,
    loop: true,
    volume: 1,
    kind: 'video',
  };
  const blue: Sound = {
    key: 'background:generated blue@2000',
    mediaId: 'generated blue',
    startedAt: 2000,
    loop: true,
    volume: 1,
    kind: 'video',
    cueId: 'cue generated blue',
    prepared: true,
    seek: { at: Date.now(), toMs: 0, paused: true },
  };
  const fade = {
    id: 'generated cue',
    from: {
      kind: 'media',
      media: 'video',
      mediaId: 'generated red',
      startedAt: 1000,
      loop: true,
      fit: 'fit',
    },
    at: Date.now() + 1000,
    durationMs: 2000,
  } as unknown as VideoCrossfade;
  h.sounds = [red, blue];
  sound.setOwnSound(true, show);
  const { cueId: _cue, prepared: _prepared, ...rest } = blue;
  h.sounds = [
    { ...red, envelope: { fade, role: 'out' } },
    { ...rest, seek: { at: fade.at, toMs: 0 }, envelope: { fade, role: 'in' } },
  ];
  sound.setOwnSound(true, show);
  const player = h.started.find((s) => s.key === blue.key);
  expect(player?.options.timing?.().seek?.at, 'started now, aimed a second ahead').toBe(fade.at - 1000);
  expect(player?.el.dataset['leadMs'], 'and says so').toBe('1000');
  expect(
    h.delays.some((d) => Math.abs(d.value - 1) < 1e-9),
    'its sound reaches the mix a second later: heard from the fade’s own moment',
  ).toBe(true);
  expect(player?.options.ease?.(), 'eased from its start: no jump behind its lead').toEqual(
    FADE_SOUND_LIMITS,
  );
});

it('shortens the lead by how late the incoming sound’s start landed, while its sound is still in the delay’s leading silence (QFP-7 3)', async () => {
  // CI's two-core Windows (a22-fadeprep-1125-115335-81323): with its second's lead, an incoming player's start still
  // landed about 0.1 s late (its play() from paused on a busy page), and it was heard 102 ms behind from the fade's
  // start. Its sound is in the delay's leading silence until the fade's moment: the delay is shortened then by how late
  // the start landed, so it is heard on time. Nothing passes the delay yet, so no pitch changes; no jump.
  vi.useFakeTimers();
  vi.stubGlobal('AudioContext', GeneratedContext);
  vi.stubGlobal('document', {
    body: { dataset: {}, append: () => undefined },
    createElement: () => ({ dataset: {}, remove: () => undefined }),
  });
  const { StreamSound } = await import('./sound');
  const sound = new StreamSound();
  const show = { layers: {} } as unknown as EngineState;
  const run = (incoming: string, lateS: number, measuredAfterMs: number) => {
    const outgoing: Sound = {
      key: `background:generated out ${incoming}@1000`,
      mediaId: `generated out ${incoming}`,
      startedAt: 1000,
      loop: true,
      volume: 1,
      kind: 'video',
    };
    const prepared: Sound = {
      key: `background:${incoming}@2000`,
      mediaId: incoming,
      startedAt: 2000,
      loop: false,
      volume: 1,
      kind: 'video',
      cueId: `cue ${incoming}`,
      prepared: true,
      seek: { at: Date.now(), toMs: 0, paused: true },
    };
    const fade = {
      id: `generated cue ${incoming}`,
      from: {
        kind: 'media',
        media: 'video',
        mediaId: outgoing.mediaId,
        startedAt: 1000,
        loop: true,
        fit: 'fit',
      },
      at: Date.now() + 1000,
      durationMs: 2000,
    } as unknown as VideoCrossfade;
    h.sounds = [outgoing, prepared];
    sound.setOwnSound(true, show);
    const { cueId: _cue, prepared: _prepared, ...rest } = prepared;
    h.sounds = [
      { ...outgoing, envelope: { fade, role: 'out' } },
      { ...rest, seek: { at: fade.at, toMs: 0 }, envelope: { fade, role: 'in' } },
    ];
    sound.setOwnSound(true, show);
    const player = h.started.find((p) => p.key === prepared.key);
    if (!player) throw new Error('no incoming player');
    const el = player.el as unknown as Record<string, unknown>;
    const delay = h.delays.at(-1);
    // Its start lands `lateS` late: where it plays, against its clock aimed a second ahead, when it is measured.
    Object.assign(el, { paused: false, seeking: false, readyState: 4, duration: 8 });
    vi.advanceTimersByTime(measuredAfterMs - 1);
    el['currentTime'] = measuredAfterMs / 1000 - lateS;
    vi.advanceTimersByTime(1);
    return { player, delay, fade };
  };
  const late = run('generated late', 0.12, 250);
  expect(late.player.el.dataset['leadMs'], 'its lead less the 120 ms its start was late').toBe('880');
  expect(late.delay?.value).toBeCloseTo(0.88, 9);
  expect(late.player.options.timing?.().seek?.at, 'aimed that much less ahead too').toBe(late.fade.at - 880);
  const early = run('generated early', -0.03, 250);
  expect(early.player.el.dataset['leadMs'], 'a start 30 ms early: its lead 30 ms longer').toBe('1030');
  // A start measured only after its sound has begun to come out of the delay (a page held up for 1.2 s): left as it is.
  const held = run('generated held', 0.12, 1200);
  expect(held.player.el.dataset['leadMs']).toBe('1000');
  expect(held.delay?.value).toBeCloseTo(1, 9);
});

it('a crossfaded sound held paused lets go of its lead, so Play resumes it in place (a22-review-fade R2-M1)', async () => {
  // The lead stayed for the sound's whole life: a pause of a video that came in by a crossfade, then Play, gave the lead's
  // silence and then a silent jump (up to 1.9 s on a two-core PC), where before Play resumed it in place.
  vi.useFakeTimers();
  vi.stubGlobal('AudioContext', GeneratedContext);
  vi.stubGlobal('document', {
    body: { dataset: {}, append: () => undefined },
    createElement: () => ({ dataset: {}, remove: () => undefined }),
  });
  const { StreamSound } = await import('./sound');
  const sound = new StreamSound();
  const show = { layers: {} } as unknown as EngineState;
  const fade = {
    id: 'generated cue',
    from: {
      kind: 'media',
      media: 'video',
      mediaId: 'generated red',
      startedAt: 1000,
      loop: true,
      fit: 'fit',
    },
    at: Date.now() + 120,
    durationMs: 2000,
  } as unknown as VideoCrossfade;
  const red: Sound = {
    key: 'background:generated red@1000',
    mediaId: 'generated red',
    startedAt: 1000,
    loop: true,
    volume: 1,
    kind: 'video',
  };
  const blue: Sound = {
    key: 'background:generated blue@2000',
    mediaId: 'generated blue',
    startedAt: 2000,
    loop: true,
    volume: 1,
    kind: 'video',
    cueId: 'cue blue',
    prepared: true,
    seek: { at: Date.now(), toMs: 0, paused: true },
  };
  h.sounds = [red, blue];
  sound.setOwnSound(true, show);
  const { cueId: _cue, prepared: _prepared, ...playing } = blue;
  h.sounds = [
    { ...red, envelope: { fade, role: 'out' } },
    { ...playing, seek: { at: fade.at, toMs: 0 }, envelope: { fade, role: 'in' } },
  ];
  sound.setOwnSound(true, show);
  const player = h.started.find((s) => s.key === blue.key);
  if (!player) throw new Error('No incoming player');
  expect(player.el.dataset['leadMs'], 'started ahead at its Go').toBe('120');
  expect(h.delays.some((d) => Math.abs(d.value - 0.12) < 1e-9)).toBe(true);
  // Minutes later the operator pauses it on the time bar, then presses Play.
  vi.advanceTimersByTime(120_000);
  h.sounds = [{ ...playing, seek: { at: Date.now(), toMs: 121_000, paused: true } }];
  sound.setOwnSound(true, show);
  expect(player.el.dataset['leadMs'], 'held paused, it lets go of its lead').toBeUndefined();
  expect(
    h.delays.some((d) => Math.abs(d.value - 0.12) < 1e-9),
    'its delay back to none while nothing plays into it',
  ).toBe(false);
  vi.advanceTimersByTime(5000);
  const resume = { at: Date.now(), toMs: 121_000 };
  h.sounds = [{ ...playing, seek: resume }];
  sound.setOwnSound(true, show);
  expect(player.options.timing?.().seek, 'Play resumes it in place, on the engine’s clock').toEqual(resume);
});

it('the stream’s own sounds close what their re-aims leave by up to 8%, outside fades too, with no new jump (lead 2’s (b))', () => {
  // CI's two-core Windows (a22-fade-1124-145657-55108): a stream sound's start re-aims landed 0.1-0.2 s off on that
  // page's late timers, and after its two re-aims the rest eased by 2% a second, so a crossfade asked 3-5 s after the
  // video's start began with its outgoing sound 0.1-0.17 s off. 8% (the owner's crossfade bound, pitch kept) closes
  // 0.2 s in about 3 s; the hall's sound keeps SOUND_LIMITS. A jump stays only past half a second, as every sound's.
  expect(STREAM_SOUND_LIMITS).toEqual({ jumpOver: SOUND_LIMITS.jumpOver, maxRateChange: 0.08 });
  expect(FADE_SOUND_LIMITS.maxRateChange).toBe(STREAM_SOUND_LIMITS.maxRateChange);
});

it('a jump on a crossfaded sound lets go of its lead: the stream hears the new place with its picture, not a second of the old (ui3-help-rail’s A/V M1)', async () => {
  // The lead stayed for the sound's whole life, and only a pause let go of it (R2-M1). After a real crossfade, whose
  // automatic Go comes a second ahead (QA23-FADE-9), every Back or Forward 15 s, marker or move on the time bar kept the
  // player aimed a second ahead behind a second's delay. The stream heard the old place's last second over the new
  // picture, then the new place a second late, for the rest of that video (and in the fade itself, which such a jump
  // ends so that picture and sound go there together). The Go that sets the lead keeps it, and so do new start or end
  // points alone (no jump).
  vi.useFakeTimers();
  vi.stubGlobal('AudioContext', GeneratedContext);
  vi.stubGlobal('document', {
    body: { dataset: {}, append: () => undefined },
    createElement: () => ({ dataset: {}, remove: () => undefined }),
  });
  const { StreamSound } = await import('./sound');
  const sound = new StreamSound();
  const show = { layers: {} } as unknown as EngineState;
  const fade = {
    id: 'generated cue',
    from: {
      kind: 'media',
      media: 'video',
      mediaId: 'generated red',
      startedAt: 1000,
      loop: true,
      fit: 'fit',
    },
    at: Date.now() + 1000,
    durationMs: 2000,
  } as unknown as VideoCrossfade;
  const red: Sound = {
    key: 'background:generated red@1000',
    mediaId: 'generated red',
    startedAt: 1000,
    loop: true,
    volume: 1,
    kind: 'video',
  };
  const blue: Sound = {
    key: 'background:generated blue@2000',
    mediaId: 'generated blue',
    startedAt: 2000,
    loop: true,
    volume: 1,
    kind: 'video',
    cueId: 'cue blue',
    prepared: true,
    seek: { at: Date.now(), toMs: 0, paused: true },
  };
  h.sounds = [red, blue];
  sound.setOwnSound(true, show);
  const { cueId: _cue, prepared: _prepared, ...playing } = blue;
  const go = { at: fade.at, toMs: 0 };
  h.sounds = [
    { ...red, envelope: { fade, role: 'out' } },
    { ...playing, seek: go, envelope: { fade, role: 'in' } },
  ];
  sound.setOwnSound(true, show);
  const player = h.started.find((s) => s.key === blue.key);
  if (!player) throw new Error('No incoming player');
  const aSecond = () => h.delays.filter((d) => Math.abs(d.value - 1) < 1e-9).length;
  expect(player.el.dataset['leadMs'], 'its Go set the lead: a second ahead').toBe('1000');
  expect(aSecond(), 'heard a second later, from the fade’s own moment').toBe(1);
  // A minute on, new end points alone: no jump, the lead kept.
  vi.advanceTimersByTime(60_000);
  const clip = { startMs: 0, endMs: 50_000 };
  h.sounds = [{ ...playing, seek: go, clip }];
  sound.setOwnSound(true, show);
  expect(player.el.dataset['leadMs'], 'new end points alone keep the lead').toBe('1000');
  expect(aSecond()).toBe(1);
  // Then the operator presses Forward 15 s: a jump, as the engine sends it.
  const jump = { at: Date.now(), toMs: 30_000 };
  h.aims = [];
  h.sounds = [{ ...playing, seek: jump, clip }];
  sound.setOwnSound(true, show);
  expect(h.aims, 'sent to the new place at once, on the engine’s clock, no longer a second ahead').toEqual([
    { key: blue.key, seek: jump },
  ]);
  expect(player.options.timing?.().seek, 'and kept there').toEqual(jump);
  expect(player.el.dataset['leadMs'], 'its lead let go').toBeUndefined();
  expect(aSecond(), 'its delay emptied: nothing of the old place is heard over the new picture').toBe(0);
});
