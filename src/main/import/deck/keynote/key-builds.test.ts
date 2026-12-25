import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PicturesResult } from '../../../../shared/slides/pictures';
import { picturesPresentation } from '../../pictures/pictures';
import { makeTestKey, type KeySpec } from '../../testing/make-key';
import { iwaBytes, iwaObjects, protoRefs, readProto } from './iwa';
import { keynoteBuildEffect, keyStages, stageParts, withKeyBuilds } from './key-builds';
import { keyDeckOf, readKeyDeck, readKeyParts } from './key-deck';

/*
 * alpha.28 (#8): a Keynote slide's builds, click by click, as Quick Look draws copies of the file, each with the
 * objects not yet built (or built away) left off the slide and every other slide skipped. Keynote never opens; the
 * decks are tiny placeholders written as Keynote writes one (testing/make-key.ts), and Quick Look's stand-in reads each
 * copy back to say what it would draw.
 */

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

function folder(): string {
  const root = mkdtempSync(join(tmpdir(), 'drashti-key-builds-'));
  roots.push(root);
  return root;
}

function keyFile(spec: KeySpec): string {
  const file = join(folder(), 'Placeholder deck.key');
  writeFileSync(file, makeTestKey(spec));
  return file;
}

/** Slide 2: object A comes in at the first click, B follows by itself half a second after, A goes at the second. */
const builtSlide: KeySpec['slides'][number] = {
  shapes: 2,
  builds: [
    { shape: 0, type: 'BuildIn', effect: 'apple:dissolve', duration: 1 },
    { shape: 1, type: 'BuildIn', effect: 'apple:appear', automatic: true, delay: 0.5, duration: 0.5 },
    { shape: 0, type: 'BuildOut', effect: 'apple:dissolve', duration: 0.75 },
  ],
};

/** The objects slide 2's lists keep in a copy (its owned objects, its drawing order). */
function listsOf(parts: ReadonlyMap<string, Buffer>, slide: number): { owned: number[]; order: number[] } {
  const part = parts.get('Index/Slide-2.iwa') ?? Buffer.alloc(0);
  const object = iwaObjects(iwaBytes(part)).find((o) => o.id === slide);
  const message = readProto(object?.message ?? Buffer.alloc(0));
  return { owned: protoRefs(message, 7), order: protoRefs(message, 42) };
}

/** Quick Look's stand-in: a picture per slide the copy shows, and what it saw of slide 2's objects. */
function quickLook(slide2: () => number) {
  const seen: { shown: number[]; owned: number[] }[] = [];
  const look = vi.fn(async (file: string, outDir: string): Promise<PicturesResult> => {
    const parts = await readKeyParts(file);
    const shown = keyDeckOf(parts).slides.flatMap((s, i) => (s.hidden ? [] : [i]));
    seen.push({ shown, owned: listsOf(parts, slide2()).owned });
    mkdirSync(outDir, { recursive: true });
    const pages = shown.map((index, n) => {
      const picture = join(outDir, `slide-${String(n + 1)}.png`);
      writeFileSync(picture, `placeholder picture of slide ${String(index + 1)} in ${basename(file)}`);
      return { index: n, file: picture, notes: '' };
    });
    return { ok: true, width: 1920, height: 1080, pages, total: pages.length, failed: [] };
  });
  return { look, seen };
}

/** The deck's slides as Quick Look's pictures, one per shown slide, as the import makes them. */
function picturesFor(count: number) {
  const dir = folder();
  return picturesPresentation(
    'Placeholder deck.key',
    {
      width: 1920,
      height: 1080,
      pages: Array.from({ length: count }, (_, index) => ({
        index,
        file: join(dir, `page-${String(index + 1)}.png`),
        notes: '',
      })),
    },
    null,
  );
}

