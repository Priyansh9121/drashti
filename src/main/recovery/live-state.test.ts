import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EngineMirror } from '../../shared/engine/mirror';
import { PageTime } from '../../shared/engine/moments';
import type { EngineState, LowerThirdLayer, PipLayer, VideoClips } from '../../shared/engine/state';
import { ENGINE_STATE_VERSION, initialEngineState, videoClip } from '../../shared/engine/state';
import { ShowEngine } from '../engine/show/show-engine';
import { makeSource, RecordingTransport, textSlide } from '../engine/show/testing';
import type { RecoveryFiles, SavedLive } from './live-state';
import { startingMode } from '../../shared/controls/mode';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../shared/lower-thirds/lower-thirds';
import type { MediaMarkers } from '../../shared/markers';
import { playbackPosition } from '../../shared/video-and-sound/media';
import { DEFAULT_PIP_PLACE } from '../../shared/pip/pip';
import { BUILT_IN_PIP_LAYOUTS, builtInPipLayout } from '../../shared/pip/pip-layouts';
import { RECOVERY_MAX_AGE_MS } from '../../shared/library/recovery';
import { LiveStateWriter, savedFrom, startupRecovery, toRestore } from './live-state';

let dir: string;
let files: RecoveryFiles;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const background = {
  kind: 'media',
  mediaId: 'clouds',
  media: 'video',
  fit: 'fill',
  loop: true,
  startedAt: 1234,
} as const;

