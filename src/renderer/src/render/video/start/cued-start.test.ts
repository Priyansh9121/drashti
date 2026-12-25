import { expect, it } from 'vitest';
import { type EngineState, initialEngineState } from '../../../../../shared/engine/state';
import { cueStarted, cueShown, heldUntilShown } from './cue-started';
import { CuedStartKeeper } from './cued-start';

it('keeps the previous slide until Go while arming the same decoded cue, and Clear invalidates the hold', () => {
  const before = initialEngineState();
  before.layers.background = { kind: 'color', color: '#205020' };
  before.layers.slide = {
    presentationId: 'p',
    slideIndex: 0,
    notes: '',
    shownAt: 0,
    slide: { id: 'old', width: 1920, height: 1080, background: '#000000', elements: [] },
  };
  const background = {
    kind: 'media' as const,
    media: 'video' as const,
    mediaId: 'new',
    cueId: 'cue',
    fit: 'fit' as const,
    loop: false,
    startedAt: 1,
    seek: { at: 0, toMs: 1000, paused: true },
  };
  before.videoCue = { id: 'cue', label: 'Placeholder', background, playlist: null, required: [], ready: [] };
  const after = {
    ...before,
    videoCue: null,
    videoStart: { id: 'cue', at: 500, mediaIds: ['new'], soundIds: ['new'] },
    layers: { ...before.layers, background: { ...background, seek: { at: 500, toMs: 1000 } }, slide: null },
  };
  const keeper = new CuedStartKeeper();
  keeper.at(before, 100);
  const held = keeper.at(after, 400);
  expect(held?.layers.slide).toBe(before.layers.slide);
  expect(held?.layers.background).toEqual(before.layers.background);
  expect(held?.videoCue?.background.seek).toEqual({ at: 500, toMs: 1000 });
  expect(keeper.at(after, 500)?.layers.background).toEqual(after.layers.background);
  expect(
    keeper.at({ ...after, videoStart: null, layers: { ...after.layers, background: null } }, 450)?.layers
      .background,
  ).toBeNull();
});

it('lets a sound go at once when it is cleared in the moment before Go; one that the Go itself ends plays until then', () => {
  const before = initialEngineState();
  const sound = { mediaId: 'tune', startedAt: 0, loop: false, volume: 1 } as EngineState['layers']['audio'];
  const background = {
    kind: 'media' as const,
    media: 'video' as const,
    mediaId: 'new',
    cueId: 'cue',
    fit: 'fit' as const,
    loop: false,
    startedAt: 1,
    seek: { at: 0, toMs: 0, paused: true },
  };
  before.layers.background = { kind: 'color', color: '#205020' };
  before.layers.audio = sound;
  before.videoCue = { id: 'cue', label: 'Placeholder', background, playlist: null, required: [], ready: [] };
  const after = {
    ...before,
    videoCue: null,
    videoStart: { id: 'cue', at: 500, mediaIds: ['new'], soundIds: ['new'] },
    layers: { ...before.layers, background: { ...background, seek: { at: 500, toMs: 0 } } },
  };
  const keeper = new CuedStartKeeper();
  keeper.at(before, 100);
  expect(keeper.at(after, 200)?.layers.audio).toBe(sound);
  const cleared = keeper.at({ ...after, layers: { ...after.layers, audio: null } }, 300);
  expect(cleared?.layers.audio).toBeNull();
  expect(cleared?.layers.background).toEqual(before.layers.background);
  // A deck's own sound, across its slides, goes with the deck: silent at Go, never at the press.
  const ends = { ...after, layers: { ...after.layers, audio: null } };
  const deck = new CuedStartKeeper();
  deck.at(before, 100);
  for (const now of [200, 499]) expect(deck.at(ends, now)?.layers.audio, String(now)).toBe(sound);
  expect(deck.at(ends, 500)?.layers.audio).toBeNull();
});

