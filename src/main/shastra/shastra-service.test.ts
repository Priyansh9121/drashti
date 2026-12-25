import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readShastraFile } from '../../shared/library/shastra';
import type { FitTargets } from '../../shared/library/shastra-slides';
import { FIT_EVERYWHERE } from '../../shared/library/shastra-slides';
import { DEFAULT_THEME } from '../../shared/slides/themes';
import { openDatabase } from '../db/base/database';
import { ShastraRepo } from '../db/library/shastra';
import { ShowEngine } from '../engine/show/show-engine';
import { RecordingTransport } from '../engine/show/testing';
import { savedFrom } from '../recovery/live-state';
import { ShastraService, type ShastraServiceDeps } from './shastra-service';

/* Passages as the engine and the slide grid see them (placeholder texts only). */

function setup(media?: ShastraServiceDeps['media']) {
  const repo = new ShastraRepo(openDatabase(':memory:'));
  const read = readShastraFile({
    format: 'drashti-shastra',
    version: 1,
    name: 'Placeholder Granth',
    abbreviation: 'PG',
    items: [1, 2, 3].map((n) => ({
      number: n,
      text: {
        sa: `नमूना श्लोकः ${n}`,
        en:
          n === 3
            ? Array.from({ length: 40 }, (_, i) => `Placeholder sentence ${i + 1}.`).join(' ')
            : `Placeholder ${n}.`,
      },
    })),
  });
  if (!read.ok) throw new Error(read.message);
  repo.load(read.text, { path: null, hash: 'h' }, 'plain');
  let targets: FitTargets = FIT_EVERYWHERE;
  let theme = DEFAULT_THEME;
  const service = new ShastraService({
    repo,
    theme: () => theme,
    targets: () => targets,
    ...(media ? { media } : {}),
  });
  return {
    service,
    setTargets: (t: FitTargets) => {
      targets = t;
    },
    setTheme: (t: typeof DEFAULT_THEME) => {
      theme = t;
    },
  };
}

describe('a start after a crash', () => {
  const lowerThird: FitTargets = { designed: 'none', lowerThirds: [null] };
  const english: FitTargets = { designed: ['en'], lowerThirds: [] };
  /** The third verse's second (or last, -1) piece up, and the show put back by a new run where the screens in use need `then`. */
  const again = (piece: number, then: FitTargets) => {
    const { service, setTargets } = setup();
    setTargets(lowerThird);
    const run = () => new ShowEngine(service, new RecordingTransport(), () => 1000);
    const engine = run();
    const slides = service.order('shastra:pg#1-3')?.slides ?? [];
    const pieces = slides.filter((s) => s.id.startsWith('shastra:pg#1-3#3.'));
    const slideIndex = slides.findIndex((s) => s === pieces.at(piece));
    expect(pieces.length, 'the pieces of the third verse on a lower third').toBeGreaterThan(5);
    engine.dispatch({ type: 'goLive', presentationId: 'shastra:pg#1-3', slideIndex });
    setTargets(then);
    const next = run();
    next.restore(savedFrom(engine.current, 'run'));
    return next.current.layers.slide?.slide.id;
  };

  it('with a verse’s second piece up: the same piece, where the screens need the same', () => {
    expect(again(1, lowerThird)).toBe('shastra:pg#1-3#3.2');
  });

  it('with a piece up that the screens in use no longer need: the same verse, from its first', () => {
    expect(again(-1, english)).toBe('shastra:pg#1-3#3.1');
  });

  it('knows what the screens in use need before it puts the show back', () => {
    const index = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
    const set = index.indexOf('passageTargets = () => fitTargets(');
    expect(set).toBeGreaterThan(0);
    expect(set).toBeLessThan(index.indexOf('engine.restore(saved)'));
  });
});