describe('a Keynote slide’s builds, click by click', () => {
  it('reads each chunk’s object, step and times, and the pictures its builds need', async () => {
    const deck = await readKeyDeck(keyFile({ slides: [{}, builtSlide, { skipped: true }] }));
    expect(deck.builds[0]).toBeNull();
    expect(deck.builds[2]).toBeNull();
    const builds = deck.builds[1];
    const [a, b] = builds?.chunks.map((c) => c.drawable) ?? [];
    expect(a).toEqual(expect.any(Number));
    expect(b).toEqual(expect.any(Number));
    expect(a).not.toBe(b);
    expect(
      builds?.chunks.map((c) => [c.drawable, c.step, c.delayMs, c.durationMs, c.out, c.bullets]),
    ).toEqual([
      [a, 1, 0, 1000, false, false],
      [b, 1, 1500, 500, false, false],
      [a, 2, 0, 750, true, false],
    ]);
    expect(builds ? keyStages(builds) : null).toEqual([
      { chunk: -1, hidden: [a, b] },
      { chunk: 0, hidden: [b] },
      { chunk: 1, hidden: [] },
      { chunk: 2, hidden: [a] },
    ]);
  });

  it('brings a By Bullet build’s whole object at its first click, keeping its other clicks, and needs no pictures for a Start Movie', async () => {
    const deck = await readKeyDeck(
      keyFile({
        slides: [
          {
            shapes: 1,
            builds: [{ shape: 0, type: 'BuildIn', effect: 'apple:dissolve', duration: 0.5, chunks: 3 }],
          },
          {
            movies: [{ file: 'Placeholder clip-9001.mov', x: 0, y: 0, w: 960, h: 540 }],
            // Keynote 16 saves "Start movie on click" as a Build In named Start Movie.
            builds: [{ movie: 0, type: 'BuildIn', effect: 'apple:movie-start', duration: 0.5 }],
          },
        ],
      }),
    );
    const bullets = deck.builds[0];
    const a = bullets?.chunks[0]?.drawable;
    expect(bullets?.chunks.map((c) => [c.step, c.bullets])).toEqual([
      [1, true],
      [2, true],
      [3, true],
    ]);
    expect(bullets ? keyStages(bullets) : null).toEqual([
      { chunk: -1, hidden: [a] },
      { chunk: 0, hidden: [] },
    ]);
    expect(deck.builds[1]?.chunks.map((c) => c.drawable)).toEqual([null]);
    expect(deck.builds[1] ? keyStages(deck.builds[1]) : null).toEqual([]);
  });

  it('plays Dissolve and Appear as they are, and any other build by a dissolve', () => {
    expect(
      [
        'apple:dissolve',
        'apple:dissolve character',
        'apple:appear',
        'apple:disappear',
        '',
        'apple:move in',
        'apple:pop',
      ].map(keynoteBuildEffect),
    ).toEqual([
      { kind: 'fade', exact: true },
      { kind: 'fade', exact: true },
      { kind: 'appear', exact: true },
      { kind: 'appear', exact: true },
      { kind: 'appear', exact: true },
      { kind: 'fade', exact: false },
      { kind: 'fade', exact: false },
    ]);
  });

  it('writes a copy that shows only the slides asked for, each without its hidden objects', async () => {
    const parts = await readKeyParts(keyFile({ slides: [{}, builtSlide, { skipped: true }] }));
    const deck = keyDeckOf(parts);
    const builds = deck.builds[1];
    const [a, b] = builds?.chunks.map((c) => c.drawable ?? -1) ?? [];
    const node = deck.nodes[1] ?? -1;
    const changed = stageParts(
      parts,
      deck.nodes,
      new Map([[node, { slide: builds?.slide ?? -1, hidden: new Set([a ?? -1]) }]]),
    );
    expect([...changed.keys()].sort()).toEqual(['Index/Document.iwa', 'Index/Slide-2.iwa']);
    const copy = keyDeckOf(new Map([...parts, ...changed]));
    expect(copy.slides.map((s) => s.hidden)).toEqual([true, false, true]);
    expect(listsOf(changed, builds?.slide ?? -1)).toEqual({ owned: [b], order: [b] });
    // Everything else of the slide as it was: its builds still name both objects.
    expect(copy.builds[1]).toEqual(builds);
    expect(copy.nodes).toEqual(deck.nodes);
  });

  it('puts each click’s picture over the one before with the build’s effect, as a deck’s slide plays its effects', async () => {
    const file = keyFile({
      slides: [{}, builtSlide, { transition: { effect: 'apple:dissolve', duration: 1 } }],
    });
    const deck = await readKeyDeck(file);
    const [a, b] = deck.builds[1]?.chunks.map((c) => c.drawable) ?? [];
    const [s1, s2, s3] = deck.builds[1]?.chunks.map((c) => String(c.build)) ?? [];
    const { look, seen } = quickLook(() => deck.builds[1]?.slide ?? -1);
    const parsed = picturesFor(3);
    const pages = parsed.media.map((m) => m.originalPath);
    const dir = join(folder(), 'key-builds');
    const issues = await withKeyBuilds(parsed, deck, file, (place) => place, look, dir);

    // One copy per picture, each showing slide 2 alone: before its builds, then after each.
    expect(seen).toEqual([
      { shown: [1], owned: [] },
      { shown: [1], owned: [a] },
      { shown: [1], owned: [a, b] },
      { shown: [1], owned: [b] },
    ]);
    const [first, second, third] = parsed.groups[0]?.slides ?? [];
    expect(second?.elements.map((e) => e.id)).toEqual([
      'picture',
      'key-build-1',
      'key-build-2',
      'key-build-3',
    ]);
    const shown = second?.elements.map((e) =>
      e.kind === 'image' ? parsed.media[Number(e.mediaId.slice('media-ref:'.length))]?.originalPath : null,
    );
    expect(shown).toEqual([0, 1, 2, 3].map((k) => join(dir, `stage-${String(k)}`, 'slide-1.png')));
    // Each click's picture is targeted as a deck's shape is: by its build's own object.
    expect(second?.elements.slice(1).map((e) => e.sourceShapeId)).toEqual([s1, s2, s3]);
    expect(second?.deck).toEqual({
      steps: [],
      media: [],
      motion: {
        effects: [
          { shapeId: s1, step: 1, phase: 'in', kind: 'fade', delayMs: 0, durationMs: 1000 },
          { shapeId: s2, step: 1, phase: 'in', kind: 'appear', delayMs: 1500, durationMs: 500 },
          { shapeId: s3, step: 2, phase: 'in', kind: 'fade', delayMs: 0, durationMs: 750 },
        ],
        stepsMs: [0, 2000, 750],
        approximate: false,
      },
    });
    // The other slides as they came in; the page pictures of slides 1 and 3 kept.
    expect([first, third].map((s) => [s?.elements.length, s?.deck])).toEqual([
      [1, undefined],
      [1, undefined],
    ]);
    expect([parsed.media[0]?.originalPath, parsed.media[2]?.originalPath]).toEqual([pages[0], pages[2]]);
    expect(issues).toEqual([
      {
        severity: 'info',
        code: 'key-builds',
        message: 'One slide plays its builds click by click, each as Keynote draws it.',
        fix: null,
      },
    ]);
    // Each copy is gone once drawn.
    expect(readdirSync(dir).filter((name) => name.endsWith('.key'))).toEqual([]);
  });

  it('keeps a slide’s transition with its builds, and says which slides play the closest effects', async () => {
    const file = keyFile({
      slides: [
        {
          shapes: 1,
          builds: [{ shape: 0, type: 'BuildIn', effect: 'apple:move in', duration: 0.5 }],
        },
      ],
    });
    const deck = await readKeyDeck(file);
    const { look } = quickLook(() => -1);
    const parsed = picturesFor(1);
    const slide = parsed.groups[0]?.slides[0];
    const transition = {
      name: 'dissolve',
      durationMs: 1000,
      nativeTransition: { kind: 'dissolve' as const, deckEffect: 'dissolve' as const, durationMs: 1000 },
    };
    if (slide)
      slide.deck = {
        steps: [],
        media: [],
        motion: { effects: [], stepsMs: [0], approximate: false },
        transition,
      };
    const issues = await withKeyBuilds(parsed, deck, file, (place) => place, look, join(folder(), 'b'));
    expect(slide?.deck?.transition).toEqual(transition);
    expect(slide?.deck?.motion).toEqual({
      effects: [
        {
          shapeId: String(deck.builds[0]?.chunks[0]?.build),
          step: 1,
          phase: 'in',
          kind: 'fade',
          delayMs: 0,
          durationMs: 500,
        },
      ],
      stepsMs: [0, 500],
      approximate: true,
    });
    expect(issues.map((i) => [i.severity, i.code, i.message])).toEqual([
      ['info', 'key-builds', 'One slide plays its builds click by click, each as Keynote draws it.'],
      [
        'warning',
        'key-builds-approximated',
        'Slide 1 plays its builds by the closest effects Drashti has. Check its clicks before going live.',
      ],
    ]);
  });

  it('keeps a slide whose clicks Quick Look could not draw as its one picture, and says so', async () => {
    const file = keyFile({ slides: [{}, builtSlide] });
    const deck = await readKeyDeck(file);
    const parsed = picturesFor(2);
    const before = structuredClone(parsed);
    const look = vi.fn((): Promise<PicturesResult> =>
      Promise.resolve({ ok: false, message: 'Placeholder: Quick Look drew nothing' }),
    );
    const issues = await withKeyBuilds(parsed, deck, file, (place) => place, look, join(folder(), 'b'));
    // Its first copy could not be drawn: no more are made for it.
    expect(look).toHaveBeenCalledTimes(1);
    expect(parsed).toEqual(before);
    expect(issues).toEqual([
      {
        severity: 'warning',
        code: 'key-builds-not-drawn',
        message:
          'Slide 2’s builds could not be drawn click by click, so it shows all its objects at once. Check it before going live.',
        fix: null,
      },
    ]);
  });
});