it('gives the armed decoder its crossfade clock before Go while holding the old scene', () => {
  const before = initialEngineState();
  const old = {
    kind: 'media' as const,
    media: 'video' as const,
    mediaId: 'old',
    fit: 'fit' as const,
    loop: false,
    startedAt: 1,
  };
  before.layers.background = old;
  const incoming = {
    ...old,
    mediaId: 'new',
    startedAt: 2,
    cueId: 'cue',
    seek: { at: 100, toMs: 0, paused: true },
  };
  before.videoCue = {
    id: 'cue',
    label: 'Placeholder',
    background: incoming,
    playlist: null,
    required: [],
    ready: [],
  };
  const playing = { ...incoming, seek: { at: 500, toMs: 0 } };
  const pair = { id: 'cue', from: old, at: 500, durationMs: 2000 };
  const after = {
    ...before,
    videoCue: null,
    videoCrossfade: pair,
    videoStart: { id: 'cue', at: 500, mediaIds: ['old', 'new'], soundIds: ['old', 'new'] },
    layers: { ...before.layers, background: playing },
  };
  const keeper = new CuedStartKeeper();
  keeper.at(before, 100);
  const armed = keeper.at(after, 400);
  expect(armed?.layers.background).toBe(old);
  expect(armed?.videoCue?.background.seek).toEqual({ at: 500, toMs: 0 });
  expect(
    armed?.videoCrossfade,
    'the child can activate on the shared clock before its parent refreshes',
  ).toBe(pair);
  expect(keeper.at(after, 500)?.layers.background).toBe(playing);
});

it("holds LIVE's scene past Go, through Main's Go-time patch, until its cued picture has started (QA23-CUELIVE-1)", () => {
  // a22-review-cuelive MUST-1: Main clears videoStart at exactly Go (show-engine.ts scheduleVideoCue); on a busy operator
  // window that patch could swap LIVE's scene before its picture's own check for Go set its rate.
  const before = initialEngineState();
  before.layers.background = { kind: 'color', color: '#205020' };
  const background = {
    kind: 'media' as const,
    media: 'video' as const,
    mediaId: 'new',
    cueId: 'cue',
    fit: 'fit' as const,
    loop: false,
    startedAt: 1,
    seek: { at: 0, toMs: 1000, paused: true },
  };
  before.videoCue = { id: 'cue', label: 'Placeholder', background, playlist: null, required: [], ready: [] };
  const after = {
    ...before,
    videoCue: null,
    videoStart: { id: 'cue', at: 500, mediaIds: ['new'], soundIds: ['new'] },
    layers: { ...before.layers, background: { ...background, seek: { at: 500, toMs: 1000 } } },
  };
  // Main's patch at Go: videoStart cleared, everything else as it was.
  const goPatch = { ...after, videoStart: null };
  let started = false;
  const keeper = new CuedStartKeeper((id, at, now) => id === 'cue' && !started && now < at + 250);
  keeper.at(before, 100);
  expect(keeper.at(after, 400)?.layers.background).toEqual(before.layers.background);
  // Past Go, its picture not started yet: still the old scene, with or without Main's patch.
  expect(keeper.at(after, 505)?.layers.background).toEqual(before.layers.background);
  expect(keeper.at(goPatch, 510)?.layers.background).toEqual(before.layers.background);
  // Once it has started: the cue's own scene.
  started = true;
  expect(keeper.at(goPatch, 520)?.layers.background).toEqual(after.layers.background);
});

it("lets LIVE's held scene go at once on any other change after Go, and 250 ms past Go at the latest", () => {
  const before = initialEngineState();
  before.layers.background = { kind: 'color', color: '#205020' };
  const background = {
    kind: 'media' as const,
    media: 'video' as const,
    mediaId: 'new',
    cueId: 'cue',
    fit: 'fit' as const,
    loop: false,
    startedAt: 1,
    seek: { at: 0, toMs: 1000, paused: true },
  };
  before.videoCue = { id: 'cue', label: 'Placeholder', background, playlist: null, required: [], ready: [] };
  const after = {
    ...before,
    videoCue: null,
    videoStart: { id: 'cue', at: 500, mediaIds: ['new'], soundIds: ['new'] },
    layers: { ...before.layers, background: { ...background, seek: { at: 500, toMs: 1000 } } },
  };
  const never = (id: string, at: number, now: number) => id === 'cue' && now < at + 250;
  const cleared = new CuedStartKeeper(never);
  cleared.at(before, 100);
  cleared.at(after, 400);
  // Clear after Go: no background at all, at once.
  const clear = { ...after, videoStart: null, layers: { ...after.layers, background: null } };
  expect(cleared.at(clear, 510)?.layers.background).toBeNull();
  const late = new CuedStartKeeper(never);
  late.at(before, 100);
  late.at(after, 400);
  expect(late.at({ ...after, videoStart: null }, 749)?.layers.background).toEqual(before.layers.background);
  expect(late.at({ ...after, videoStart: null }, 750)?.layers.background).toEqual(after.layers.background);
});