describe('ShastraService', () => {
  it('gives the engine a passage’s slides, a long item over several', () => {
    const { service } = setup();
    const order = service.order('shastra:pg#1-3');
    expect(order?.arrangementId).toBeNull();
    const ids = order?.slides.map((s) => s.id) ?? [];
    expect(ids.slice(0, 2)).toEqual(['shastra:pg#1-3#1.1', 'shastra:pg#1-3#2.1']);
    expect(ids.length).toBeGreaterThan(3);
    // The same slide objects come back until something changes.
    expect(service.order('shastra:pg#1-3')?.slides[0]?.slide).toBe(order?.slides[0]?.slide);
    expect(service.order('shastra:pg#9')).toBeNull();
    expect(service.order('not-a-passage')).toBeNull();
  });

  it('shows the slide grid a group for each item, named by its reference', () => {
    const { service } = setup();
    const doc = service.doc('shastra:pg#2-3');
    expect(doc).toMatchObject({
      name: 'Placeholder Granth 2–3',
      passage: { reference: 'Placeholder Granth 2–3', key: { text: 'pg', from: 2, to: 3 } },
      kirtan: null,
    });
    expect(doc?.groups.map((g) => g.name)).toEqual(['Placeholder Granth 2', 'Placeholder Granth 3']);
    const third = doc?.groups[1]?.slides ?? [];
    expect(third.length).toBeGreaterThan(1);
    expect(third[0]?.label).toBe(`1 of ${third.length}`);
    // The slide grid's indexes run on through the groups, as the engine's order does.
    expect(doc?.groups.flatMap((g) => g.slides.map((s) => s.index))).toEqual(
      service.order('shastra:pg#2-3')?.slides.map((_, i) => i),
    );
  });

  it('makes the slides again when the theme or the live Look changes', () => {
    const { service, setTargets, setTheme } = setup();
    const before = service.order('shastra:pg#3')?.slides.length ?? 0;
    setTargets({ designed: ['en'], lowerThirds: [] });
    const englishOnly = service.order('shastra:pg#3')?.slides.length ?? 0;
    expect(englishOnly).toBeLessThanOrEqual(before);
    setTargets({ designed: 'none', lowerThirds: [['en']] });
    expect(service.order('shastra:pg#3')?.slides.length ?? 0).toBeGreaterThan(englishOnly);
    setTheme({ ...DEFAULT_THEME, background: { kind: 'color', color: '#203040' } });
    expect(service.order('shastra:pg#3')?.slides[0]?.slide.background).toBe('#203040');
  });

  it('reads its theme’s background file as a slide’s cue does: by its name, missing while it is, and again once it is back (Session 52)', () => {
    let file: { name: string; missing: boolean; unplayable: string | null } | null = {
      name: 'Placeholder backdrop.png',
      missing: true,
      unplayable: null,
    };
    const { service, setTheme } = setup(() => file);
    const background = { kind: 'media', mediaId: 'bg', media: 'image', fit: 'fill', loop: false } as const;
    setTheme({ ...DEFAULT_THEME, background });
    const cues = () => service.order('shastra:pg#1')?.slides[0]?.cues;
    expect(cues()).toEqual([
      {
        kind: 'background',
        label: '',
        name: 'Placeholder backdrop.png',
        missing: true,
        unplayable: null,
        background,
      },
    ]);
    // Found again (Find missing media…, a deletion undone): the passage is made again, its file there.
    file = { ...file, missing: false };
    expect(cues()).toEqual([
      {
        kind: 'background',
        label: '',
        name: 'Placeholder backdrop.png',
        missing: false,
        unplayable: null,
        background,
      },
    ]);
    // An id the library has no item of: no background cue, as a slide's (the background stays as it was).
    file = null;
    expect(cues()).toEqual([]);
  });

  it('resolves a reference to a passage ready to show, or says why not', () => {
    const { service } = setup();
    expect(service.resolve('PG 2-3')).toEqual({
      ok: true,
      passage: {
        passageId: 'shastra:pg#2-3',
        key: { text: 'pg', sections: [], from: 2, to: 3 },
        reference: 'Placeholder Granth 2–3',
      },
    });
    expect(service.resolve('PG 7')).toEqual({
      ok: false,
      message: 'Placeholder Granth has no 7: it goes from 1 to 3.',
    });
  });
});