function live(
  patch: { slideIndex?: number | null; blackout?: boolean; withBackground?: boolean } = {},
): EngineState {
  const s = initialEngineState();
  const slideIndex = patch.slideIndex === undefined ? 2 : patch.slideIndex;
  return {
    ...s,
    live: { presentationId: 'p1', slideIndex: 2, slideCount: 5, arrangementId: null, playlist: null },
    blackout: patch.blackout ?? false,
    layers: {
      ...s.layers,
      slide:
        slideIndex === null
          ? null
          : { presentationId: 'p1', slideIndex, slide: textSlide('s', 'x'), shownAt: 5, notes: '' },
      background: patch.withBackground === false ? null : background,
    },
  };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-recovery-'));
  files = { state: join(dir, 'live-state.json'), cleanMark: join(dir, 'live-state.clean') };
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

async function saved(writer: LiveStateWriter, state: EngineState) {
  writer.update(state);
  await pause(30);
  await writer.settle();
}

describe('restart recovery', () => {
  it('removes the half saves a power cut left, and nothing else (alpha.31)', async () => {
    for (const name of [
      'live-state.json.1.tmp',
      'live-state.clean.2.tmp',
      'live-state.json',
      'other.json.3.tmp',
    ])
      writeFileSync(join(dir, name), '{');
    const writer = new LiveStateWriter(files, { throttleMs: 60_000 });
    writer.start(live());
    expect(readdirSync(dir).sort()).toEqual(['live-state.json', 'other.json.3.tmp']);
    writer.stop();
    await writer.settle();
  });

  it('one it cannot remove (Windows: a program reads it) keeps none of the others', async () => {
    // A folder in its place stands in for it: that is not removed either.
    mkdirSync(join(dir, 'live-state.clean.1.tmp'));
    writeFileSync(join(dir, 'live-state.json.2.tmp'), '{');
    const writer = new LiveStateWriter(files, { throttleMs: 60_000 });
    writer.start(live());
    expect(readdirSync(dir)).toEqual(['live-state.clean.1.tmp']);
    writer.stop();
    await writer.settle();
  });

  it('keeps the slide on screen (not just the cursor), the background and black-out', () => {
    expect(savedFrom(live({ blackout: true }), 'run-1', new Date(0))).toEqual({
      // 2 since Session 20 (saved from the run's start); 1 is still read.
      version: 2,
      session: 'run-1',
      engineVersion: ENGINE_STATE_VERSION,
      savedAt: '1970-01-01T00:00:00.000Z',
      // With when it went up (Session 51), so its videos carry on.
      slide: { presentationId: 'p1', slideIndex: 2, slideId: 's', arrangementId: null, shownAt: 5 },
      playlist: null,
      background,
      blackout: true,
      wallpaper: false,
      audio: null,
      messages: [],
      stageMessage: null,
      timers: [],
      autoAdvance: null,
      repeat: null,
      lowerThird: null,
      pip: null,
    });
    expect(savedFrom(live({ slideIndex: null }), 'run-1').slide).toBeNull();
  });

  it('puts back whole a show alpha.31 saved (engine 33) or alpha.30 (32), as one of 31; of a version not known here only the slide', () => {
    const was = savedFrom(live(), 'crashed-run', new Date('2026-12-20T10:00:00.000Z'));
    const from = (engineVersion: number) => {
      writeFileSync(files.state, JSON.stringify({ ...was, engineVersion }));
      const back = toRestore(files, new Date('2026-12-20T10:05:00.000Z'));
      return [back?.slide?.presentationId, back?.background];
    };
    expect(from(33)).toEqual(['p1', background]);
    expect(from(32)).toEqual(['p1', background]);
    expect(from(31)).toEqual(['p1', background]);
    expect(from(35)).toEqual(['p1', null]);
  });

  it('keeps when the slide on the screens went up, so its videos and their sound carry on after a restart (Session 51)', async () => {
    // Since Session 3 a slide came back as if it had just gone up: its videos, and their sound, from the start.
    // (Under a timer shown alone the slide the show was at was not on the screens: none, timer-recovery.test.ts.)
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(writer, live());
    expect(toRestore(files)?.slide).toEqual({
      presentationId: 'p1',
      slideIndex: 2,
      slideId: 's',
      arrangementId: null,
      shownAt: 5,
    });
    // Deleted by another helper while it was up (alpha.31): the start is told, and never takes its number for it.
    const gone = live();
    await saved(writer, { ...gone, live: { ...gone.live, goneAt: 2 } });
    expect(toRestore(files)?.slide).toMatchObject({ slideId: 's', goneAt: 2 });
    // A file saved before has none: the slide comes back from the restart, as it did.
    const was = savedFrom(live(), 'crashed-run', new Date('2026-10-23T10:00:00.000Z'));
    writeFileSync(
      files.state,
      JSON.stringify({ ...was, slide: { presentationId: 'p1', slideIndex: 2, arrangementId: null } }),
    );
    expect(toRestore(files, new Date('2026-10-23T10:05:00.000Z'))?.slide).toEqual({
      presentationId: 'p1',
      slideIndex: 2,
      arrangementId: null,
    });
  });

  it('keeps the picture-in-picture box (Session 50) with when it went up, so it comes back still; alone, it is worth putting back', async () => {
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    const place = { ...DEFAULT_PIP_PLACE, corner: null, x: 0.5, y: 0.25, size: 'large' } as const;
    const box: PipLayer = {
      source: { kind: 'media', mediaId: 'clouds', media: 'video' },
      place,
      swapped: true,
      shownAt: 4321,
    };
    const nothing = initialEngineState();
    // What it was animating then is not kept.
    const animating: PipLayer = { ...box, changed: { at: 4400, place: DEFAULT_PIP_PLACE, swapped: false } };
    await saved(writer, { ...nothing, layers: { ...nothing.layers, pip: animating } });
    expect(toRestore(files)?.pip).toEqual(box);
    // Every kind of picture is kept: the engine decides what comes back (an input only while it is in the list).
    for (const source of [
      { kind: 'slides' },
      { kind: 'input', inputId: 'in-1', name: 'Input 1', device: 'Placeholder capture device' },
    ] as const) {
      await saved(writer, { ...nothing, layers: { ...nothing.layers, pip: { ...box, source } } });
      expect(toRestore(files)?.pip?.source).toEqual(source);
    }
  });

  it('keeps the box’s layout (alpha.28, P10)', async () => {
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    const layout = builtInPipLayout('side-by-side');
    const box: PipLayer = {
      source: { kind: 'slides' },
      place: DEFAULT_PIP_PLACE,
      swapped: false,
      shownAt: 4321,
      layout,
    };
    const nothing = initialEngineState();
    await saved(writer, { ...nothing, layers: { ...nothing.layers, pip: box } });
    expect(toRestore(files)?.pip).toEqual(box);
  });

  it('reads a damaged box as none, and files saved before the box as having none', () => {
    const file = (pip: unknown) => {
      // As a run saved it before the box (no `pip` at all), or with this in its place.
      const { pip: _box, ...before } = savedFrom(live(), 'crashed-run', new Date('2026-10-22T10:00:00.000Z'));
      writeFileSync(files.state, JSON.stringify({ ...before, ...(pip === undefined ? {} : { pip }) }));
      return toRestore(files, new Date('2026-10-22T10:05:00.000Z'));
    };
    expect(file(undefined)?.pip).toBeNull();
    for (const pip of [
      { source: { kind: 'camera' }, place: DEFAULT_PIP_PLACE, swapped: false, shownAt: 1 },
      {
        source: { kind: 'slides' },
        place: { ...DEFAULT_PIP_PLACE, size: 'huge' },
        swapped: false,
        shownAt: 1,
      },
      { source: { kind: 'slides' }, place: DEFAULT_PIP_PLACE, swapped: 'yes', shownAt: 1 },
      // A damaged layout (alpha.28, P10): one box only.
      {
        source: { kind: 'slides' },
        place: DEFAULT_PIP_PLACE,
        swapped: false,
        shownAt: 1,
        layout: { ...BUILT_IN_PIP_LAYOUTS[1], boxes: [BUILT_IN_PIP_LAYOUTS[1]?.boxes[0]] },
      },
      'box',
    ])
      expect(file(pip)?.pip, JSON.stringify(pip)).toBeNull();
    // The slide still comes back.
    expect(file('box')?.slide).toMatchObject({ slideIndex: 2 });
  });

  it('reads a file alpha.25 saved with another app’s window as the background or in the box (Show a Window…, gone since): the rest comes back without it; alone, nothing comes back', () => {
    const was = savedFrom(live(), 'crashed-run', new Date('2026-12-01T10:00:00.000Z'));
    const window = { kind: 'window', sourceId: 'window:4021:0', name: 'Placeholder meeting', startedAt: 77 };
    const box = {
      source: { kind: 'window', sourceId: 'window:4021:0', name: 'Placeholder meeting' },
      place: DEFAULT_PIP_PLACE,
      swapped: false,
      shownAt: 78,
    };
    const at = new Date('2026-12-01T10:05:00.000Z');
    writeFileSync(files.state, JSON.stringify({ ...was, engineVersion: 32, background: window, pip: box }));
    const back = toRestore(files, at);
    expect(back).toMatchObject({ slide: was.slide, background: null, pip: null, blackout: false });
    expect(JSON.stringify(back)).not.toContain('Placeholder meeting');
    // A window in the box alone is left out; a picture that was the background still comes back.
    const picture = { kind: 'color', color: '#203040' };
    writeFileSync(files.state, JSON.stringify({ ...was, engineVersion: 32, background: picture, pip: box }));
    expect(toRestore(files, at)).toMatchObject({ background: picture, pip: null });
    const { slide: _slide, playlist: _item, ...bare } = was;
    writeFileSync(
      files.state,
      JSON.stringify({
        ...bare,
        slide: null,
        playlist: null,
        engineVersion: 32,
        background: window,
        pip: box,
      }),
    );
    expect(toRestore(files, at)).toBeNull();
  });

  it('keeps a video input that was the background, with its fade, so it can be put back (Session 50)', async () => {
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    const input = {
      kind: 'input',
      inputId: 'in-1',
      name: 'Placeholder input',
      device: 'Placeholder camera',
      fit: 'fill',
      startedAt: 77,
      fade: { at: 77, durationMs: 1000 },
    } as const;
    const state = live({ slideIndex: null });
    await saved(writer, { ...state, layers: { ...state.layers, background: input } });
    expect(toRestore(files)).toMatchObject({ background: input });
    // One kept wrong (a fit no input has) is left out, as any background kept wrong is.
    await saved(writer, {
      ...state,
      layers: { ...state.layers, background: { ...input, fit: 'stretch' } as unknown as typeof input },
    });
    expect(toRestore(files)?.background ?? null).toBeNull();
  });

  it('keeps the Wallpaper up (Session 55): alone, it is worth putting back; a Look is no longer kept', async () => {
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    const nothing = initialEngineState();
    await saved(writer, { ...nothing, look: { id: 'look-2', name: 'Placeholder', groups: {} } });
    expect(toRestore(files)).toBeNull();
    await saved(writer, { ...nothing, wallpaper: true });
    expect(toRestore(files)).toMatchObject({ slide: null, wallpaper: true });
    expect(toRestore(files)).not.toHaveProperty('lookId');
  });

  it('reads a file alpha.13 saved (engine 15) whole, its logo, props, mask and Look left out: none of them comes back (Session 55)', () => {
    const was = savedFrom(live(), 'crashed-run', new Date('2026-10-29T10:00:00.000Z'));
    const { wallpaper: _none, ...alpha13 } = was;
    writeFileSync(
      files.state,
      JSON.stringify({
        ...alpha13,
        engineVersion: 15,
        logo: { id: 'logo', name: 'Placeholder logo', elements: [], shownAt: 5 },
        props: [{ id: 'p', name: 'Placeholder prop', elements: [], shownAt: 6 }],
        masks: { id: 'k', name: 'Placeholder mask', width: 1920, height: 1080, mode: 'hide', shapes: [] },
        lookId: 'look-2',
      }),
    );
    const back = toRestore(files, new Date('2026-10-29T10:05:00.000Z'));
    // The rest whole: the slide and the background, as alpha.13 left them.
    expect(back).toMatchObject({
      slide: was.slide,
      background: was.background,
      blackout: false,
      wallpaper: false,
    });
    for (const gone of ['logo', 'props', 'masks', 'lookId']) expect(back, gone).not.toHaveProperty(gone);
    // Alone (nothing else up), they are nothing to put back.
    const { slide: _slide, background: _bg, playlist: _item, ...bare } = alpha13;
    writeFileSync(
      files.state,
      JSON.stringify({
        ...bare,
        slide: null,
        background: null,
        playlist: null,
        engineVersion: 15,
        logo: { id: 'logo', name: 'Placeholder logo', elements: [], shownAt: 5 },
        props: [{ id: 'p', name: 'Placeholder prop', elements: [], shownAt: 6 }],
        lookId: 'look-2',
      }),
    );
    expect(toRestore(files, new Date('2026-10-29T10:05:00.000Z'))).toBeNull();
  });

  it('reads a file alpha.25 saved with a stream link as the background (Show a Stream Link…, gone since): the rest comes back without it; alone, nothing comes back', () => {
    const was = savedFrom(live(), 'crashed-run', new Date('2026-12-01T10:00:00.000Z'));
    const link = {
      kind: 'link',
      linkId: '12345678-1234-1234-1234-123456789abc',
      name: 'YouTube live',
      startedAt: 77,
    };
    writeFileSync(files.state, JSON.stringify({ ...was, engineVersion: 32, background: link }));
    const back = toRestore(files, new Date('2026-12-01T10:05:00.000Z'));
    expect(back).toMatchObject({ slide: was.slide, background: null, blackout: false });
    expect(JSON.stringify(back)).not.toContain('YouTube live');
    const { slide: _slide, playlist: _item, ...bare } = was;
    writeFileSync(
      files.state,
      JSON.stringify({ ...bare, slide: null, playlist: null, engineVersion: 32, background: link }),
    );
    expect(toRestore(files, new Date('2026-12-01T10:05:00.000Z'))).toBeNull();
  });

  it('keeps the time a slide moving on by itself had left, saved again every second while it counts', async () => {
    const counting: EngineState = { ...live(), autoAdvance: { startedAt: 10_000, durationMs: 8000 } };
    expect(savedFrom(counting, 'run-1', new Date(13_000)).autoAdvance).toEqual({
      leftMs: 5000,
      durationMs: 8000,
    });
    expect(savedFrom(counting, 'run-1', new Date(30_000)).autoAdvance).toEqual({
      leftMs: 0,
      durationMs: 8000,
    });
    // With no change at all, the file is written again and again while it counts.
    const running: EngineState = { ...live(), autoAdvance: { startedAt: Date.now(), durationMs: 60_000 } };
    const writer = new LiveStateWriter(files, { throttleMs: 5, heartbeatMs: 40 });
    await saved(writer, running);
    const first = (JSON.parse(readFileSync(files.state, 'utf8')) as { autoAdvance: { leftMs: number } })
      .autoAdvance;
    await pause(150);
    await writer.settle();
    const later = (JSON.parse(readFileSync(files.state, 'utf8')) as { autoAdvance: { leftMs: number } })
      .autoAdvance;
    expect(later.leftMs).toBeLessThan(first.leftMs);
    expect(toRestore(files)?.autoAdvance?.durationMs).toBe(60_000);
    writer.markClean();
    // A save may already be on its way: let it finish before the folder goes.
    await writer.settle();
  });

  it('keeps the music of a long audio playlist, wherever it is in it (alpha.33)', async () => {
    const engine = new ShowEngine(makeSource(), new RecordingTransport(), Date.now, undefined, {
      mediaLength: () => 60_000,
    });
    const tracks = Array.from({ length: 1500 }, (_, i) => ({
      mediaId: `t${String(i)}`,
      title: 'Placeholder',
    }));
    engine.dispatch({
      type: 'playMusic',
      music: { playlistId: 'long', name: 'Placeholder', tracks, loop: false, shuffle: false },
      index: 1200,
    });
    const writer = new LiveStateWriter(files, { throttleMs: 5 });
    await saved(writer, engine.current);
    expect(toRestore(files)?.audio).toMatchObject({ mediaId: 't1200', music: { index: 1200 } });
  });

  it('keeps the playlist item being played, even with nothing else on screen', async () => {
    const playlist = { playlistId: 'sunday', itemId: 'item-3' };
    const state = live({ slideIndex: null, withBackground: false });
    const onItem = { ...state, live: { ...state.live, presentationId: null, slideIndex: null, playlist } };
    expect(savedFrom(onItem, 'run-1').playlist).toEqual(playlist);
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(writer, onItem);
    expect(toRestore(files)).toMatchObject({ slide: null, playlist, background: null });
  });

  it('keeps the sound, messages, the stage message, timers that ran and the lower third', async () => {
    const state = live({ slideIndex: null, withBackground: false });
    const audio = { id: 'a', title: 'Placeholder', mediaId: 'tune', volume: 1, loop: false, startedAt: 99 };
    const lowerThird: LowerThirdLayer = {
      id: 'lt',
      lines: ['Placeholder name', 'Placeholder title'],
      look: DEFAULT_LOWER_THIRD_LOOK,
      where: 'hall',
      animation: 'fade-steady',
      shownAt: 77,
    };
    const show: EngineState = {
      ...state,
      layers: {
        ...state.layers,
        audio,
        messages: [{ id: 'm', text: 'Placeholder message', parts: [{ kind: 'timer', timerId: 't1' }] }],
        lowerThird,
      },
      stageMessage: 'Placeholder stage',
      timers: [
        {
          id: 't1',
          name: 'A',
          kind: 'countdown',
          durationMs: 1000,
          targetTime: null,
          allowsOverrun: false,
          startedAt: 5,
          elapsedMs: 0,
        },
        {
          id: 't2',
          name: 'B',
          kind: 'countup',
          durationMs: 0,
          targetTime: null,
          allowsOverrun: false,
          startedAt: null,
          elapsedMs: 0,
        },
      ],
    };
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(writer, show);
    expect(toRestore(files)).toMatchObject({
      slide: null,
      audio,
      messages: [{ id: 'm' }],
      stageMessage: 'Placeholder stage',
      // Only timers that ran: t2 was never started.
      timers: [{ id: 't1', startedAt: 5, elapsedMs: 0 }],
      // The lower third, from when it went up (Session 44).
      lowerThird,
    });
  });

  it('keeps a message’s own look and its time up, the stage message’s size and last few, and a timer for the audience (Session 55); a file saved before has none', async () => {
    const state = live({ slideIndex: null, withBackground: false });
    const look = {
      place: { row: 'top', column: 'left' },
      animation: 'across-left-steady',
      font: 'Noto Sans',
      size: 2,
      color: '#fde68a',
      weight: 700,
      behind: 'box',
      behindColor: '#000000',
      behindOpacity: 0.5,
    } as const;
    const show: EngineState = {
      ...state,
      layers: {
        ...state.layers,
        messages: [{ id: 'm', text: 'Placeholder message', look, seconds: 30, shownAt: 10, until: 30_010 }],
        timer: { timerId: 't1', shownAt: 20 },
      },
      stageMessage: 'Placeholder stage',
      // With its colours (24 Nov 2026).
      stageCall: { size: 'large', flash: true, shownAt: 15, boxColor: '#1d4ed8', textColor: '#ffffff' },
      stageRecent: ['Placeholder stage', 'Placeholder before'],
    };
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(writer, show);
    expect(toRestore(files)).toMatchObject({
      messages: [{ id: 'm', look, seconds: 30, shownAt: 10, until: 30_010 }],
      stageMessage: 'Placeholder stage',
      stageCall: { size: 'large', flash: true, shownAt: 15, boxColor: '#1d4ed8', textColor: '#ffffff' },
      stageRecent: ['Placeholder stage', 'Placeholder before'],
      audienceTimer: { timerId: 't1', shownAt: 20 },
    });
    // A timer for the audience alone is worth putting back.
    const alone: EngineState = {
      ...state,
      layers: { ...state.layers, slide: null, timer: { timerId: 't1', shownAt: 20 } },
    };
    const again = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(again, { ...alone, live: { ...alone.live, presentationId: null, slideIndex: null } });
    expect(toRestore(files)).toMatchObject({ audienceTimer: { timerId: 't1', shownAt: 20 } });
    // A file saved before Session 55's Part 15 (engine 16): none of them, and its messages as they were.
    const before = { ...savedFrom(show, 'before'), engineVersion: 16 } as Record<string, unknown>;
    delete before['stageCall'];
    delete before['stageRecent'];
    delete before['audienceTimer'];
    before['messages'] = [{ id: 'm', text: 'Placeholder message', shownAt: 10 }];
    writeFileSync(files.state, JSON.stringify(before));
    const read = toRestore(files);
    expect(read).toMatchObject({ messages: [{ id: 'm', text: 'Placeholder message', shownAt: 10 }] });
    expect(read?.stageCall ?? null).toBeNull();
    expect(read?.stageRecent ?? []).toEqual([]);
    expect(read?.audienceTimer ?? null).toBeNull();
  });

  it('after an unexpected stop, a message comes back for the rest of its time (not once it is over), the stage message with its size and last few, and the timer for the audience (Session 55)', () => {
    const clock = 100_000;
    const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => clock);
    engine.setTimers([
      {
        id: 't1',
        name: 'Placeholder',
        kind: 'countdown',
        durationMs: 60_000,
        targetTime: null,
        allowsOverrun: false,
      },
    ]);
    const look = {
      place: { x: 0.5, y: 0.5 },
      animation: 'fade-steady',
      font: 'Noto Sans',
      size: 0,
      color: '#ffffff',
      weight: 500,
      behind: 'none',
      behindColor: '#000000',
      behindOpacity: 0.72,
    } as const;
    const back = engine.restore({
      slide: null,
      background: null,
      blackout: false,
      messages: [
        { id: 'on', text: 'Placeholder still up', look, shownAt: 90_000, until: 110_000 },
        { id: 'over', text: 'Placeholder over', look, shownAt: 50_000, until: 99_000 },
      ],
      stageMessage: 'Placeholder stage',
      stageCall: { size: 'huge', flash: false, shownAt: 95_000 },
      stageRecent: ['Placeholder stage', 'Placeholder before'],
      audienceTimer: { timerId: 't1', shownAt: 96_000 },
    });
    expect(back.audienceTimer).toBe(true);
    expect(engine.current.layers.messages.map((m) => [m.id, m.until])).toEqual([['on', 110_000]]);
    expect(engine.current.stageCall).toEqual({ size: 'huge', flash: false, shownAt: 95_000 });
    expect(engine.current.stageRecent).toEqual(['Placeholder stage', 'Placeholder before']);
    expect(engine.current.layers.timer).toEqual({ timerId: 't1', shownAt: 96_000 });
  });

  it('keeps where a video and a sound last jumped to (a marker, Back 15 s, Forward 15 s), so they come back from there (Session 51)', async () => {
    const state = live({ slideIndex: null, withBackground: false });
    const video = {
      ...background,
      durationMs: 60_000,
      clip: { startMs: 10_000, endMs: 40_000 },
      seek: { at: 1_008_000, toMs: 33_000 },
      marks: [{ id: 'm1', name: 'Placeholder chorus', atMs: 30_000 }],
    };
    const sound = {
      id: 'a',
      title: 'Placeholder',
      mediaId: 'tune',
      volume: 1,
      loop: false,
      startedAt: 99,
      durationMs: 90_000,
      clip: { startMs: 5000, endMs: null },
      seek: { at: 1_008_000, toMs: 70_000 },
    };
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(writer, { ...state, layers: { ...state.layers, background: video, audio: sound } });
    // The jump comes back; the start and end points and the markers are the library's as they are put back
    // (show-engine.ts restore), as every use of a file takes them.
    const { clip: _points, marks: _markers, ...jumped } = video;
    const { clip: _soundPoints, ...heard } = sound;
    const back = toRestore(files);
    expect(back?.background).toEqual(jumped);
    expect(back?.audio).toEqual(heard);
    // A jump kept wrong (before the file's start) leaves the layer out, as any layer kept wrong is.
    await saved(writer, {
      ...state,
      layers: { ...state.layers, background: { ...video, seek: { at: 1_008_000, toMs: -1 } } },
    });
    expect(toRestore(files)?.background ?? null).toBeNull();
  });

  it('after an unexpected stop, a video and a sound come back from their last jump, between their start and end points (Session 51)', async () => {
    // Since Session 14 the saved file lost both: they came back as if never jumped, over the whole file.
    const lengths: Record<string, number> = { clouds: 60_000, tune: 90_000 };
    const markers: Record<string, MediaMarkers> = {
      clouds: {
        startMs: 10_000,
        endMs: 40_000,
        markers: [{ id: 'm1', name: 'Placeholder chorus', atMs: 30_000 }],
      },
      tune: { startMs: 5000, endMs: 80_000, markers: [] },
    };
    const clock = { now: 1_000_000 };
    const engine = () =>
      new ShowEngine(makeSource(), new RecordingTransport(), () => clock.now, undefined, {
        mediaLength: (id) => lengths[id] ?? null,
        mediaMarkers: (id) => markers[id] ?? null,
      });
    const before = engine();
    before.dispatch({
      type: 'setBackground',
      background: { kind: 'media', mediaId: 'clouds', media: 'video', fit: 'fill', loop: true },
    });
    before.dispatch({
      type: 'playAudio',
      audio: { id: 'a', title: 'Placeholder', mediaId: 'tune', volume: 1, loop: false },
    });
    // 8 s in: Forward 15 s on the video (0:18 to 0:33), and four times on the sound (0:13 to 1:13).
    clock.now += 8000;
    before.dispatch({ type: 'skip', layer: 'background', jump: 'forward' });
    for (let i = 0; i < 4; i++) before.dispatch({ type: 'skip', layer: 'audio', jump: 'forward' });
    const was = before.current.layers;
    expect(was.background).toMatchObject({ clip: { startMs: 10_000 }, seek: { toMs: 33_000 } });
    expect(was.audio).toMatchObject({ clip: { endMs: 80_000 }, seek: { toMs: 73_000 } });
    await saved(new LiveStateWriter(files, { throttleMs: 10 }), before.current);
    // Drashti stops dead, and starts again 2 s later.
    clock.now += 2000;
    const after = engine();
    const back = toRestore(files);
    if (!back) throw new Error('nothing to put back');
    expect(after.restore(back)).toMatchObject({ background: true, audio: true });
    expect(after.current.layers.background).toEqual(was.background);
    expect(after.current.layers.audio).toEqual(was.audio);
    // 12 s after the jumps, every screen and the audio player have them where they would be: the video round
    // its loop between 0:10 and 0:40 (at 0:15), the sound held at its end point (1:20).
    const bg = after.current.layers.background;
    const heard = after.current.layers.audio;
    if (bg?.kind !== 'media' || !heard) throw new Error('not put back');
    expect(playbackPosition(bg, 60, clock.now + 10_000)).toBe(15);
    expect(playbackPosition(heard, 90, clock.now + 10_000)).toBe(80);
  });

  it('a node or a phone that stayed on knows what is put back by the same moments, the clock set before the stop, or set back since (alpha.31)', async () => {
    const HOUR = 3_600_000;
    for (const [set, setBackSince] of [
      [HOUR, 0],
      [-HOUR, 0],
      [0, 2 * HOUR],
      [HOUR, 2 * HOUR],
    ] as const) {
      let [wall, step] = [Date.UTC(2026, 11, 24, 10, 0), 0];
      const source = makeSource();
      source.set('placeholder', [textSlide('p1', 'Placeholder one'), textSlide('p2', 'Placeholder two')]);
      const engine = () =>
        new ShowEngine(source, new RecordingTransport(), () => wall, undefined, {
          clockStep: () => {
            const by = step;
            step = 0;
            return by;
          },
        });
      const before = engine();
      before.dispatch({ type: 'goLive', presentationId: 'placeholder', slideIndex: 1 });
      before.dispatch({
        type: 'showPip',
        source: { kind: 'media', mediaId: 'clouds' },
        place: DEFAULT_PIP_PLACE,
      });
      before.dispatch({ type: 'showMessage', message: { id: 'm', text: 'Placeholder words' } });
      wall += 60_000 + set;
      step = set;
      before.lookAtClock();
      // What the device draws, by its own time, which goes on over the restart.
      const mirror = new EngineMirror();
      const time = new PageTime();
      const drawn = (from: ShowEngine) => {
        mirror.apply(structuredClone(from.snapshot()));
        if (!mirror.state) throw new Error('No show there');
        const { slide, pip, messages } = time.of(mirror.state, mirror.clockSet).layers;
        return { slide: [slide?.slide.id, slide?.shownAt], pip: pip?.shownAt, message: messages[0]?.shownAt };
      };
      const was = drawn(before);
      expect(was.slide[0]).toBe('p2');
      await saved(
        new LiveStateWriter(files, {
          throttleMs: 10,
          now: () => new Date(wall),
          clockSet: () => before.clockSetNow(),
        }),
        before.current,
      );
      // Drashti stops dead, and starts again 2 s later, or with its clock set back since.
      wall += 2000 - setBackSince;
      const after = engine();
      const back = toRestore(files, new Date(wall));
      if (!back) throw new Error('nothing to put back');
      after.restore(back);
      expect(drawn(after), `set by ${String(set)}, and back by ${String(setBackSince)} since`).toEqual(was);
    }
  });

  it('after an unexpected stop, a slide’s videos come back between their start and end points, where they would be by now (Session 52)', async () => {
    // Since Session 51 they came back where they would be, but over the whole file: only a background video and the
    // sound played between their points. (A prop's and the logo's did too, until they went in Session 55.)
    const markers: Record<string, MediaMarkers> = { clouds: { startMs: 10_000, endMs: 40_000, markers: [] } };
    const looping = {
      id: 'placeholder-video',
      kind: 'video',
      mediaId: 'clouds',
      frame: { x: 0, y: 0, width: 640, height: 360 },
      fit: 'fit',
      loop: true,
    } as const;
    const source = makeSource();
    source.set('shown', [{ ...textSlide('sv', 'Placeholder words'), elements: [looping] }]);
    const clock = { now: 1_000_000 };
    const engine = () =>
      new ShowEngine(source, new RecordingTransport(), () => clock.now, undefined, {
        mediaMarkers: (id) => markers[id] ?? null,
      });
    const before = engine();
    before.dispatch({ type: 'goLive', presentationId: 'shown', slideIndex: 0 });
    const points = { clouds: { startMs: 10_000, endMs: 40_000 } };
    const was = { slide: before.current.layers.slide };
    expect(was.slide?.clips).toEqual(points);
    await saved(new LiveStateWriter(files, { throttleMs: 10 }), before.current);
    // Drashti stops dead 8 s on, and starts again 2 s later.
    clock.now += 10_000;
    const after = engine();
    const back = toRestore(files);
    if (!back) throw new Error('nothing to put back');
    expect(after.restore(back)).toMatchObject({ slide: true });
    expect(after.current.layers.slide).toEqual(was.slide);
    // 35 s after it went up, every screen has it where it would be: round its loop between 0:10 and 0:40 (at 0:15).
    const at = (startedAt: number | undefined, loop: boolean, clips: VideoClips | undefined) =>
      playbackPosition(
        { startedAt: startedAt ?? 0, loop, clip: videoClip(clips, 'clouds') },
        60,
        clock.now + 25_000,
      );
    const slide = after.current.layers.slide;
    expect(at(slide?.shownAt, true, slide?.clips)).toBe(15);
  });

  it('after an unexpected stop, a video from Media in the picture-in-picture box comes back between its start and end points, where it would be by now (Session 53)', async () => {
    // Since Session 50 it came back where it would be, but over the whole file.
    const markers: Record<string, MediaMarkers> = { clouds: { startMs: 10_000, endMs: 40_000, markers: [] } };
    const clock = { now: 1_000_000 };
    const engine = () =>
      new ShowEngine(makeSource(), new RecordingTransport(), () => clock.now, undefined, {
        mediaMarkers: (id) => markers[id] ?? null,
        mediaKind: (id) => (id === 'clouds' ? 'video' : null),
      });
    const before = engine();
    before.dispatch({ type: 'showPip', source: { kind: 'media', mediaId: 'clouds' } });
    const was = before.current.layers.pip;
    expect(was?.clips).toEqual({ clouds: { startMs: 10_000, endMs: 40_000 } });
    await saved(new LiveStateWriter(files, { throttleMs: 10 }), before.current);
    // Drashti stops dead 8 s on, and starts again 2 s later.
    clock.now += 10_000;
    const after = engine();
    const back = toRestore(files);
    if (!back) throw new Error('nothing to put back');
    expect(after.restore(back)).toMatchObject({ pip: true });
    expect(after.current.layers.pip).toEqual(was);
    // 35 s after it went up, every screen has it where it would be: round its loop between 0:10 and 0:40, at 0:15.
    const box = after.current.layers.pip;
    expect(
      playbackPosition(
        { startedAt: box?.shownAt ?? 0, loop: true, clip: videoClip(box?.clips, 'clouds') },
        60,
        clock.now + 25_000,
      ),
    ).toBe(15);
  });

  it('after an unexpected stop, what the time bar moved and paused comes back where it would be by now (Session 54)', async () => {
    const looping = {
      id: 'placeholder-video',
      kind: 'video',
      mediaId: 'clouds',
      frame: { x: 0, y: 0, width: 640, height: 360 },
      fit: 'fit',
      loop: true,
    } as const;
    const source = makeSource();
    source.set('shown', [{ ...textSlide('sv', 'Placeholder words'), elements: [looping] }]);
    const clock = { now: 1_000_000 };
    const engine = () =>
      new ShowEngine(source, new RecordingTransport(), () => clock.now, undefined, {
        mediaLength: () => 60_000,
        mediaKind: () => 'video',
      });
    const before = engine();
    before.dispatch({ type: 'goLive', presentationId: 'shown', slideIndex: 0 });
    before.dispatch({ type: 'showPip', source: { kind: 'media', mediaId: 'tide' } });
    before.dispatch({
      type: 'setBackground',
      background: { kind: 'media', mediaId: 'waves', media: 'video', fit: 'fill', loop: false },
    });
    clock.now += 5000;
    // The slide's video moved on to 0:30, the box's moved to 0:12, the background paused.
    before.dispatch({ type: 'moveTo', playing: { layer: 'slide', mediaId: 'clouds' }, toMs: 30_000 });
    before.dispatch({ type: 'moveTo', playing: { layer: 'pip' }, toMs: 12_000 });
    before.dispatch({ type: 'pausePlaying', playing: { layer: 'background' } });
    const was = before.current.layers;
    expect(was.slide?.seeks).toEqual({ clouds: { at: 1_005_000, toMs: 30_000 } });
    await saved(new LiveStateWriter(files, { throttleMs: 10 }), before.current);
    // Drashti stops dead, and starts again 3 s later.
    clock.now += 3000;
    const after = engine();
    const back = toRestore(files);
    if (!back) throw new Error('nothing to put back');
    expect(after.restore(back)).toMatchObject({ slide: true, background: true, pip: true });
    expect(after.current.layers.slide).toEqual(was.slide);
    expect(after.current.layers.pip).toEqual(was.pip);
    expect(after.current.layers.background).toEqual(was.background);
    // Where each is by now, on every screen: moved ones played on from their move, paused ones waiting.
    const now = clock.now;
    const slide = after.current.layers.slide;
    const box = after.current.layers.pip;
    const bg = after.current.layers.background;
    expect(playbackPosition({ startedAt: 0, loop: true, seek: slide?.seeks?.['clouds'] }, 60, now)).toBe(33);
    expect(playbackPosition({ startedAt: 0, loop: true, seek: box?.seeks?.['tide'] }, 60, now)).toBe(15);
    if (bg?.kind !== 'media') throw new Error('no background');
    expect(playbackPosition(bg, 60, now)).toBe(5);
  });

  it('puts messages back with the time they went up, so they carry on in step (Session 27)', async () => {
    const state = live({ slideIndex: null, withBackground: false });
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(writer, {
      ...state,
      layers: { ...state.layers, messages: [{ id: 'm', text: 'Placeholder message', shownAt: 666 }] },
    });
    const back = toRestore(files);
    expect(back?.messages.map((m) => m.shownAt)).toEqual([666]);
  });

  // The ticker went after alpha.25 (with announcements from phones): a file alpha.25 saved with it up still reads.
  it('reads a file alpha.25 saved (engine 32) with the ticker up: the rest comes back, the ticker never does', () => {
    const was = savedFrom(live(), 'crashed-run', new Date('2026-12-01T10:00:00.000Z'));
    const ticker = {
      items: [{ id: 'a1', text: 'Placeholder announcement' }],
      startedAt: 4321,
      shownAt: 4321,
    };
    const message = { id: 'm1', text: 'Placeholder message' };
    writeFileSync(files.state, JSON.stringify({ ...was, engineVersion: 32, messages: [message], ticker }));
    const back = toRestore(files, new Date('2026-12-01T10:05:00.000Z'));
    expect(back).toMatchObject({ slide: was.slide, background: was.background, messages: [message] });
    expect(back).not.toHaveProperty('ticker');
    // Alone (nothing else up), it is nothing to put back.
    writeFileSync(
      files.state,
      JSON.stringify({
        ...was,
        slide: null,
        background: null,
        playlist: null,
        engineVersion: 32,
        ticker,
      }),
    );
    expect(toRestore(files, new Date('2026-12-01T10:05:00.000Z'))).toBeNull();
  });

  it('leaves out the layers saved by another engine version', () => {
    writeFileSync(
      files.state,
      JSON.stringify({
        version: 1,
        session: 'other-version',
        engineVersion: 11,
        savedAt: '2026-09-01T10:00:00.000Z',
        slide: { presentationId: 'p1', slideIndex: 1, arrangementId: null },
        background: null,
        blackout: false,
        audio: { id: 'a', title: '', mediaId: 'x', volume: 1, loop: false, startedAt: 1 },
        props: [{ id: 'p', name: '', elements: [] }],
        stageMessage: 'Kept?',
        timers: [{ id: 't', startedAt: 1, elapsedMs: 0 }],
      }),
    );
    // Five minutes after it was saved (the time is the test's own, not the real clock).
    expect(toRestore(files, new Date('2026-09-01T10:05:00.000Z'))).toMatchObject({
      slide: { slideIndex: 1 },
      audio: null,
      stageMessage: null,
      timers: [],
    });
  });

  it('reads a file alpha.11 saved (engine 12) whole: 13 only adds to it (Session 52)', async () => {
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(writer, live());
    const raw = JSON.parse(readFileSync(files.state, 'utf8')) as Record<string, unknown>;
    writeFileSync(files.state, JSON.stringify({ ...raw, engineVersion: 12 }));
    expect(toRestore(files)).toMatchObject({ slide: { slideIndex: 2 }, background });
  });

  it('reads a file alpha.12 saved (engine 13) whole: 14 only adds to it (Session 54)', async () => {
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(writer, live());
    const raw = JSON.parse(readFileSync(files.state, 'utf8')) as Record<string, unknown>;
    writeFileSync(files.state, JSON.stringify({ ...raw, engineVersion: 13 }));
    expect(toRestore(files)).toMatchObject({ slide: { slideIndex: 2 }, background });
  });

  it('reads files saved before playlists could be played', () => {
    writeFileSync(
      files.state,
      JSON.stringify({
        version: 1,
        session: 'old-run',
        engineVersion: 3,
        savedAt: '2026-09-01T10:00:00.000Z',
        slide: { presentationId: 'p1', slideIndex: 1, arrangementId: null },
        background: null,
        blackout: false,
      }),
    );
    expect(toRestore(files, new Date('2026-09-01T10:05:00.000Z'))).toMatchObject({
      slide: { slideIndex: 1 },
      playlist: null,
    });
  });

  it('puts back what was live after an unexpected stop', async () => {
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(writer, live({ blackout: true }));
    // No clean-quit mark: the run stopped unexpectedly.
    expect(toRestore(files)).toMatchObject({
      slide: { presentationId: 'p1', slideIndex: 2 },
      background,
      blackout: true,
    });
  });

  it('puts nothing back after a clean quit, even if a save lands after the mark', async () => {
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(writer, live());
    writer.markClean();
    expect(toRestore(files)).toBeNull();
    // A save still in flight at quit rewrites the same run's state: the mark still covers it.
    writer.update(live({ blackout: true }));
    await pause(30);
    await writer.settle();
    expect(toRestore(files)).toBeNull();
    // A later run that stops unexpectedly is not covered by the earlier mark.
    const next = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(next, live({ slideIndex: 4 }));
    expect(toRestore(files)?.slide).toEqual({
      presentationId: 'p1',
      slideIndex: 4,
      slideId: 's',
      arrangementId: null,
      shownAt: 5,
    });
  });

  it('writes a run of changes once, whole, and leaves no partial files', async () => {
    const writer = new LiveStateWriter(files, { throttleMs: 40 });
    for (let i = 0; i < 20; i++) writer.update(live({ slideIndex: i }));
    await pause(80);
    await writer.settle();
    expect(JSON.parse(readFileSync(files.state, 'utf8'))).toMatchObject({ slide: { slideIndex: 19 } });
    expect(readdirSync(dir)).toEqual(['live-state.json']);
  });

  it('has nothing to put back when nothing was live, or the files cannot be read', async () => {
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(writer, initialEngineState());
    expect(toRestore(files)).toBeNull();
    writeFileSync(files.state, '{ not json');
    expect(toRestore(files)).toBeNull();
    writeFileSync(files.state, JSON.stringify({ version: 2 }));
    expect(toRestore(files)).toBeNull();
    rmSync(files.state);
    expect(toRestore(files)).toBeNull();
  });

  it('knows the show a crash now would put back: the one saved last, kept when a later save fails (Session 57)', async () => {
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    const first = live();
    // Until this run's first save lands, the file holds the show the start found (put back after a crash).
    writer.start(first);
    expect(writer.savedState).toBe(first);
    await pause(30);
    await writer.settle();
    expect(writer.savedState).toBe(first);
    const second = live({ slideIndex: 3 });
    await saved(writer, second);
    expect(writer.savedState).toBe(second);
    // A save that fails leaves the file as it was, and with it what a crash would put back.
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await saved(writer, live({ withBackground: false }));
    expect(writer.savedState).toBe(second);
    writer.stop();
  });

  it('puts the show back when the power went as it was being saved, and the disk has only zeros or nothing of it (alpha.31)', async () => {
    const kept = { ...files, kept: join(dir, 'live-state.kept.json') };
    const writer = new LiveStateWriter(kept, { throttleMs: 1 });
    writer.start(live({ slideIndex: 1 }));
    await vi.waitFor(() => {
      expect(existsSync(kept.kept)).toBe(true);
    });
    writer.stop();
    for (const torn of [Buffer.alloc(700), Buffer.alloc(0)]) {
      writeFileSync(kept.state, torn);
      expect(startupRecovery(kept).putBack?.slide?.slideIndex).toBe(1);
      expect(startupRecovery(kept).cleanQuit).toBe(false);
    }
    // A whole one is the newer: never the one kept, which this writer leaves as it is.
    await saved(new LiveStateWriter(files, { throttleMs: 1 }), live({ slideIndex: 3 }));
    expect(toRestore(kept)?.slide?.slideIndex).toBe(3);
    // And after a clean quit nothing comes back, torn or not.
    writer.start(live({ slideIndex: 1 }));
    writer.markClean();
    writeFileSync(kept.state, Buffer.alloc(700));
    expect(startupRecovery(kept)).toMatchObject({ cleanQuit: true, putBack: null });
  });

  it('keeps where the show is with every layer cleared (alpha.31), apart from the slide, so alpha.30 puts none up; one not understood costs only itself', async () => {
    const cleared = live({ slideIndex: null, withBackground: false });
    const state = { ...cleared, live: { ...cleared.live, goneAt: 2 } };
    const place = { presentationId: 'p1', slideIndex: 2, slideId: 's', arrangementId: null, goneAt: 2 };
    const writer = new LiveStateWriter(files, { throttleMs: 10, slideAt: () => ({ slideId: 's' }) });
    await saved(writer, state);
    expect(toRestore(files)).toMatchObject({ slide: null, place });
    const raw = JSON.parse(readFileSync(files.state, 'utf8')) as object;
    for (const bad of [7, 'p1', {}, { ...place, slideIndex: -1 }, { ...place, presentationId: 5 }]) {
      writeFileSync(files.state, JSON.stringify({ ...raw, blackout: true, place: bad }));
      expect(startupRecovery(files).putBack).toMatchObject({ slide: null, blackout: true });
      expect(startupRecovery(files).putBack?.place).toBeUndefined();
    }
    // With a slide up it says its own place, as it always did; and a file of before has none.
    await saved(writer, live());
    expect(readFileSync(files.state, 'utf8')).not.toContain('"place"');
  });

  it('never loses the show for its slide’s id: a scripture passage’s is as long as its sections’ names, and one not understood is left out (alpha.31)', async () => {
    const state = live();
    const shown = state.layers.slide;
    if (!shown) throw new Error('no slide up');
    const id = `shastra:book/${'placeholder-section/'.repeat(24)}#12.3`;
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(writer, {
      ...state,
      layers: { ...state.layers, slide: { ...shown, slide: { ...shown.slide, id } } },
    });
    expect(id.length).toBeGreaterThan(450);
    expect(startupRecovery(files)).toMatchObject({ cleanQuit: false, putBack: { slide: { slideId: id } } });
    const raw = JSON.parse(readFileSync(files.state, 'utf8')) as { slide: Record<string, unknown> };
    for (const bad of [{ slideId: 7 }, { slideId: '' }, { slideId: 'x'.repeat(9000) }, { goneAt: 'yes' }]) {
      writeFileSync(files.state, JSON.stringify({ ...raw, slide: { ...raw.slide, ...bad } }));
      expect(startupRecovery(files)).toMatchObject({
        cleanQuit: false,
        putBack: { slide: { slideIndex: 2 } },
      });
    }
    // Nor for how far the computer's clock was set, not a whole number.
    writeFileSync(files.state, JSON.stringify({ ...raw, clockSet: 0.5 }));
    expect(startupRecovery(files)).toMatchObject({ putBack: { slide: { slideId: id } } });
    // Nor is a clean quit taken for a crash because of what is beside its mark's own run.
    writer.start(state);
    writer.markClean();
    await writer.settle();
    const mark = JSON.parse(readFileSync(files.cleanMark, 'utf8')) as Record<string, unknown>;
    writeFileSync(files.cleanMark, JSON.stringify({ ...mark, forced: 'yes' }));
    expect(startupRecovery(files).cleanQuit).toBe(true);
  });

  it('validates an optional background origin without a new engine version', async () => {
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(writer, live());
    const raw = JSON.parse(readFileSync(files.state, 'utf8')) as Record<string, unknown>;
    expect(toRestore(files)?.background).toEqual(background);
    for (const sourceItemId of ['placeholder-row', null]) {
      const layer = { ...background, sourceItemId };
      writeFileSync(files.state, JSON.stringify({ ...raw, background: layer }));
      expect(toRestore(files)?.background).toEqual(layer);
    }
    writeFileSync(files.state, JSON.stringify({ ...raw, background: { ...background, sourceItemId: '' } }));
    expect(toRestore(files)?.background).toBeNull();
  });

  it('leaves out a background it cannot trust: another engine version, or not a background', async () => {
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    await saved(writer, live());
    const raw = JSON.parse(readFileSync(files.state, 'utf8')) as Record<string, unknown>;
    writeFileSync(files.state, JSON.stringify({ ...raw, engineVersion: 11 }));
    expect(toRestore(files)).toMatchObject({ slide: { slideIndex: 2 }, background: null });
    writeFileSync(files.state, JSON.stringify({ ...raw, background: { kind: 'media', mediaId: '../x' } }));
    expect(toRestore(files)?.background).toBeNull();
  });
});

