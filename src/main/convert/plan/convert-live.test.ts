import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { openDatabase } from '../../db/base/database';
import { ConvertService } from './convert-service';
import { initialEngineState, nothingUp } from '../../../shared/engine/state';
import type { StageLayout } from '../../../shared/stage/stage-layouts';
import { newStageBox } from '../../../shared/stage/stage-layouts';
import { SAVE_WAITS, saveWaitsFor, stageMediaHolds } from '../../../shared/library/save-waits';
import { conversionsLookAt } from '../edit/save-wake';

vi.mock(import('node:child_process'), async (importOriginal) => ({
  ...(await importOriginal()),
  spawn: vi.fn(),
}));

vi.mock('./read-info', () => ({
  PROBE_MS: 30_000,
  readInfo: () =>
    Promise.resolve({
      durationMs: 1000,
      video: null,
      audio: { codec: 'wmav2' },
    }),
}));

function fakeEncoders() {
  const children: { child: EventEmitter; part: string; kill: ReturnType<typeof vi.fn> }[] = [];
  vi.mocked(spawn).mockImplementation((_command, args) => {
    const part: unknown = Array.isArray(args) ? args.at(-1) : undefined;
    if (typeof part !== 'string') throw new Error('The encoder was not given a part-file.');
    const kill = vi.fn(() => true);
    const child = Object.assign(new EventEmitter(), {
      stderr: new EventEmitter(),
      kill,
    });
    writeFileSync(part, 'Placeholder encoded bytes');
    children.push({ child, part, kill });
    return child as unknown as ReturnType<typeof spawn>;
  });
  return children;
}

