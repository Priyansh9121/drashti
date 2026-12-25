import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { iwaObjectBytes, iwaPart, makeTestKey, pb, type KeySpec } from '../../testing/make-key';
import { makeZip } from '../../testing/zip-writer';
import { KeyReadError, readKeyDeck } from './key-deck';

/*
 * alpha.28 (#8): a Keynote file read by Drashti itself, Keynote never opened. Every deck here is a tiny placeholder
 * written as Keynote writes one (testing/make-key.ts); the field numbers are Keynote 14.5's own.
 */

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

async function read(spec: KeySpec | Buffer) {
  const root = mkdtempSync(join(tmpdir(), 'drashti-key-deck-'));
  roots.push(root);
  const file = join(root, 'Placeholder deck.key');
  writeFileSync(file, Buffer.isBuffer(spec) ? spec : makeTestKey(spec));
  return readKeyDeck(file);
}

const placeholder = Buffer.from('placeholder');

describe('a Keynote file’s slides, read by Drashti itself', () => {
  it('reads the slides in the show’s order, which are skipped, and their presenter notes', async () => {
    for (const rootChildren of [false, true]) {
      const deck = await read({
        rootChildren,
        slides: [
          { notes: 'Placeholder first note Second line￼' },
          { skipped: true, notes: 'Placeholder skipped note' },
          {},
        ],
      });
      expect(deck.slides.map((s) => [s.hidden, s.notes, s.animated])).toEqual([
        [false, 'Placeholder first note\nSecond line', false],
        [true, 'Placeholder skipped note', false],
        [false, '', false],
      ]);
      expect(deck.size).toEqual({ cx: 1920 * 12_700, cy: 1080 * 12_700 });
    }
  });

  it('brings each slide in by the transition Keynote keeps on the slide before it, as Drashti’s closest one', async () => {
    // Keynote keeps a slide's transition on the slide it leaves; each slide keeps its own "after N s".
    const deck = await read({
      slides: [
        { transition: { effect: 'apple:dissolve', duration: 1 } },
        { transition: { effect: 'apple:push', duration: 0.8 } },
        { transition: { effect: 'apple:move in', duration: 0.5, direction: 13, automatic: true, delay: 2 } },
        { transition: { effect: 'apple:reveal', duration: 0.5, direction: 11 } },
        { transition: { effect: 'apple:wipe', duration: 0.5, direction: 14 } },
        { transition: { effect: 'com.apple.iWork.Keynote.BLTFadeThruColor', duration: 1.5 } },
        { transition: { effect: 'apple:ca-cube', duration: 1 } },
        {},
      ],
    });
    const t = deck.slides.map((s) => s.deck?.transition ?? null);
    expect(t[0]).toBeNull();
    expect(t[1]).toEqual({
      name: 'dissolve',
      durationMs: 1000,
      sound: null,
      advanceMs: null,
      native: {
        transition: { kind: 'dissolve', deckEffect: 'dissolve', durationMs: 1000 },
        approximate: true,
      },
    });
    expect(t.slice(2).map((x) => [x?.name, x?.native?.transition, x?.advanceMs])).toEqual([
      ['push', { kind: 'slide', deckEffect: 'push', durationMs: 800, direction: 'left' }, 2000],
      ['move in', { kind: 'slide', deckEffect: 'cover', durationMs: 500, direction: 'down' }, null],
      ['reveal', { kind: 'slide', deckEffect: 'uncover', durationMs: 500, direction: 'right' }, null],
      ['wipe', { kind: 'wipe', deckEffect: 'wipe', durationMs: 500, direction: 'up' }, null],
      ['BLTFadeThruColor', { kind: 'fade-black', deckEffect: 'fade-black', durationMs: 1500 }, null],
      ['ca-cube', { kind: 'dissolve', deckEffect: 'dissolve', durationMs: 1000 }, null],
    ]);
  });

  it('skips a skipped slide’s transition, brings the first slide in by the last’s only in a Loop slideshow', async () => {
    // As the owner's Keynote 16 saves them (11 Dec): Move In is `apple:slide`, and a default direction is left out,
    // right to left for a moving transition and left to right ("From Left") for a Wipe.
    const slides = [
      { transition: { effect: 'apple:wipe', duration: 1 } },
      { skipped: true, transition: { effect: 'apple:reveal', duration: 1 } },
      { transition: { effect: 'apple:push', duration: 1 } },
      { transition: { effect: 'apple:slide', duration: 1 } },
    ];
    const looped = await read({ loop: true, slides });
    expect(
      looped.slides.map((s) => [s.deck?.transition?.name, s.deck?.transition?.native?.transition]),
    ).toEqual([
      ['move in', { kind: 'slide', deckEffect: 'cover', durationMs: 1000, direction: 'left' }],
      ['wipe', { kind: 'wipe', deckEffect: 'wipe', durationMs: 1000, direction: 'right' }],
      ['wipe', { kind: 'wipe', deckEffect: 'wipe', durationMs: 1000, direction: 'right' }],
      ['push', { kind: 'slide', deckEffect: 'push', durationMs: 1000, direction: 'left' }],
    ]);
    const once = await read({ slides });
    expect(once.slides.map((s) => s.deck?.transition?.name ?? null)).toEqual([null, 'wipe', 'wipe', 'push']);
  });

  it('plays a self-playing show’s builds by themselves, each click its build delay after the one before', async () => {
    const built = {
      shapes: 2,
      builds: [
        { shape: 0, type: 'BuildIn', effect: 'apple:dissolve', duration: 1 },
        { shape: 1, type: 'BuildIn', effect: 'apple:appear', duration: 0.5, automatic: true, delay: 0.25 },
      ],
    };
    const deck = await read({ selfPlaying: 5, buildDelay: 3, slides: [built] });
    expect(deck.slides[0]?.deck?.groups.map((g) => [g.byClick, g.lengthMs])).toEqual([[false, 4750]]);
    expect(deck.builds[0]?.chunks.map((c) => [c.step, c.delayMs])).toEqual([
      [0, 3000],
      [0, 4250],
    ]);
    // Keynote's own build delay when the show leaves it out, and none in a show that waits for clicks.
    const own = await read({ selfPlaying: 5, slides: [built] });
    expect(own.builds[0]?.chunks.map((c) => [c.step, c.delayMs])).toEqual([
      [0, 2000],
      [0, 3250],
    ]);
    const clicked = await read({ slides: [built] });
    expect(clicked.builds[0]?.chunks.map((c) => [c.step, c.delayMs])).toEqual([
      [1, 0],
      [1, 1250],
    ]);
  });

  it('reads its videos and sounds: file, place, poster, loop, volume, trims and how each starts', async () => {
    const deck = await read({
      slides: [
        {
          movies: [
            {
              file: 'Placeholder clip-9001.mov',
              x: 480,
              y: 270,
              w: 960,
              h: 540,
              autoPlay: true,
              loop: 1,
              volume: 0.5,
              start: 1.5,
              end: 9,
              poster: 'Placeholder poster-9002.jpg',
            },
            { file: 'Placeholder chime-9003.m4a', audio: true, x: 0, y: 0, w: 96, h: 96 },
            {
              file: 'Placeholder song-9004.mp3',
              audio: true,
              x: 96,
              y: 108,
              w: 96,
              h: 108,
              autoPlay: true,
              acrossSlides: true,
              inGroupAt: { x: 96, y: 0 },
            },
          ],
        },
      ],
    });
    expect(deck.slides[0]?.deck?.media).toEqual([
      {
        kind: 'video',
        shapeId: expect.stringMatching(/^\d+$/u) as string,
        name: 'Placeholder clip',
        part: 'Data/Placeholder clip-9001.mov',
        link: null,
        box: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 },
        poster: 'Data/Placeholder poster-9002.jpg',
        trim: { startMs: 1500, endMs: 0, endAtMs: 9000 },
        fadeInMs: 0,
        fadeOutMs: 0,
        volume: 0.5,
        muted: false,
        loop: true,
        start: { group: -1, offsetMs: 0 },
        acrossSlides: null,
        hideWhenStopped: false,
        enterGroup: null,
        exitGroup: null,
      },
      expect.objectContaining({
        kind: 'audio',
        name: 'Placeholder chime',
        part: 'Data/Placeholder chime-9003.m4a',
        poster: null,
        trim: null,
        volume: 1,
        loop: false,
        start: { clicked: true },
        acrossSlides: null,
      }),
      expect.objectContaining({
        kind: 'audio',
        name: 'Placeholder song',
        box: { x: 0.1, y: 0.1, w: 0.05, h: 0.1 },
        start: { group: -1, offsetMs: 0 },
        acrossSlides: 999,
      }),
    ]);
  });

  it('makes click groups of its builds, and a video starts where its build brings it in', async () => {
    for (const chunkObjects of [false, true]) {
      const deck = await read({
        slides: [
          {
            chunkObjects,
            movies: [{ file: 'Placeholder clip-9001.mov', x: 0, y: 0, w: 10, h: 10, autoPlay: true }],
            builds: [
              { type: 'BuildIn', effect: 'apple:dissolve', automatic: true, duration: 1 },
              { type: 'BuildIn', effect: 'apple:dissolve', movie: 0, duration: 0.5 },
              {
                type: 'Action',
                effect: 'apple:movie-start',
                movie: 0,
                automatic: true,
                delay: 0.25,
                duration: 0,
              },
              { type: 'BuildOut', effect: 'apple:dissolve', movie: 0, duration: 1 },
            ],
          },
        ],
      });
      const slide = deck.slides[0];
      expect(slide?.animated).toBe(true);
      expect(slide?.deck?.groups).toEqual([
        { byClick: false, lengthMs: 1000, mediaOnly: false, repeatsMs: null, untilClickMs: null },
        { byClick: true, lengthMs: 750, mediaOnly: false, repeatsMs: null, untilClickMs: null },
        { byClick: true, lengthMs: 1000, mediaOnly: false, repeatsMs: null, untilClickMs: null },
      ]);
      expect(slide?.deck?.media[0]).toMatchObject({
        start: { group: 1, offsetMs: 750 },
        enterGroup: 1,
        exitGroup: 2,
      });
    }
  });

  it('puts its soundtrack on the first shown slide, across every slide, looping when set to Loop', async () => {
    const deck = await read({
      soundtrack: { files: ['Placeholder song-9010.m4a', 'Placeholder hymn-9011.mp3'], mode: 1, volume: 0.6 },
      slides: [{ skipped: true }, {}, {}],
    });
    expect(deck.soundtrack).toEqual({
      parts: ['Data/Placeholder song-9010.m4a', 'Data/Placeholder hymn-9011.mp3'],
      loop: true,
      volume: 0.6,
    });
    expect(deck.slides[0]?.deck?.media).toEqual([]);
    expect(deck.slides[1]?.deck?.media).toEqual([
      {
        kind: 'audio',
        shapeId: 'soundtrack',
        name: 'Placeholder song',
        part: 'Data/Placeholder song-9010.m4a',
        link: null,
        box: { x: 0, y: 0, w: 0, h: 0 },
        poster: null,
        trim: null,
        fadeInMs: 0,
        fadeOutMs: 0,
        volume: 0.6,
        muted: false,
        loop: true,
        start: { group: -1, offsetMs: 0 },
        acrossSlides: 999,
        hideWhenStopped: true,
        enterGroup: null,
        exitGroup: null,
      },
    ]);
    const once = await read({ soundtrack: { files: ['Placeholder song-9010.m4a'], mode: 0 }, slides: [{}] });
    expect(once.soundtrack).toEqual({ parts: ['Data/Placeholder song-9010.m4a'], loop: false, volume: 1 });
    expect(once.slides[0]?.deck?.media[0]).toMatchObject({ loop: false, volume: 1, acrossSlides: 999 });
  });

  it('plays no soundtrack that is Off, or that has no file', async () => {
    for (const soundtrack of [
      { files: ['Placeholder song-9010.m4a'], mode: 2 as const },
      { files: [], mode: 1 as const },
    ]) {
      const deck = await read({ soundtrack, slides: [{}] });
      expect(deck.soundtrack).toBeNull();
      expect(deck.slides[0]?.deck?.media).toEqual([]);
    }
  });

  it('reads the show’s Loop slideshow, and a self-playing show’s time on each slide', async () => {
    const deck = await read({
      loop: true,
      selfPlaying: 7,
      slides: [{}, { transition: { effect: 'apple:dissolve', duration: 1 } }],
    });
    expect(deck.show).toEqual({ loop: true, timings: true });
    expect(deck.slides.map((s) => s.deck?.transition?.advanceMs)).toEqual([7000, 7000]);
    expect((await read({ slides: [{}] })).show).toEqual({ loop: false, timings: true });
  });

  it('never names a file outside the Data folder, and leaves out a sound with no file', async () => {
    const deck = await read({
      slides: [
        {
          movies: [
            { file: '../Placeholder outside-9001.mov', x: 0, y: 0, w: 1, h: 1 },
            { file: 'Placeholder ok-9002.mov', x: 0, y: 0, w: 1, h: 1 },
          ],
        },
      ],
    });
    expect(deck.slides[0]?.deck?.media.map((m) => m.part)).toEqual(['Data/Placeholder ok-9002.mov']);
  });

  it('refuses a file with no Keynote document, and one whose document is damaged', async () => {
    await expect(read(makeZip([{ name: 'index.apxl', data: placeholder }]))).rejects.toThrow(KeyReadError);
    await expect(read(makeZip([{ name: 'Index/Document.iwa', data: Buffer.alloc(16) }]))).rejects.toThrow(
      KeyReadError,
    );
    const noShow = iwaPart(iwaObjectBytes([{ id: 1, type: 1, message: pb([[2, pb([[1, 5]])]]) }]));
    await expect(read(makeZip([{ name: 'Index/Document.iwa', data: noShow }]))).rejects.toThrow('no slides');
  });
});
