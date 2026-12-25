import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PicturesResult } from '../../../shared/slides/pictures';
import type { MediaElement } from '../../../shared/slides/model';
import { stepCount } from '../../../shared/decks/deck';
import type { SlideLayer } from '../../../shared/engine/state';
import { deckShow, stepForward, stepBack } from '../../engine/decks/deck-steps';
import { startsAt, acrossLayer, playsOn } from '../../engine/videos/across-slides';
import { openDatabase } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import { PresentationRepo } from '../../db/library/presentations';
import type * as Converters from './deck-converters';
import type * as Bake from '../deck/keynote/bake';
import { MediaStore } from '../media/media-store';
import { runImport } from '../work/pipeline';
import { editablePicture } from '../testing/editable-pptx-fixture';
import { readKeyDeck } from '../deck/keynote/key-deck';
import { type KeySpec, makeTestKey } from '../testing/make-key';

/*
 * alpha.28 (#8; the owner: Keynote never opens at import, and "the Keynote soundtrack must not be lost"): a .key on a Mac
 * comes in as Quick Look's pictures, with what Drashti reads of the file itself on them: the soundtrack playing across
 * the deck (looping when set to Loop), the slides' videos and sounds, the presenter notes and the show's Loop slideshow.
 * Keynote is installed here and never asked. Every runner plays a Mac.
 */

const convert = vi.hoisted(() => vi.fn<typeof Converters.convertToPdf>());
const bake = vi.hoisted(() => vi.fn<typeof Bake.bakeDeck>());
vi.mock('./deck-converters', async (original) => {
  const actual = await original<typeof Converters>();
  return {
    ...actual,
    findConverters: () => Promise.resolve({ keynote: true, powerpoint: true }),
    convertersFor: (
      source: Parameters<typeof Converters.convertersFor>[0],
      _p: NodeJS.Platform,
      has: Converters.Converters,
    ) => actual.convertersFor(source, 'darwin', has),
    ownReadingOnly: (source: Parameters<typeof Converters.ownReadingOnly>[0]) =>
      actual.ownReadingOnly(source, 'darwin'),
    convertToPdf: convert,
  };
});
vi.mock('../deck/keynote/bake', async (original) => ({ ...(await original<typeof Bake>()), bakeDeck: bake }));

