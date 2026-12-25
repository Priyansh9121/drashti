import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { EngineCommand } from '../../shared/engine/commands';
import type { RenderSlide } from '../../shared/slides/model';
import { sharedRefrainLines } from '../../renderer/src/render/slide/slide-parts';
import { type Db, openDatabase } from '../db/base/database';
import { PresentationRepo } from '../db/library/presentations';
import {
  REFRAIN_29_DECK,
  REFRAIN_29_KIND,
  REFRAIN_29_WORDS,
  refrainSlides29,
  transitionRows29,
} from './perf-animations';
import { startScenario } from './perf-scenarios';
import { ffmpegHere, testFfmpeg } from '../testing/processes/ffmpeg-here';

/*
 * transitions-29's Refrain hold on a placeholder kirtan (the alpha.29 open-items sweep's E025): measured as itself, a
 * refrain held between two of a kirtan's slides, and no longer as its Focus pull fallback. Placeholder words only.
 */

const ffmpeg = testFfmpeg({ linux: true });
let dir = '';
let db: Db | null = null;
afterEach(() => {
  db?.close();
  db = null;
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  dir = '';
});

const asShown = (slides: ReturnType<typeof refrainSlides29>): RenderSlide[] =>
  slides.map((s, i) => ({
    id: `placeholder-${String(i)}`,
    width: 1920,
    height: 1080,
    background: null,
    elements: s.elements,
    kirtan: true,
  }));

describe('transitions-29: Refrain hold on a placeholder kirtan', () => {
  it('is one of the set’s rows, at its catalogue length', () => {
    expect(transitionRows29().find((r) => r.kind === REFRAIN_29_KIND)).toEqual({
      kind: 'refrain-hold',
      tier: 'pro',
      ms: 670,
      row: 'refrain-hold 670 (Pro)',
    });
  });

  it('has three slides, the first put up by a cut and two coming on by Refrain hold, each its own verse and the same refrain in Gujarati and English', () => {
    const slides = refrainSlides29('placeholder-picture', 670);
    expect(slides.map((s) => s.transition)).toEqual([
      { kind: 'cut', durationMs: 0 },
      { kind: 'refrain-hold', durationMs: 670 },
      { kind: 'refrain-hold', durationMs: 670 },
    ]);
    for (const [i, s] of slides.entries()) {
      const words = s.elements.filter((e) => e.kind === 'text');
      expect(words.map((e) => e.lang)).toEqual(['gu', 'en']);
      expect(words.map((e) => e.text)).toEqual([
        `${REFRAIN_29_WORDS.gu.verses[i] ?? ''}\n${REFRAIN_29_WORDS.gu.refrain}`,
        `${REFRAIN_29_WORDS.en.verses[i] ?? ''}\n${REFRAIN_29_WORDS.en.refrain}`,
      ]);
      expect(s.elements.find((e) => e.kind === 'image')).toMatchObject({ mediaId: 'placeholder-picture' });
    }
    expect(new Set(REFRAIN_29_WORDS.gu.verses).size).toBe(3);
    expect(new Set(REFRAIN_29_WORDS.en.verses).size).toBe(3);
  });

  // A refrain shared between two kirtan slides is what makes a screen draw Refrain hold and not its Focus pull
  // (catalogue-motion.test.ts, "holds a refrain only when both kirtan slides share one").
  it('shares its refrain line, in Gujarati and English, from every one of the kirtan’s slides to the next it presses', () => {
    const shown = asShown(refrainSlides29('placeholder-picture', 670));
    // Runs: the first slide to the second, then back and forth between the second and the third.
    for (const [from, to] of [
      [0, 1],
      [1, 2],
      [2, 1],
    ] as const) {
      const shared = sharedRefrainLines(shown[from] ?? null, shown[to] ?? null);
      expect(shared).toEqual([REFRAIN_29_WORDS.gu.refrain, REFRAIN_29_WORDS.en.refrain]);
    }
    // As before the kirtan, slides that are not a kirtan's share none, so their screens draw Focus pull.
    const plain = shown.map((s) => ({ ...s, kirtan: false }));
    expect(sharedRefrainLines(plain[1] ?? null, plain[2] ?? null)).toEqual([]);
  });

  describe.skipIf(!ffmpegHere(ffmpeg))('set up on a library, with FFmpeg', () => {
    it('makes the placeholder kirtan, every slide of it a kirtan’s, over the set’s picture background', () => {
      dir = mkdtempSync(join(tmpdir(), 'drashti-perf-transitions-29-refrain-'));
      db = openDatabase(':memory:');
      const sent: EngineCommand[] = [];
      startScenario('transitions-29', {
        db,
        mediaDir: dir,
        ffmpeg,
        engine: {
          dispatch: (command: EngineCommand) => {
            sent.push(command);
            return { ok: true as const, changed: true, rev: sent.length };
          },
        },
        outputs: () => [],
      });
      const repo = new PresentationRepo(db);
      const made = repo.list().find((p) => p.name === REFRAIN_29_DECK);
      const doc = repo.get(made?.id ?? '');
      expect(doc?.kirtan).toMatchObject({ category: 'Kirtan' });
      const slides = doc?.groups.flatMap((g) => g.slides) ?? [];
      expect(slides.map((s) => s.transition)).toEqual([
        { kind: 'cut', durationMs: 0 },
        { kind: 'refrain-hold', durationMs: 670 },
        { kind: 'refrain-hold', durationMs: 670 },
      ]);
      expect(slides.every((s) => s.slide.kirtan === true)).toBe(true);
      const background = sent[0]?.type === 'setBackground' ? sent[0].background : null;
      const picture = slides[0]?.slide.elements.find((e) => e.kind === 'image');
      expect(background).toMatchObject({ kind: 'media' });
      expect(picture && 'mediaId' in picture ? picture.mediaId : '').not.toBe('');
    });
  });
});