it('puts an automatic conversion back in the queue if a show starts as its encoder finishes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-convert-live-'));
  const mediaDir = join(dir, 'Media');
  mkdirSync(mediaDir);
  writeFileSync(join(mediaDir, 'sound.wma'), 'Placeholder source bytes');
  const db = openDatabase(join(dir, 'library.sqlite'));
  db.prepare(
    "INSERT INTO media (id, kind, name, path, playable) VALUES ('m', 'audio', 'Placeholder sound.wma', 'sound.wma', 0)",
  ).run();

  let busy: string | null = null;
  const children = fakeEncoders();
  const service = new ConvertService({
    db,
    mediaDir,
    ffmpegPath: () => 'placeholder-ffmpeg',
    busy: () => busy,
    freeBytes: () => 100 * 1024 ** 3,
    changed: () => undefined,
    libraryChanged: () => undefined,
    log: () => undefined,
    limits: { afterImportMs: 0 },
  });

  try {
    expect(
      service.convertImported({
        items: [
          {
            issues: [
              {
                severity: 'info',
                code: 'converting-media',
                message: 'Placeholder conversion.',
                fix: { kind: 'convert-media', mediaId: 'm', advice: 'Placeholder advice.' },
              },
            ],
          },
        ],
      }),
    ).toBe(1);
    await vi.waitFor(() => expect(children).toHaveLength(1));
    const [first] = children;
    if (!first) throw new Error('The encoder did not start.');
    busy = 'Waits while the show is on, then carries on by itself.';
    // As a real child: its exit, then 'close' once its output has ended (the conversion reads its words then: a21).
    first.child.emit('exit', 0);
    first.child.emit('close', 0);

    await vi.waitFor(() => expect(service.list()[0]?.state).not.toBe('converting'));
    expect(service.list()[0]).toMatchObject({ state: 'waiting', note: busy, convertedId: null });
    expect(existsSync(first.part)).toBe(false);
    expect(db.prepare('SELECT COUNT(*) FROM media_conversions').pluck().get()).toBe(0);
  } finally {
    service.close();
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

it.each(['video background', 'selected input'] as const)(
  'holds ordinary imported preparation for a stage-only %s, stops it immediately, and resumes after Stage off',
  async (source) => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-convert-stage-'));
    const mediaDir = join(dir, 'Media');
    mkdirSync(mediaDir);
    writeFileSync(join(mediaDir, 'sound.wma'), 'Placeholder source bytes');
    const db = openDatabase(join(dir, 'library.sqlite'));
    db.prepare(
      "INSERT INTO media (id, kind, name, path, playable) VALUES ('m', 'audio', 'Placeholder sound.wma', 'sound.wma', 0)",
    ).run();
    const layout: StageLayout = {
      id: 'placeholder-stage',
      name: 'Placeholder stage',
      background: '#123456',
      ...(source === 'video background'
        ? {
            backgroundMedia: {
              mediaId: 'placeholder-stage-video',
              kind: 'video' as const,
              fit: 'fit' as const,
            },
          }
        : {}),
      boxes: source === 'selected input' ? [newStageBox('videoInput', 'placeholder-input-box')] : [],
    };
    const input =
      source === 'selected input'
        ? {
            inputId: 'placeholder-input',
            name: 'Placeholder input',
            device: 'Placeholder capture',
            fit: 'fit' as const,
          }
        : undefined;
    let state = initialEngineState();
    state = { ...state, stage: { layout, ...(input ? { input } : {}) } };
    const children = fakeEncoders();
    const service = new ConvertService({
      db,
      mediaDir,
      ffmpegPath: () => 'placeholder-ffmpeg',
      busy: () => null,
      // Main's ordinary preparation gate is separate from the save-copy gate.
      showBusy: () => !nothingUp(state.layers) || stageMediaHolds(state),
      freeBytes: () => 100 * 1024 ** 3,
      changed: () => undefined,
      libraryChanged: () => undefined,
      log: () => undefined,
      limits: { afterImportMs: 0 },
    });
    const waitWords = 'Waits while the show is on, then carries on by itself.';
    try {
      expect(
        service.convertImported({
          items: [
            {
              issues: [
                {
                  severity: 'info',
                  code: 'converting-media',
                  message: 'Placeholder conversion.',
                  fix: { kind: 'convert-media', mediaId: 'm', advice: 'Placeholder advice.' },
                },
              ],
            },
          ],
        }),
      ).toBe(1);
      expect(nothingUp(state.layers)).toBe(true);
      expect(children).toHaveLength(0);
      expect(service.list()[0]).toMatchObject({ state: 'waiting', note: waitWords, convertedId: null });

      state = { ...state, stage: { layout, input, off: true } };
      await vi.waitFor(() => expect(children).toHaveLength(1), { timeout: 2500 });
      const first = children[0];
      if (!first) throw new Error('The encoder did not start.');
      state = { ...state, stage: { layout, input } };
      if (conversionsLookAt(state)) service.activityChanged();
      expect(first.kill).toHaveBeenCalledOnce();
      first.child.emit('exit', 0);
      first.child.emit('close', 0);
      await vi.waitFor(() =>
        expect(service.list()[0]).toMatchObject({ state: 'waiting', note: waitWords, convertedId: null }),
      );
      expect(existsSync(first.part)).toBe(false);
      expect(db.prepare('SELECT COUNT(*) FROM media_conversions').pluck().get()).toBe(0);

      state = { ...state, stage: { layout, off: true } };
      await vi.waitFor(() => expect(children).toHaveLength(2), { timeout: 2500 });
      const second = children[1];
      if (!second) throw new Error('The encoder did not resume.');
      second.child.emit('exit', 0);
      second.child.emit('close', 0);
      await vi.waitFor(() => expect(service.list()[0]).toMatchObject({ state: 'done', progress: 1 }));
      expect(db.prepare('SELECT COUNT(*) FROM media_conversions').pluck().get()).toBe(1);
      expect(service.list()[0]?.convertedId).toEqual(expect.any(String));
      expect(existsSync(second.part)).toBe(false);
      expect(nothingUp(state.layers)).toBe(true);
    } finally {
      service.close();
      db.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  },
  10_000,
);

it('lets a saved copy opt into the show gate while legacy saves still run', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-copy-live-'));
  const db = openDatabase(join(dir, 'library.sqlite'));
  const source = join(dir, 'Placeholder source.mp4');
  const gatedPath = join(dir, 'Placeholder trimmed.mp4');
  const legacyPath = join(dir, 'Placeholder legacy.mp4');
  writeFileSync(source, 'Placeholder source bytes');

  let showBusy = true;
  const children = fakeEncoders();
  const service = new ConvertService({
    db,
    mediaDir: dir,
    ffmpegPath: () => 'placeholder-ffmpeg',
    busy: () => null,
    showBusy: () => showBusy,
    freeBytes: () => 100 * 1024 ** 3,
    changed: () => undefined,
    libraryChanged: () => undefined,
    log: () => undefined,
  });

  const info = { durationMs: 1000, video: null, audio: null };
  const copy = { args: (tmp: string) => [tmp], lengthMs: 1000 };
  const waiting = vi.fn();
  const gated = { ...copy, waiting, waitForShow: true };
  const current = async (count: number) => {
    await vi.waitFor(() => expect(children).toHaveLength(count), { timeout: 2500 });
    const child = children[count - 1];
    if (!child) throw new Error('The encoder did not start.');
    return child;
  };

  try {
    const trim = service.saveCopy(source, gatedPath, info, gated);
    expect(children).toHaveLength(0);
    expect(waiting).toHaveBeenCalledWith('Waits while the show is on, then carries on by itself.');

    const legacy = service.saveCopy(source, legacyPath, info, copy);
    (await current(1)).child.emit('close', 0);
    await expect(legacy.done).resolves.toEqual({ ok: true, copy: legacyPath });

    showBusy = false;
    const interrupted = await current(2);
    showBusy = true;
    service.activityChanged();
    expect(interrupted.kill).toHaveBeenCalledOnce();
    interrupted.child.emit('close', 0);
    await vi.waitFor(() => expect(existsSync(interrupted.part)).toBe(false));
    expect(existsSync(gatedPath)).toBe(false);

    showBusy = false;
    const finishing = await current(3);
    showBusy = true;
    finishing.child.emit('close', 0);
    await vi.waitFor(() => expect(existsSync(finishing.part)).toBe(false));
    expect(existsSync(gatedPath)).toBe(false);

    showBusy = false;
    (await current(4)).child.emit('close', 0);
    await expect(trim.done).resolves.toEqual({ ok: true, copy: gatedPath });
  } finally {
    service.close();
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}, 10_000);

it('holds a save the operator asked for only while saveBusy says why, never for a still up (alpha.22)', async () => {
  // The owner's "Trim on a row": a still slide, a picture or the Wallpaper up (showBusy) no longer holds it; what plays,
  // the stream or a recording does (shared/library/save-waits.ts), stopping it as it starts, and its words reach the save.
  const dir = mkdtempSync(join(tmpdir(), 'drashti-copy-playing-'));
  const db = openDatabase(join(dir, 'library.sqlite'));
  const source = join(dir, 'Placeholder source.mp4');
  const dest = join(dir, 'Placeholder trimmed.mp4');
  writeFileSync(source, 'Placeholder source bytes');
  let saveBusy: string | null = 'Waiting: a video is playing';
  const children = fakeEncoders();
  const service = new ConvertService({
    db,
    mediaDir: dir,
    ffmpegPath: () => 'placeholder-ffmpeg',
    busy: () => null,
    showBusy: () => true,
    saveBusy: () => saveBusy,
    freeBytes: () => 100 * 1024 ** 3,
    changed: () => undefined,
    libraryChanged: () => undefined,
    log: () => undefined,
  });
  const info = { durationMs: 1000, video: null, audio: null };
  const waiting = vi.fn();
  try {
    const save = service.saveCopy(source, dest, info, {
      args: (tmp: string) => [tmp],
      lengthMs: 1000,
      waitForPlaying: true,
      waiting,
    });
    expect(children).toHaveLength(0);
    expect(waiting).toHaveBeenLastCalledWith('Waiting: a video is playing');
    // Paused: a still is up, yet it goes on.
    saveBusy = null;
    await vi.waitFor(() => expect(children).toHaveLength(1), { timeout: 2500 });
    expect(waiting).toHaveBeenLastCalledWith(null);
    // On air: it stops, and says so.
    saveBusy = 'Waiting: the stream is on air';
    service.activityChanged();
    const first = children[0];
    if (!first) throw new Error('The encoder did not start.');
    expect(first.kill).toHaveBeenCalledOnce();
    first.child.emit('close', 0);
    await vi.waitFor(() => expect(waiting).toHaveBeenLastCalledWith('Waiting: the stream is on air'), {
      timeout: 2500,
    });
    expect(existsSync(dest)).toBe(false);
    saveBusy = null;
    await vi.waitFor(() => expect(children).toHaveLength(2), { timeout: 2500 });
    children[1]?.child.emit('close', 0);
    await expect(save.done).resolves.toEqual({ ok: true, copy: dest });
  } finally {
    service.close();
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}, 10_000);

it('still holds a save the operator asked for whatever the stream check says, when saveBusy says nothing (the save-trim review SHOULD-5)', async () => {
  // A save that waits only for what plays (waitForPlaying) skipped busy() altogether: a reason busy() gained later
  // would never hold it. Both are asked; the save's own words when both say why.
  const dir = mkdtempSync(join(tmpdir(), 'drashti-copy-busy-'));
  const db = openDatabase(join(dir, 'library.sqlite'));
  const source = join(dir, 'Placeholder source.mp4');
  const dest = join(dir, 'Placeholder trimmed.mp4');
  writeFileSync(source, 'Placeholder source bytes');
  const streamWords = 'Waits while the stream is on air or recording, then carries on by itself.';
  let busy: string | null = streamWords;
  let saveBusy: string | null = null;
  const children = fakeEncoders();
  const service = new ConvertService({
    db,
    mediaDir: dir,
    ffmpegPath: () => 'placeholder-ffmpeg',
    busy: () => busy,
    showBusy: () => false,
    saveBusy: () => saveBusy,
    freeBytes: () => 100 * 1024 ** 3,
    changed: () => undefined,
    libraryChanged: () => undefined,
    log: () => undefined,
  });
  const info = { durationMs: 1000, video: null, audio: null };
  const waiting = vi.fn();
  try {
    const save = service.saveCopy(source, dest, info, {
      args: (tmp: string) => [tmp],
      lengthMs: 1000,
      waitForPlaying: true,
      waiting,
    });
    expect(children).toHaveLength(0);
    expect(waiting).toHaveBeenLastCalledWith(streamWords);
    // Both say why: the save's own words.
    saveBusy = 'Waiting: the stream is on air';
    await vi.waitFor(() => expect(waiting).toHaveBeenLastCalledWith('Waiting: the stream is on air'), {
      timeout: 2500,
    });
    expect(children).toHaveLength(0);
    // The save's own reason gone, the stream check's still there: it still waits.
    saveBusy = null;
    await vi.waitFor(() => expect(waiting).toHaveBeenLastCalledWith(streamWords), { timeout: 2500 });
    expect(children).toHaveLength(0);
    // Running, it stops when the stream check says why, though saveBusy says nothing.
    busy = null;
    await vi.waitFor(() => expect(children).toHaveLength(1), { timeout: 2500 });
    busy = streamWords;
    service.activityChanged();
    const first = children[0];
    if (!first) throw new Error('The encoder did not start.');
    expect(first.kill).toHaveBeenCalledOnce();
    first.child.emit('close', 0);
    await vi.waitFor(() => expect(waiting).toHaveBeenLastCalledWith(streamWords), { timeout: 2500 });
    expect(existsSync(dest)).toBe(false);
    busy = null;
    await vi.waitFor(() => expect(children).toHaveLength(2), { timeout: 2500 });
    children[1]?.child.emit('close', 0);
    await expect(save.done).resolves.toEqual({ ok: true, copy: dest });
  } finally {
    service.close();
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}, 15_000);

it.each(['video background', 'selected input'] as const)(
  'a stage-only %s immediately stops a running save, publishes no partial file, and Stage off lets it resume',
  async (sourceKind) => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-copy-stage-'));
    const db = openDatabase(join(dir, 'library.sqlite'));
    const source = join(dir, 'Placeholder source.mp4');
    const dest = join(dir, 'Placeholder trimmed.mp4');
    writeFileSync(source, 'Placeholder source bytes');
    let state = initialEngineState();
    const layout: StageLayout = {
      id: 'placeholder-stage',
      name: 'Placeholder stage',
      background: '#123456',
      ...(sourceKind === 'video background'
        ? {
            backgroundMedia: {
              mediaId: 'placeholder-stage-video',
              kind: 'video' as const,
              fit: 'fit' as const,
            },
          }
        : {}),
      boxes: sourceKind === 'selected input' ? [newStageBox('videoInput', 'placeholder-input-box')] : [],
    };
    const input =
      sourceKind === 'selected input'
        ? {
            inputId: 'placeholder-input',
            name: 'Placeholder input',
            device: 'Placeholder capture',
            fit: 'fit' as const,
          }
        : undefined;
    const children = fakeEncoders();
    const service = new ConvertService({
      db,
      mediaDir: dir,
      ffmpegPath: () => 'placeholder-ffmpeg',
      busy: () => null,
      showBusy: () => false,
      saveBusy: () => saveWaitsFor(state, { onAir: false, recording: false }, 2000),
      freeBytes: () => 100 * 1024 ** 3,
      changed: () => undefined,
      libraryChanged: () => undefined,
      log: () => undefined,
    });
    const waiting = vi.fn();
    try {
      const save = service.saveCopy(
        source,
        dest,
        { durationMs: 1000, video: null, audio: null },
        {
          args: (tmp: string) => [tmp],
          lengthMs: 1000,
          waitForPlaying: true,
          waiting,
        },
      );
      await vi.waitFor(() => expect(children).toHaveLength(1), { timeout: 2500 });
      const first = children[0];
      if (!first) throw new Error('The encoder did not start.');
      state = { ...state, stage: { layout, input } };
      // Main's actual engine-change path: this must react now, not on the next one-second look.
      if (conversionsLookAt(state)) service.activityChanged();
      expect(first.kill).toHaveBeenCalledOnce();
      first.child.emit('close', 0);
      await vi.waitFor(
        () =>
          expect(waiting).toHaveBeenLastCalledWith(
            sourceKind === 'selected input' ? SAVE_WAITS.stageInput : SAVE_WAITS.stageVideo,
          ),
        {
          timeout: 2500,
        },
      );
      expect(existsSync(dest)).toBe(false);
      state = { ...state, stage: { layout, input, off: true } };
      // As when the audience goes empty, the existing periodic look resumes work; no new wake or time bar.
      await vi.waitFor(() => expect(children).toHaveLength(2), { timeout: 2500 });
      children[1]?.child.emit('close', 0);
      await expect(save.done).resolves.toEqual({ ok: true, copy: dest });
    } finally {
      service.close();
      db.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  },
  10_000,
);

it('lets a copy go beside the music alone, and holds every other while it plays', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-copy-music-'));
  const db = openDatabase(join(dir, 'library.sqlite'));
  const source = join(dir, 'Placeholder source.m4a');
  writeFileSync(source, 'Placeholder source bytes');
  let up: 'music' | 'slide' = 'music';
  const children = fakeEncoders();
  const service = new ConvertService({
    db,
    mediaDir: dir,
    ffmpegPath: () => 'placeholder-ffmpeg',
    busy: () => null,
    showBusy: (butMusic) => up === 'slide' || butMusic !== true,
    freeBytes: () => 100 * 1024 ** 3,
    changed: () => undefined,
    libraryChanged: () => undefined,
    log: () => undefined,
  });
  const info = { durationMs: 1000, video: null, audio: null };
  const copy = (waiting: () => void, besideMusic: boolean) => ({
    args: (tmp: string) => [tmp],
    lengthMs: 1000,
    waiting,
    waitForShow: true,
    besideMusic,
  });
  const [ordinary, songs] = [vi.fn(), vi.fn()];
  try {
    service.saveCopy(source, join(dir, 'Placeholder ordinary.m4a'), info, copy(ordinary, false));
    expect(ordinary).toHaveBeenCalledWith('Waits while the show is on, then carries on by itself.');
    const song = service.saveCopy(source, join(dir, 'Placeholder song.m4a'), info, copy(songs, true));
    await vi.waitFor(() => expect(children).toHaveLength(1), { timeout: 2500 });
    expect(songs).not.toHaveBeenCalled();
    // A slide comes up beside the music: it is stopped, and carries on once the slide is off.
    up = 'slide';
    service.activityChanged();
    expect(children[0]?.kill).toHaveBeenCalledOnce();
    children[0]?.child.emit('close', 0);
    await vi.waitFor(() => expect(songs).toHaveBeenCalled(), { timeout: 2500 });
    up = 'music';
    service.activityChanged();
    await vi.waitFor(() => expect(children).toHaveLength(2), { timeout: 2500 });
    children[1]?.child.emit('close', 0);
    await expect(song.done).resolves.toMatchObject({ ok: true });
  } finally {
    service.close();
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}, 15_000);

it('never lets a file somebody asked for wait behind the songs’ shapes, the one being read included', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-songs-give-way-'));
  const db = openDatabase(join(dir, 'library.sqlite'));
  const source = join(dir, 'Placeholder source.m4a');
  writeFileSync(source, 'Placeholder source bytes');
  let slideUp = false;
  const children = fakeEncoders();
  const service = new ConvertService({
    db,
    mediaDir: dir,
    ffmpegPath: () => 'placeholder-ffmpeg',
    busy: () => null,
    showBusy: () => slideUp,
    freeBytes: () => 100 * 1024 ** 3,
    changed: () => undefined,
    libraryChanged: () => undefined,
    log: () => undefined,
  });
  const info = { durationMs: 1000, video: null, audio: null };
  const began: string[] = [];
  const save = (name: string, song: boolean, waitForShow = song) =>
    service.saveCopy(source, join(dir, `Placeholder ${name}.m4a`), info, {
      args: (tmp: string) => {
        began.push(name);
        return [tmp];
      },
      lengthMs: 1000,
      waitForShow,
      besideMusic: song,
      background: song,
    });
  const begun = async (count: number) => {
    await vi.waitFor(() => expect(children).toHaveLength(count), { timeout: 2500 });
    return children[count - 1];
  };
  try {
    const first = save('song one', true);
    const second = save('song two', true);
    await begun(1);
    // One that has to wait itself stops nothing.
    slideUp = true;
    service.activityChanged();
    children[0]?.child.emit('close', 0);
    const held = save('held', false, true);
    const trim = save('trim', false);
    (await begun(2))?.child.emit('close', 0);
    await expect(trim.done).resolves.toMatchObject({ ok: true });
    slideUp = false;
    service.activityChanged();
    (await begun(3))?.child.emit('close', 0);
    await expect(held.done).resolves.toMatchObject({ ok: true });
    // A song is being read as Save is pressed: it stops at once, and begins again after it.
    const reading = await begun(4);
    const combine = save('combine', false);
    expect(reading?.kill).toHaveBeenCalledOnce();
    reading?.child.emit('close', 0);
    (await begun(5))?.child.emit('close', 0);
    await expect(combine.done).resolves.toMatchObject({ ok: true });
    // Nor does one song stop another.
    (await begun(6))?.child.emit('close', 0);
    (await begun(7))?.child.emit('close', 0);
    for (const song of [first, second]) await expect(song.done).resolves.toMatchObject({ ok: true });
    expect(began.filter((name) => !name.startsWith('song'))).toEqual(['trim', 'held', 'combine']);
    expect(began.at(-1)).toMatch(/^song/u);
    expect(children[5]?.kill).not.toHaveBeenCalled();
  } finally {
    service.close();
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}, 15_000);

it('makes what nobody asked for on one core while somebody is there, and begins it again so as they come back', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-gently-'));
  const db = openDatabase(join(dir, 'library.sqlite'));
  const source = join(dir, 'source.mp4');
  writeFileSync(source, 'Placeholder source bytes');
  let gently = false;
  const children = fakeEncoders();
  const service = new ConvertService({
    db,
    mediaDir: dir,
    ffmpegPath: () => 'placeholder-ffmpeg',
    busy: () => null,
    showBusy: () => false,
    gently: () => gently,
    freeBytes: () => 100 * 1024 ** 3,
    changed: () => undefined,
    libraryChanged: () => undefined,
    log: () => undefined,
  });
  const info = { durationMs: 1000, video: null, audio: null };
  const save = (name: string, options: { waitForShow?: boolean; waitForPlaying?: boolean }) =>
    service.saveCopy(source, join(dir, name), info, {
      args: (tmp: string) => ['-threads', '1', tmp],
      lengthMs: 1000,
      ...options,
    });
  const begun = async (count: number) => {
    await vi.waitFor(() => expect(children).toHaveLength(count), { timeout: 2500 });
    return children[count - 1];
  };
  try {
    const shape = save('Placeholder shape.jpg', { waitForShow: true });
    const alone = await begun(1);
    // Somebody comes back: what ran on every core stops, and begins again on one.
    gently = true;
    service.activityChanged();
    expect(alone?.kill).toHaveBeenCalledOnce();
    alone?.child.emit('close', null);
    const beside = await begun(2);
    service.activityChanged();
    expect(beside?.kill).not.toHaveBeenCalled();
    beside?.child.emit('close', 0);
    await expect(shape.done).resolves.toMatchObject({ ok: true });
    // A save somebody waits for goes as fast as it can.
    const asked = save('Placeholder trim.mp4', { waitForPlaying: true });
    const trim = await begun(3);
    service.activityChanged();
    expect(trim?.kill).not.toHaveBeenCalled();
    trim?.child.emit('close', 0);
    await expect(asked.done).resolves.toMatchObject({ ok: true });
  } finally {
    service.close();
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}, 15_000);

it('takes the songs’ shapes last of all: a lighter copy and a conversion go before forty of them', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-songs-last-'));
  const db = openDatabase(join(dir, 'library.sqlite'));
  const source = join(dir, 'now.wma');
  for (const id of ['now', 'later']) {
    writeFileSync(join(dir, `${id}.wma`), 'Placeholder source bytes');
    db.prepare(
      "INSERT INTO media (id, kind, name, path, playable) VALUES (?, 'audio', 'Placeholder sound', ?, 0)",
    ).run(id, `${id}.wma`);
  }
  const children = fakeEncoders();
  const logged: string[] = [];
  const service = new ConvertService({
    db,
    mediaDir: dir,
    ffmpegPath: () => 'placeholder-ffmpeg',
    busy: () => null,
    showBusy: () => false,
    freeBytes: () => 100 * 1024 ** 3,
    changed: () => undefined,
    libraryChanged: () => undefined,
    log: (_level, words) => void logged.push(words),
    limits: { afterImportMs: 60_000 },
  });
  const info = { durationMs: 1000, video: null, audio: null };
  const began: string[] = [];
  const copy = (name: string, song: boolean) =>
    service.saveCopy(source, join(dir, `Placeholder ${name}.m4a`), info, {
      args: (tmp: string) => {
        began.push(name);
        return [tmp];
      },
      lengthMs: 1000,
      waitForShow: true,
      besideMusic: song,
      background: true,
      kind: song ? 'analysis' : 'proxy',
    });
  const begun = async (count: number) => {
    await vi.waitFor(() => expect(children).toHaveLength(count), { timeout: 2500 });
    return children[count - 1];
  };
  try {
    for (let song = 1; song <= 40; song++) copy(`song ${String(song)}`, true);
    const song = await begun(1);
    // A lighter copy of a new video stops the one being read, and goes before the other thirty-nine.
    const lighter = copy('lighter copy', false);
    expect(song?.kill).toHaveBeenCalledOnce();
    song?.child.emit('close', 0);
    (await begun(2))?.child.emit('close', 0);
    await expect(lighter.done).resolves.toMatchObject({ ok: true });
    const again = await begun(3);
    expect(began).toEqual(['song 1', 'lighter copy', 'song 1']);
    expect(logged).toContain('A song being analyzed made way for another file: it starts again afterwards');
    expect(logged.join()).not.toContain('paused for the show');

    // A conversion that still waits its moment after an import stops nothing; one that may go now does.
    const fix = { kind: 'convert-media' as const, mediaId: 'later', advice: 'Placeholder advice.' };
    const issue = { severity: 'info' as const, code: 'converting-media', message: 'Placeholder.', fix };
    expect(service.convertImported({ items: [{ issues: [issue] }] })).toBe(1);
    expect(again?.kill).not.toHaveBeenCalled();
    expect(service.convert(['now']).ok).toBe(true);
    expect(again?.kill).toHaveBeenCalledOnce();
    again?.child.emit('close', 0);
    await begun(4);
    expect(began).toHaveLength(3);
    expect(service.list().find(({ mediaId }) => mediaId === 'now')?.state).toBe('converting');
  } finally {
    service.close();
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}, 15_000);