/*
 * Session 20: how the last run ended, in each order of events, with the time injected. Every run saves the
 * show from its start (start), and a clean quit saves it once more before its mark, so the saved file always
 * names the last run. Before, a run that changed nothing saved nothing: after a clean quit, such a run made
 * the next start put the show of the run before it back, as after a crash (seen on 9 Oct 2026).
 */
describe('how the last run ended', () => {
  const HOUR = 60 * 60 * 1000;
  // A clock of the tests' own: never compared with the real one.
  let clock = 0;
  const now = () => new Date(clock);
  const nothingLive = initialEngineState();
  const startFinds = () => startupRecovery(files, { now: now() });
  const clean = { cleanQuit: true, recentStop: false, putBack: null, tooOld: null };
  /** A run of Drashti: it starts (saving the show it starts with), and the tests change, quit or stop it. */
  async function begin(state: EngineState = nothingLive) {
    const writer = new LiveStateWriter(files, { throttleMs: 10, now });
    writer.start(state);
    await pause(30);
    await writer.settle();
    return writer;
  }
  beforeEach(() => {
    clock = new Date(2026, 9, 9, 18, 0).getTime();
  });

  it('a clean quit, then a start that changes nothing and quits, then a start: nothing comes back (the 9 Oct order)', async () => {
    const first = await begin();
    await saved(first, live({ blackout: true }));
    first.markClean();
    clock += 2 * 60_000;
    expect(startFinds()).toEqual(clean);
    const second = await begin();
    clock += 90_000;
    second.markClean();
    expect(startFinds()).toEqual(clean);
  });

  it('a crash, then a start: the show comes back', async () => {
    const first = await begin();
    await saved(first, live({ blackout: true }));
    first.stop();
    clock += 30_000;
    const found = startFinds();
    expect(found.cleanQuit).toBe(false);
    expect(found.recentStop).toBe(true);
    expect(found.tooOld).toBeNull();
    expect(found.putBack).toMatchObject({
      slide: { presentationId: 'p1', slideIndex: 2 },
      background,
      blackout: true,
    });
  });

  it('a clean quit, then a start that changes nothing and crashes, then a start: nothing comes back', async () => {
    const first = await begin();
    await saved(first, live());
    first.markClean();
    clock += 60_000;
    const second = await begin();
    second.stop();
    clock += 60_000;
    // That run stopped unexpectedly (so Drashti comes back in the mode it was in), with nothing live.
    expect(startFinds()).toEqual({ cleanQuit: false, recentStop: true, putBack: null, tooOld: null });
  });

  it('a crash, a start that puts the show back and quits cleanly, then a start: nothing comes back', async () => {
    const first = await begin();
    await saved(first, live({ blackout: true }));
    first.stop();
    clock += 60_000;
    expect(startFinds().putBack).not.toBeNull();
    // The second run starts with the show put back, and quits on purpose.
    const second = await begin(live({ blackout: true }));
    clock += 60_000;
    second.markClean();
    expect(startFinds()).toEqual(clean);
  });

  it('a show saved 3 hours or more before the start is named, not put back; just under, it comes back', async () => {
    const first = await begin();
    await saved(first, live({ blackout: true }));
    first.stop();
    const savedAt = clock;
    expect(
      startupRecovery(files, { now: new Date(savedAt + RECOVERY_MAX_AGE_MS - 1) }).putBack,
    ).toMatchObject({
      blackout: true,
    });
    const late = startupRecovery(files, { now: new Date(savedAt + RECOVERY_MAX_AGE_MS) });
    expect(late.cleanQuit).toBe(false);
    expect(late.recentStop).toBe(false);
    expect(late.putBack).toBeNull();
    expect(late.tooOld).toMatchObject({
      slide: { slideIndex: 2 },
      blackout: true,
      savedAt: new Date(savedAt).toISOString(),
    });
    expect(RECOVERY_MAX_AGE_MS).toBe(3 * HOUR);
  });

  it('a start whose clock stands before the show was saved (a power cut, its battery flat) puts it back as it was then', async () => {
    const up = Date.parse('2026-12-20T18:00:00.000Z');
    clock = up + 2 * 60_000;
    const first = await begin();
    const state = live();
    if (state.layers.slide) state.layers.slide.shownAt = up;
    state.timers = [
      {
        id: 't1',
        name: 'Placeholder timer',
        kind: 'countdown',
        durationMs: 300_000,
        targetTime: null,
        allowsOverrun: false,
        startedAt: up,
        elapsedMs: 0,
      },
    ];
    await saved(first, state);
    first.stop();
    const flat = Date.parse('2001-01-01T00:00:30.000Z');
    const back = startupRecovery(files, { now: new Date(flat) }).putBack;
    expect(back?.timers[0]?.startedAt, 'two minutes into its five').toBe(flat - 2 * 60_000);
    expect(back?.slide?.shownAt).toBe(flat - 2 * 60_000);
    expect(back?.savedAt, 'when it stopped is said as it was').toBe('2026-12-20T18:02:00.000Z');
    // The clock right, five minutes later: by its own time, as ever.
    const later = startupRecovery(files, { now: new Date(clock + 5 * 60_000) }).putBack;
    expect(later?.timers[0]?.startedAt).toBe(up);
  });

  it('saves the show again every minute while it runs, so a slide up for hours still comes back after a crash', async () => {
    vi.useFakeTimers();
    const writer = new LiveStateWriter(files, { throttleMs: 10, aliveMs: 20, now });
    try {
      writer.start(live());
      await vi.advanceTimersByTimeAsync(40);
      await writer.settle();
      // Four hours on the same slide, then a crash. Deliver the periodic save before stop cancels future work.
      clock += 4 * HOUR;
      await vi.advanceTimersByTimeAsync(60);
      await writer.settle();
      writer.stop();
      expect(JSON.parse(readFileSync(files.state, 'utf8'))).toMatchObject({ savedAt: now().toISOString() });
      clock += 5 * 60_000;
      expect(startFinds().putBack).toMatchObject({ slide: { slideIndex: 2 } });
    } finally {
      writer.stop();
      await writer.settle();
      vi.useRealTimers();
    }
  });

  it('a clean quit saves the show as it is, under this run, before its mark: even straight after the start', () => {
    const writer = new LiveStateWriter(files, { throttleMs: 10, now });
    // Quit before the start's own save has landed (it waits 10 ms): the quit saves it.
    writer.start(live());
    writer.markClean();
    const savedNow = JSON.parse(readFileSync(files.state, 'utf8')) as { session: string; version: number };
    const mark = JSON.parse(readFileSync(files.cleanMark, 'utf8')) as { session: string };
    expect(savedNow).toMatchObject({ version: 2, session: writer.session });
    expect(mark.session).toBe(writer.session);
    expect(readdirSync(dir).sort()).toEqual(['live-state.clean', 'live-state.json']);
  });

  it('a quit on purpose whose mark cannot be written (a full drive) is no crash: nothing comes back; the next run’s crash is one (alpha.33)', async () => {
    const full = { ...files, cleanMark: join(dir, 'no room', 'live-state.clean') };
    const writer = new LiveStateWriter(full, { throttleMs: 5 });
    writer.start(live());
    await saved(writer, live());
    writer.markClean();
    expect(startupRecovery(full)).toMatchObject({ cleanQuit: true, putBack: null });
    const next = new LiveStateWriter(full, { throttleMs: 5 });
    next.start(live());
    await saved(next, live());
    next.stop();
    expect(startupRecovery(full)).toMatchObject({ cleanQuit: false, recentStop: true });
    expect(startupRecovery(full).putBack?.slide?.slideIndex).toBe(2);
  });

  it('cannot put back a show whose time it cannot read', async () => {
    const first = await begin();
    await saved(first, live());
    first.stop();
    const raw = JSON.parse(readFileSync(files.state, 'utf8')) as Record<string, unknown>;
    writeFileSync(files.state, JSON.stringify({ ...raw, savedAt: 'not a time' }));
    expect(startFinds()).toMatchObject({
      cleanQuit: false,
      recentStop: false,
      putBack: null,
      tooOld: { slide: { slideIndex: 2 } },
    });
  });

  /*
   * Session 21: the starting mode uses the same 3-hour answer as putting the show back. Before, a crash in
   * Simple Mode made the next start open in Simple Mode however long ago it was, though nothing came back.
   */
  describe('the mode after an unexpected stop', () => {
    const cases = (['simple', 'pro'] as const).flatMap((wasIn) =>
      [false, true].map((showLive) => ({ wasIn, showLive })),
    );
    /** A run that stops dead, with a show live or not; returns when it last saved (the stop). */
    async function crashed(showLive: boolean): Promise<number> {
      const run = await begin();
      if (showLive) await saved(run, live({ blackout: true }));
      run.stop();
      await run.settle();
      return clock;
    }

    it.each(cases)(
      'just under 3 hours later: the mode it was in ($wasIn; a show live: $showLive)',
      async ({ wasIn, showLive }) => {
        const stoppedAt = await crashed(showLive);
        const found = startupRecovery(files, { now: new Date(stoppedAt + RECOVERY_MAX_AGE_MS - 1) });
        expect(found).toMatchObject({ cleanQuit: false, recentStop: true, tooOld: null });
        expect(found.putBack !== null).toBe(showLive);
        expect(startingMode({ recentStop: found.recentStop, wasIn })).toBe(wasIn);
      },
    );

    it.each(cases)(
      '3 hours or more later: as after a clean quit, Pro Mode ($wasIn; a show live: $showLive)',
      async ({ wasIn, showLive }) => {
        const stoppedAt = await crashed(showLive);
        for (const after of [RECOVERY_MAX_AGE_MS, RECOVERY_MAX_AGE_MS + 1, 3 * 24 * HOUR]) {
          const found = startupRecovery(files, { now: new Date(stoppedAt + after) });
          expect(found).toMatchObject({ cleanQuit: false, recentStop: false, putBack: null });
          expect(found.tooOld !== null).toBe(showLive);
          expect(startingMode({ recentStop: found.recentStop, wasIn })).toBe('pro');
        }
      },
    );

    it('a stop whose time cannot be read starts like a clean quit', async () => {
      await crashed(false);
      const raw = JSON.parse(readFileSync(files.state, 'utf8')) as Record<string, unknown>;
      writeFileSync(files.state, JSON.stringify({ ...raw, savedAt: 'not a time' }));
      const found = startFinds();
      expect(found).toEqual({ cleanQuit: false, recentStop: false, putBack: null, tooOld: null });
      expect(startingMode({ recentStop: found.recentStop, wasIn: 'simple' })).toBe('pro');
    });
  });

  describe('with files saved before Session 20', () => {
    /** A show saved by that Drashti (version 1), and a clean-quit mark written `markAfterMs` after it. */
    function oldFiles(markSession: string, markAfterMs: number) {
      const show = { ...savedFrom(live({ blackout: true }), 'run-1', now()), version: 1 };
      writeFileSync(files.state, JSON.stringify(show));
      writeFileSync(files.cleanMark, JSON.stringify({ session: markSession }));
      const markAt = (clock + markAfterMs) / 1000;
      utimesSync(files.cleanMark, markAt, markAt);
    }

    it('a clean quit, then a run that changed nothing and quit (the files on the dev Mac): a clean start, nothing comes back', () => {
      oldFiles('run-2', 90_000);
      clock += 60 * 60_000;
      expect(startFinds()).toEqual(clean);
    });

    it('a crash after a clean quit before it: the show comes back, as it always did', () => {
      oldFiles('run-0', -60 * 60_000);
      clock += 60_000;
      expect(startFinds()).toMatchObject({
        cleanQuit: false,
        recentStop: true,
        putBack: { blackout: true, slide: { slideIndex: 2 } },
      });
    });

    it('the run that saved it quit cleanly: a clean start', () => {
      oldFiles('run-1', 1000);
      expect(startFinds()).toEqual(clean);
    });
  });
});