const roots: string[] = [];
afterEach(() => {
  convert.mockReset();
  bake.mockReset();
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** Quick Look's stand-in: one picture per shown slide (it leaves skipped slides out, as macOS 27's does). */
const quickLookOf = (shown: number) =>
  vi.fn((_file: string, outDir: string): Promise<PicturesResult> => {
    mkdirSync(outDir, { recursive: true });
    const pages = Array.from({ length: shown }, (_, index) => {
      const file = join(outDir, `slide-${String(index + 1)}.png`);
      writeFileSync(file, editablePicture());
      return { index, file, notes: '' };
    });
    return Promise.resolve({ ok: true, width: 1920, height: 1080, pages, total: shown, failed: [] });
  });

/** Quick Look's stand-in that draws the slides the file it is given shows: the deck's, or a copy the import made. */
const quickLookAsDrawn = () =>
  vi.fn(async (file: string, outDir: string): Promise<PicturesResult> => {
    const shown = (await readKeyDeck(file)).slides.filter((s) => !s.hidden).length;
    return quickLookOf(shown)(file, outDir);
  });

async function importKey(spec: KeySpec, shown: number | 'as-drawn') {
  const root = mkdtempSync(join(tmpdir(), 'drashti-key-import-'));
  roots.push(root);
  const db = openDatabase(join(root, 'drashti.sqlite'));
  try {
    const deck = join(root, 'Placeholder Keynote.key');
    writeFileSync(deck, makeTestKey(spec));
    convert.mockRejectedValue(new Error('PowerPoint or Keynote was asked to save a PDF'));
    bake.mockRejectedValue(new Error('PowerPoint or Keynote was asked to make a movie'));
    const written: string[] = [];
    const run = await runImport({
      db,
      media: new MediaStore(db, { dir: join(root, 'Media'), freeBytes: () => 1024 ** 4 }),
      runId: randomUUID(),
      paths: [deck],
      options: {},
      progressEveryMs: 0,
      converters: true,
      baker: true,
      tempDir: root,
      ffmpeg: join(root, 'placeholder-ffmpeg'),
      onWrote: ({ presentationId }) => written.push(presentationId),
      drawPdf: () => Promise.resolve({ ok: false, message: 'Placeholder: no PDF drawn here' }),
      quickLookPictures: shown === 'as-drawn' ? quickLookAsDrawn() : quickLookOf(shown),
    });
    expect(convert).not.toHaveBeenCalled();
    expect(bake).not.toHaveBeenCalled();
    return {
      item: new ImportRepo(db).report(run.id)?.items[0],
      doc: new PresentationRepo(db).get(written.at(-1) ?? ''),
    };
  } finally {
    db.close();
  }
}

const sound = Buffer.from('placeholder sound');

describe('a .key on a Mac, read by Drashti itself beside Quick Look’s pictures', () => {
  it('keeps its soundtrack (Loop) playing across every slide, its videos, its notes and its Loop slideshow', async () => {
    const { item, doc } = await importKey(
      {
        loop: true,
        soundtrack: { files: ['Placeholder song-9010.m4a'], mode: 1, volume: 0.8 },
        slides: [
          {
            movies: [{ file: 'Placeholder clip-9001.mov', x: 480, y: 270, w: 960, h: 540, autoPlay: true }],
          },
          { skipped: true, notes: 'Placeholder skipped note' },
          { notes: 'Placeholder note for the last slide' },
        ],
        data: { 'Placeholder song-9010.m4a': sound, 'Placeholder clip-9001.mov': sound },
      },
      2,
    );
    expect(item).toMatchObject({ outcome: 'imported', format: 'pictures', counts: { slides: 2 } });
    const slides = doc?.groups.flatMap((g) => g.slides) ?? [];
    expect(slides.map((s) => s.notes)).toEqual(['', 'Placeholder note for the last slide']);
    expect(slides[0]?.cues).toEqual([
      expect.objectContaining({
        kind: 'audio',
        label: 'Placeholder song',
        volume: 0.8,
        loop: true,
        acrossSlides: 999,
      }),
    ]);
    expect(slides[0]?.slide.elements.map((e) => e.kind)).toEqual(['image', 'video']);
    expect(slides[0]?.slide.elements[1]?.frame).toEqual({ x: 480, y: 270, width: 960, height: 540 });
    expect(doc?.loop).toBe(true);
  });

  it('brings each slide in by Keynote’s own transition, the closest Drashti draws, and says so', async () => {
    const { item, doc } = await importKey(
      {
        // Keynote keeps a transition on the slide it leaves: a skipped slide's never plays.
        slides: [
          { transition: { effect: 'apple:dissolve', duration: 1 } },
          { transition: { effect: 'apple:push', duration: 0.8, direction: 11 } },
          { skipped: true, transition: { effect: 'apple:wipe', duration: 1 } },
          { transition: { effect: 'apple:dissolve', duration: 1, automatic: true, delay: 3 } },
        ],
      },
      3,
    );
    const slides = doc?.groups.flatMap((g) => g.slides) ?? [];
    expect(slides.map((s) => s.slide.deck?.transition ?? null)).toEqual([
      null,
      {
        name: 'dissolve',
        durationMs: 1000,
        nativeTransition: { kind: 'dissolve', deckEffect: 'dissolve', durationMs: 1000 },
      },
      {
        name: 'push',
        durationMs: 800,
        nativeTransition: { kind: 'slide', deckEffect: 'push', durationMs: 800, direction: 'right' },
      },
    ]);
    expect(slides.map((s) => s.autoAdvanceMs)).toEqual([null, null, 3000]);
    expect(item?.issues.filter((i) => i.code === 'key-transitions').map((i) => i.message)).toEqual([
      '2 slides come in by the closest transitions Drashti draws to Keynote’s own.',
    ]);
  });

  it('plays the first song of a soundtrack whose songs could not be joined, and says so', async () => {
    const { item, doc } = await importKey(
      {
        soundtrack: { files: ['Placeholder one-9010.m4a', 'Placeholder two-9011.m4a'], mode: 1 },
        slides: [{}, {}],
        data: { 'Placeholder one-9010.m4a': sound, 'Placeholder two-9011.m4a': sound },
      },
      2,
    );
    const first = doc?.groups.flatMap((g) => g.slides)[0];
    expect(first?.cues).toEqual([
      expect.objectContaining({ kind: 'audio', label: 'Placeholder one', loop: true, acrossSlides: 999 }),
    ]);
    expect(item?.issues.filter((i) => i.code === 'key-soundtrack-first-song').map((i) => i.message)).toEqual([
      'The soundtrack’s 2 songs could not be joined into one, so only its first plays across the slides. Add the others to the first slide’s sounds in the editor.',
    ]);
  });

  it('plays a slide’s builds click by click, as Quick Look draws copies of the file, after its transition', async () => {
    const { item, doc } = await importKey(
      {
        slides: [
          { transition: { effect: 'apple:dissolve', duration: 1 } },
          {
            shapes: 2,
            builds: [
              { shape: 0, type: 'BuildIn', effect: 'apple:dissolve', duration: 1 },
              { shape: 1, type: 'BuildIn', effect: 'apple:appear', duration: 0.5 },
            ],
          },
        ],
      },
      'as-drawn',
    );
    const built = doc?.groups.flatMap((g) => g.slides)[1]?.slide;
    expect(built?.elements.map((e) => e.kind)).toEqual(['image', 'image', 'image']);
    expect(built?.deck?.transition?.name).toBe('dissolve');
    expect(built?.deck?.motion?.effects.map((e) => [e.step, e.kind, e.durationMs])).toEqual([
      [1, 'fade', 1000],
      [2, 'appear', 500],
    ]);
    // Each click's effect still finds its picture once stored.
    expect(built?.deck?.motion?.effects.map((e) => e.shapeId)).toEqual(
      built?.elements.slice(1).map((e) => e.sourceShapeId),
    );
    expect(item?.issues.filter((i) => i.code.startsWith('key-builds')).map((i) => i.message)).toEqual([
      'One slide plays its builds click by click, each as Keynote draws it.',
    ]);
  });

  it('plays a soundtrack set to Play Once across the deck once, and none that is Off', async () => {
    const once = await importKey(
      {
        soundtrack: { files: ['Placeholder song-9010.m4a'], mode: 0 },
        slides: [{}, {}],
        data: { 'Placeholder song-9010.m4a': sound },
      },
      2,
    );
    const first = once.doc?.groups.flatMap((g) => g.slides)[0];
    expect(first?.cues).toEqual([
      expect.objectContaining({ kind: 'audio', loop: false, volume: 1, acrossSlides: 999 }),
    ]);
    const off = await importKey(
      {
        soundtrack: { files: ['Placeholder song-9010.m4a'], mode: 2 },
        slides: [{}, {}],
        data: { 'Placeholder song-9010.m4a': sound },
      },
      2,
    );
    expect(off.doc?.groups.flatMap((g) => g.slides).flatMap((s) => s.cues)).toEqual([]);
  });
});

const clipMovie = { file: 'Placeholder clip-9001.mov', x: 480, y: 270, w: 960, h: 540 };
const playMovie = { movie: 0, type: 'BuildIn', effect: 'apple:movie-start', duration: 0 };
const clipData = { 'Placeholder clip-9001.mov': sound };

function required<T>(value: T | null | undefined): T {
  assert.ok(value !== undefined && value !== null, 'Expected saved playback data.');
  return value;
}

function savedRows(doc: Awaited<ReturnType<typeof importKey>>['doc']) {
  return required(doc).groups.flatMap((group) => group.slides);
}

/** The engine's layer, built from the saved presentation rather than the reader's groups. */
function liveLayer(slide: SlideLayer['slide']): SlideLayer {
  const shown = deckShow(required(slide.deck), 'jump', false, undefined, 10_000);
  return {
    presentationId: 'placeholder-deck',
    slideIndex: 0,
    slide,
    notes: '',
    shownAt: 10_000,
    step: shown.step,
    stepAt: shown.startsAt ?? 10_000,
    seeks: shown.seeks,
  };
}

describe('a .key’s saved media playback', () => {
  it('keeps a Start Movie-only click and the player waits, plays, then waits again on Back', async () => {
    const { doc } = await importKey(
      {
        slides: [
          { movies: [{ ...clipMovie, start: 1.5, end: 9, loop: 1, volume: 0.5 }], builds: [playMovie] },
        ],
        data: clipData,
      },
      'as-drawn',
    );
    const slide = required(savedRows(doc)[0]).slide;
    expect(stepCount(slide.deck)).toBe(2);
    const media = slide.deck?.media[0];
    expect(media).toMatchObject({
      kind: 'video',
      start: { step: 1, offsetMs: 0 },
      clip: { startMs: 1500, endMs: 9000 },
      loop: true,
      volume: 0.5,
    });
    expect(slide.elements.find((e): e is MediaElement => e.kind === 'video')?.mediaId).toBe(media?.mediaId);
    const waiting = liveLayer(slide);
    expect(waiting.seeks?.[required(media).mediaId]).toMatchObject({
      toMs: 1500,
      paused: true,
      waiting: true,
    });
    const playing = required(stepForward(waiting, 12_000));
    expect(playing.seeks?.[required(media).mediaId]).toEqual({ at: 12_000, toMs: 1500 });
    expect(stepBack(playing, 13_000)?.seeks?.[required(media).mediaId]).toMatchObject({
      paused: true,
      waiting: true,
    });
  });

  it('saves an automatic movie with its slide, without adding a click or playing it twice', async () => {
    const { doc } = await importKey(
      { slides: [{ movies: [{ ...clipMovie, autoPlay: true }] }], data: clipData },
      'as-drawn',
    );
    const slide = required(savedRows(doc)[0]).slide;
    expect(slide.deck?.media).toHaveLength(1);
    const media = required(required(slide.deck).media[0]);
    expect(media.start).toEqual({ step: 0, offsetMs: 0 });
    expect(stepCount(slide.deck)).toBe(1);
    expect(slide.elements.filter((e) => e.kind === 'video')).toHaveLength(1);
    expect(liveLayer(slide).seeks?.[media.mediaId]).toEqual({ at: 10_000, toMs: 0 });
  });

  it.each([false, true])('saves a click sound at its own step (across slides: %s)', async (acrossSlides) => {
    const { item, doc } = await importKey(
      {
        slides: [
          {
            movies: [{ ...clipMovie, audio: true, acrossSlides }],
            builds: [{ ...playMovie, effect: 'apple:audio-start' }],
          },
          {},
        ],
        data: clipData,
      },
      'as-drawn',
    );
    const row = required(savedRows(doc)[0]);
    const media = row.slide.deck?.media[0];
    expect(media).toMatchObject({ kind: 'audio', start: { step: 1, offsetMs: 0 } });
    expect(stepCount(row.slide.deck)).toBe(2);
    expect(row.cues).toEqual([]);
    expect(item?.issues.some((issue) => issue.code === 'deck-sounds-left')).toBe(false);
    if (acrossSlides) {
      const start = required(startsAt(row.slide.deck, 1));
      expect(start).toMatchObject({ mediaId: required(media).mediaId, slides: 999, offsetMs: 0 });
      const audio = required(
        acrossLayer(start, { presentationId: 'placeholder-deck', slideIndex: 0 }, 12_000, null, {}),
      );
      expect(
        playsOn(required(audio.across), {
          presentationId: 'placeholder-deck',
          slideIndex: 1,
          slideCount: 2,
          arrangementId: null,
          playlist: null,
        }),
      ).toBe(true);
      expect(
        acrossLayer(start, { presentationId: 'placeholder-deck', slideIndex: 1 }, 15_000, audio, {}),
      ).toBeNull();
    } else {
      expect(liveLayer(row.slide).seeks?.[required(media).mediaId]).toMatchObject({ waiting: true });
      expect(stepForward(liveLayer(row.slide), 12_000)?.seeks?.[required(media).mediaId]).toEqual({
        at: 12_000,
        toMs: 0,
      });
    }
  });

  it('keeps click four for a movie beside drawn builds and a transition', async () => {
    const { doc } = await importKey(
      {
        slides: [
          { transition: { effect: 'apple:dissolve', duration: 1 } },
          {
            shapes: 1,
            movies: [clipMovie],
            builds: [
              { shape: 0, chunks: 3, type: 'BuildIn', effect: 'apple:dissolve', duration: 0.5 },
              playMovie,
            ],
          },
        ],
        data: clipData,
      },
      'as-drawn',
    );
    const slide = required(savedRows(doc)[1]).slide;
    const media = slide.deck?.media[0];
    expect(media?.start).toEqual({ step: 4, offsetMs: 0 });
    expect(stepCount(slide.deck)).toBe(5);
    expect(slide.deck?.transition?.name).toBe('dissolve');
    expect(slide.deck?.motion?.effects).toHaveLength(1);
    let layer = liveLayer(slide);
    for (let click = 1; click <= 4; click++) {
      layer = required(stepForward(layer, 10_000 + click * 1000));
      expect(layer.seeks?.[required(media).mediaId]?.waiting === true).toBe(click < 4);
    }
    expect(layer.seeks?.[required(media).mediaId]?.at).toBe(14_000);
  });

  it('keeps the delay within an automatic group rather than starting with the earlier build', async () => {
    const { doc } = await importKey(
      {
        slides: [
          {
            shapes: 1,
            movies: [clipMovie],
            builds: [
              { shape: 0, type: 'BuildIn', effect: 'apple:dissolve', duration: 1 },
              { ...playMovie, automatic: true, delay: 0.25 },
            ],
          },
        ],
        data: clipData,
      },
      'as-drawn',
    );
    const slide = required(savedRows(doc)[0]).slide;
    const media = slide.deck?.media[0];
    expect(media?.start).toEqual({ step: 1, offsetMs: 1250 });
    expect(stepForward(liveLayer(slide), 12_000)?.seeks?.[required(media).mediaId]).toEqual({
      at: 13_250,
      toMs: 0,
    });
  });

  it('saves self-playing media at the automatic build delay with no click needed', async () => {
    const { doc } = await importKey(
      {
        selfPlaying: 5,
        buildDelay: 2,
        slides: [{ movies: [clipMovie], builds: [playMovie] }],
        data: clipData,
      },
      'as-drawn',
    );
    const slide = required(savedRows(doc)[0]).slide;
    expect(slide.deck?.media[0]?.start).toEqual({ step: 0, offsetMs: 2000 });
    expect(stepCount(slide.deck)).toBe(1);
    expect(liveLayer(slide).seeks?.[required(required(slide.deck).media[0]).mediaId]).toEqual({
      at: 12_000,
      toMs: 0,
    });
  });

  it('keeps the soundtrack cue while an automatic movie and across-slide sound retain their own timing', async () => {
    const { item, doc } = await importKey(
      {
        soundtrack: { files: ['Placeholder song-9010.m4a'], mode: 1, volume: 0.6 },
        slides: [
          {
            movies: [
              { ...clipMovie, autoPlay: true },
              {
                file: 'Placeholder sound-9002.m4a',
                audio: true,
                x: 0,
                y: 0,
                w: 10,
                h: 10,
                autoPlay: true,
                acrossSlides: true,
              },
            ],
          },
          {},
        ],
        data: { ...clipData, 'Placeholder sound-9002.m4a': sound, 'Placeholder song-9010.m4a': sound },
      },
      'as-drawn',
    );
    const row = required(savedRows(doc)[0]);
    expect(row.cues).toEqual([
      expect.objectContaining({
        kind: 'audio',
        label: 'Placeholder song',
        loop: true,
        volume: 0.6,
        acrossSlides: 999,
      }),
    ]);
    expect(row.slide.deck?.media.map((m) => [m.kind, m.start, m.acrossSlides])).toEqual([
      ['video', { step: 0, offsetMs: 0 }, undefined],
      ['audio', { step: 0, offsetMs: 0 }, 999],
    ]);
    expect(item?.issues.some((issue) => issue.code === 'deck-sounds-left')).toBe(false);
  });
});

it('reports a Keynote movie left out when preview pages do not match the shown slides', async () => {
  const { item, doc } = await importKey({ slides: [{ movies: [clipMovie] }, {}], data: clipData }, 3);
  expect(doc?.groups.flatMap((g) => g.slides)).toHaveLength(3);
  expect(item?.issues.find((issue) => issue.code === 'deck-media-unmatched')?.message).toContain(
    'Its video or sound was left out',
  );
});

it.each([0, 0.25])(
  'treats Keynote media start actions as instantaneous, preserving explicit delay %s',
  async (delay) => {
    const { doc } = await importKey(
      {
        slides: [
          {
            movies: [
              clipMovie,
              {
                file: 'Placeholder sound-9002.m4a',
                audio: true,
                acrossSlides: true,
                x: 0,
                y: 0,
                w: 10,
                h: 10,
              },
            ],
            builds: [
              { ...playMovie, automatic: true, duration: 0.5 },
              {
                movie: 1,
                type: 'BuildIn',
                effect: 'apple:audio-start',
                automatic: true,
                duration: 0.5,
                delay,
              },
            ],
          },
        ],
        data: { ...clipData, 'Placeholder sound-9002.m4a': Buffer.from('placeholder audio') },
      },
      'as-drawn',
    );
    const row = required(savedRows(doc)[0]);
    expect(row.slide.deck?.media.map((media) => media.start)).toEqual([
      { step: 0, offsetMs: 0 },
      { step: 0, offsetMs: delay * 1000 },
    ]);
    expect(row.slide.deck?.motion?.stepsMs).toEqual([delay * 1000]);
    expect(startsAt(row.slide.deck, 0)?.offsetMs).toBe(delay * 1000);
  },
);