it("holds LIVE's scene through Main's Go-time patch when the drawn state is prepared anew on every patch (translated slides)", () => {
  // a22-review-cuelive SHOULD-5: Scene's preparedOutputState gives new `next` and `slideOff` objects on every call with
  // translated slides around the cue, so the drawn states always differ; the raw engine states are what is compared.
  const before = initialEngineState();
  before.layers.background = { kind: 'color', color: '#205020' };
  const background = {
    kind: 'media' as const,
    media: 'video' as const,
    mediaId: 'new',
    cueId: 'cue',
    fit: 'fit' as const,
    loop: false,
    startedAt: 1,
    seek: { at: 0, toMs: 1000, paused: true },
  };
  before.videoCue = { id: 'cue', label: 'Placeholder', background, playlist: null, required: [], ready: [] };
  const after = {
    ...before,
    videoCue: null,
    videoStart: { id: 'cue', at: 500, mediaIds: ['new'], soundIds: ['new'] },
    layers: { ...before.layers, background: { ...background, seek: { at: 500, toMs: 1000 } } },
  };
  const goPatch = { ...after, videoStart: null };
  // A prepared copy, as Scene draws: a new top-level object for what it translates, on every call.
  const prepared = (s: typeof before) => ({
    ...s,
    slideOff: s.slideOff ? { ...s.slideOff } : null,
    upcoming: [...s.upcoming],
  });
  const keeper = new CuedStartKeeper((id, at, now) => id === 'cue' && now < at + 250);
  keeper.at(prepared(before), 100, before);
  keeper.at(prepared(after), 400, after);
  expect(keeper.at(prepared(goPatch), 510, goPatch)?.layers.background).toEqual(before.layers.background);
});

// a24 golive, lead 2's rule 3: LIVE's scene keeper now holds past LIVE's rate until its first moving frame is shown.
// Go cancelled, replaced or followed by Clear all within those 250 ms still lets the held scene go at once.
it("lets LIVE's scene held for its first moving frame go at once on a Clear all, a cancel or a new cue within 250 ms", () => {
  const scene = (cueId: string) => {
    const before = initialEngineState();
    before.layers.background = { kind: 'color', color: '#205020' };
    const background = {
      kind: 'media' as const,
      media: 'video' as const,
      mediaId: 'new',
      cueId,
      fit: 'fit' as const,
      loop: false,
      startedAt: 1,
      seek: { at: 0, toMs: 1000, paused: true },
    };
    before.videoCue = {
      id: cueId,
      label: 'Placeholder',
      background,
      playlist: null,
      required: [],
      ready: [],
    };
    const after = {
      ...before,
      videoCue: null,
      videoStart: { id: cueId, at: 500, mediaIds: ['new'], soundIds: ['new'] },
      layers: { ...before.layers, background: { ...background, seek: { at: 500, toMs: 1000 } } },
    };
    return { before, after };
  };
  const heldPastRate = (cueId: string) => {
    const { before, after } = scene(cueId);
    const keeper = new CuedStartKeeper(heldUntilShown);
    keeper.at(before, 100);
    keeper.at(after, 400);
    // Past Go, LIVE's rate set, no moving frame shown yet: held, through Main's patch at Go too.
    cueStarted(cueId);
    expect(keeper.at({ ...after, videoStart: null }, 510)?.layers.background).toEqual(
      before.layers.background,
    );
    return { keeper, before, after };
  };
  const cleared = heldPastRate('ck-clear');
  const clearAll = {
    ...cleared.after,
    videoStart: null,
    layers: { ...cleared.after.layers, background: null, slide: null },
  };
  expect(cleared.keeper.at(clearAll, 520)?.layers.background, 'Clear all').toBeNull();
  const cancelled = heldPastRate('ck-cancel');
  const back = { ...cancelled.before, videoCue: null };
  expect(cancelled.keeper.at(back, 520)?.layers.background, 'Go undone').toEqual(back.layers.background);
  const replaced = heldPastRate('ck-old');
  // A new cue within the 250 ms: Cue (its videoCue, the old cue's picture still up), then its own Go.
  const cueNew = { ...replaced.after, videoStart: null, videoCue: scene('ck-new').before.videoCue };
  expect(replaced.keeper.at(cueNew, 520)?.layers.background, 'a new cue: the old held scene let go').toEqual(
    replaced.after.layers.background,
  );
  // And the old cue's first moving frame shown later changes nothing.
  cueShown('ck-old');
  expect(replaced.keeper.at(clearAll, 530)?.layers.background).toBeNull();
});