/*
 * Session 57: a save that fails is saved again by itself, with the newest show. On Windows a rename over the saved
 * file can fail (EPERM, EBUSY) while a scanner or a reader holds a file; the save was dropped until the next change,
 * which may never come, so a crash then brought back an older show (Windows CI, recovery.spec.ts: slide 1 and
 * black-out up, the file still on slide 0).
 */
describe('a save that fails', () => {
  const busy = (call: string) =>
    Object.assign(new Error(`EBUSY: resource busy or locked, ${call}`), { code: 'EBUSY' });
  /** The slide and black-out in the saved file, or null with no file. */
  const onFile = () => {
    if (!existsSync(files.state)) return null;
    const show = JSON.parse(readFileSync(files.state, 'utf8')) as SavedLive;
    return [show.slide?.slideIndex ?? null, show.blackout];
  };

  it.each(['write', 'rename'] as const)(
    'is saved again with the newest show, with no change after it (the %s failed once)',
    async (step) => {
      let failNext = false;
      const once = (at: typeof step) => {
        if (at !== step || !failNext) return;
        failNext = false;
        throw busy(at === 'write' ? 'open' : 'rename');
      };
      const writer = new LiveStateWriter(files, {
        throttleMs: 10,
        writeFile: async (file, text) => {
          once('write');
          await writeFile(file, text);
        },
        rename: async (from, to) => {
          once('rename');
          await rename(from, to);
        },
      });
      await saved(writer, live({ slideIndex: 0 }));
      expect(onFile()).toEqual([0, false]);
      // Slide 1 and black-out go up, and that save fails once. Nothing changes after it.
      failNext = true;
      writer.update(live({ slideIndex: 1, blackout: true }));
      // It is to be saved again 250 ms on; the 10 s are for CI's runners, whose disks stall now and then.
      await vi.waitFor(
        () => {
          expect(onFile()).toEqual([1, true]);
        },
        { timeout: 10_000, interval: 25 },
      );
      writer.stop();
      await writer.settle();
      expect(readdirSync(dir)).toEqual(['live-state.json']);
    },
  );

  describe('by the clock', () => {
    // The tests' own clock. The disk below answers at once (its files are real), so each save follows the clock alone.
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });
    const clean = { cleanQuit: true, recentStop: false, putBack: null, tooOld: null };
    const failed = 'Could not save the live state: EBUSY: resource busy or locked, rename';

    /**
     * A writer on a disk whose rename fails while `failing` is set, as Windows' does while a scanner or a reader holds
     * a file: when each save was tried (ms from the start, by the clock), and what was logged. With `holdNext`, the
     * next rename waits in `held` until the test lets it go (a save in flight), and then works as the disk does then.
     */
    function onFlakyDisk() {
      const start = Date.now();
      const disk = {
        failing: true,
        holdNext: false,
        held: [] as (() => void)[],
        tries: [] as number[],
        logged: [] as string[],
      };
      const finish = (from: string, to: string): Promise<void> => {
        if (disk.failing) return Promise.reject(busy('rename'));
        renameSync(from, to);
        return Promise.resolve();
      };
      const writer = new LiveStateWriter(files, {
        writeFile: (file, text) => {
          disk.tries.push(Date.now() - start);
          writeFileSync(file, text);
          return Promise.resolve();
        },
        rename: (from, to) => {
          if (!disk.holdNext) return finish(from, to);
          disk.holdNext = false;
          return new Promise<void>((resolve, reject) => {
            disk.held.push(() => {
              finish(from, to).then(resolve, reject);
            });
          });
        },
        log: (line) => {
          disk.logged.push(line);
        },
      });
      return { disk, writer };
    }

    /** The clock moves on `ms`, and the save started in that time (one at most) finishes. */
    async function after(writer: LiveStateWriter, ms: number) {
      await vi.advanceTimersByTimeAsync(ms);
      await writer.settle();
    }

    it('tries again 250 ms on, then twice as long after each failure up to 5 s, never sooner; one line logged for the failures, one as it works again', async () => {
      const { disk, writer } = onFlakyDisk();
      writer.update(live({ slideIndex: 1, blackout: true }));
      await after(writer, 250);
      expect(disk.tries).toEqual([250]);
      for (const wait of [250, 500, 1000, 2000, 4000, 5000, 5000, 5000, 5000]) {
        const last = disk.tries.at(-1) ?? 0;
        // One try waits at a time.
        expect(vi.getTimerCount()).toBe(1);
        await after(writer, wait - 1);
        expect(disk.tries.at(-1)).toBe(last);
        await after(writer, 1);
        expect(disk.tries.at(-1)).toBe(last + wait);
      }
      // A minute more of a disk that keeps failing: a try every 5 s, and no more. Nothing saved, one line logged.
      for (let i = 0; i < 12; i++) await after(writer, 5000);
      expect(disk.tries).toHaveLength(22);
      expect(onFile()).toBeNull();
      expect(disk.logged).toEqual([failed]);
      // The disk works again: the next try saves the newest show and says so, and nothing more is tried.
      disk.failing = false;
      await after(writer, 5000);
      expect(onFile()).toEqual([1, true]);
      expect(disk.logged).toEqual([failed, 'Saved the live state again, after 22 failed saves']);
      await after(writer, 60_000);
      expect(disk.tries).toHaveLength(23);
      expect(readdirSync(dir)).toEqual(['live-state.json']);
      // A later run of failures: one line again, and one as it works.
      disk.failing = true;
      writer.update(live({ slideIndex: 2 }));
      await after(writer, 250);
      await after(writer, 250);
      disk.failing = false;
      await after(writer, 500);
      expect(onFile()).toEqual([2, false]);
      expect(disk.logged.slice(2)).toEqual([failed, 'Saved the live state again, after 2 failed saves']);
      writer.stop();
    });

    it('saves in order, never an older show over a newer one: a save in flight fails with a newer one waiting behind it', async () => {
      const { disk, writer } = onFlakyDisk();
      disk.failing = false;
      writer.update(live({ slideIndex: 0 }));
      await after(writer, 250);
      expect(onFile()).toEqual([0, false]);
      // Slide 1's save is in flight as black-out comes up; black-out's waits behind it, not started.
      disk.holdNext = true;
      writer.update(live({ slideIndex: 1 }));
      await vi.advanceTimersByTimeAsync(250);
      writer.update(live({ slideIndex: 1, blackout: true }));
      await vi.advanceTimersByTimeAsync(250);
      expect(disk.tries).toEqual([250, 500]);
      // Slide 1's fails, and black-out's works.
      disk.failing = true;
      disk.held.shift()?.();
      disk.failing = false;
      await writer.settle();
      expect(disk.tries).toEqual([250, 500, 750]);
      expect(onFile()).toEqual([1, true]);
      // Nothing older comes after it, and nothing more is tried.
      await after(writer, 60_000);
      expect(onFile()).toEqual([1, true]);
      expect(disk.tries).toHaveLength(3);
      expect(disk.logged).toEqual([failed, 'Saved the live state again, after 1 failed save']);
      writer.stop();
    });

    it('saves a change made while a failed save waits at the change’s own pace, not the wait’s', async () => {
      const { disk, writer } = onFlakyDisk();
      writer.update(live({ slideIndex: 1 }));
      for (const wait of [250, 250, 500, 1000, 2000]) await after(writer, wait);
      // Five failures: the next try would come 4 s on. Black-out comes up: tried 250 ms on, it fails too.
      expect(disk.tries).toEqual([250, 500, 1000, 2000, 4000]);
      writer.update(live({ slideIndex: 1, blackout: true }));
      await after(writer, 250);
      expect(disk.tries.at(-1)).toBe(4250);
      // The disk works again and slide 2 goes up: saved 250 ms on, and the wait's own try is not made as well.
      disk.failing = false;
      writer.update(live({ slideIndex: 2, blackout: true }));
      await after(writer, 249);
      expect(disk.tries).toHaveLength(6);
      await after(writer, 1);
      expect(disk.tries.at(-1)).toBe(4500);
      expect(onFile()).toEqual([2, true]);
      await after(writer, 60_000);
      expect(disk.tries).toHaveLength(7);
      writer.stop();
    });

    it('tries nothing more after stop() (a crash): neither the try that was waiting, nor after a save in flight fails', async () => {
      const waiting = onFlakyDisk();
      waiting.writer.update(live({ slideIndex: 1 }));
      await after(waiting.writer, 250);
      expect(waiting.disk.tries).toEqual([250]);
      waiting.writer.stop();
      waiting.disk.failing = false;
      await after(waiting.writer, 60_000);
      expect(waiting.disk.tries).toEqual([250]);
      expect(onFile()).toBeNull();
      // A save in flight as it stops, that fails after.
      const inFlight = onFlakyDisk();
      inFlight.disk.holdNext = true;
      inFlight.writer.update(live({ slideIndex: 1 }));
      await vi.advanceTimersByTimeAsync(250);
      inFlight.writer.stop();
      inFlight.disk.held.shift()?.();
      await inFlight.writer.settle();
      inFlight.disk.failing = false;
      await after(inFlight.writer, 60_000);
      expect(inFlight.disk.tries).toHaveLength(1);
      expect(onFile()).toBeNull();
    });

    it('tries nothing more after the clean quit: its save and its mark stay the last written, and the next start finds a clean quit', async () => {
      const waiting = onFlakyDisk();
      waiting.writer.update(live({ slideIndex: 1, blackout: true }));
      await after(waiting.writer, 250);
      expect(waiting.disk.tries).toEqual([250]);
      // The quit saves the show itself, at once, straight to the disk (which takes it).
      waiting.writer.markClean();
      const quitSave = readFileSync(files.state, 'utf8');
      waiting.disk.failing = false;
      await after(waiting.writer, 60_000);
      expect(waiting.disk.tries).toEqual([250]);
      expect(readFileSync(files.state, 'utf8')).toBe(quitSave);
      expect(startupRecovery(files)).toEqual(clean);
      // A save in flight at the quit, that fails after it.
      const inFlight = onFlakyDisk();
      inFlight.disk.holdNext = true;
      inFlight.writer.update(live({ slideIndex: 2 }));
      await vi.advanceTimersByTimeAsync(250);
      inFlight.writer.markClean();
      const itsQuitSave = readFileSync(files.state, 'utf8');
      inFlight.disk.held.shift()?.();
      await inFlight.writer.settle();
      inFlight.disk.failing = false;
      await after(inFlight.writer, 60_000);
      expect(inFlight.disk.tries).toHaveLength(1);
      expect(readFileSync(files.state, 'utf8')).toBe(itsQuitSave);
      expect(startupRecovery(files)).toEqual(clean);
    });
  });
});
