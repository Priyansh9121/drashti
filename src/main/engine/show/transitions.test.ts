import { describe, expect, it, vi } from 'vitest';
import type { DeckNativeTransition } from '../../../shared/decks/deck-transition';
import type { SlideCue } from '../../../shared/library/library';
import type { Transition } from '../../../shared/slides/model';
import { ShowEngine } from './show-engine';
import { MemorySlideSource } from './slide-source';
import { RecordingTransport, textSlide } from './testing';

/*
 * Transitions in the engine: each slide comes on as it says, else as its
 * presentation says, else as Drashti's default; the outputs time a
 * dissolve from the slide's shownAt, and a background the slide brings
 * fades with it.
 */

const dissolve = (durationMs: number): Transition => ({ kind: 'dissolve', durationMs });
const bg = (mediaId: string): SlideCue => ({
  kind: 'background',
  label: '',
  name: mediaId,
  missing: false,
  unplayable: null,
  background: { kind: 'media', mediaId, media: 'image', fit: 'fill', loop: false },
});

function setup(appDefault: Transition = { kind: 'cut', durationMs: 0 }) {
  const source = new MemorySlideSource();
  source.set(
    'p',
    [textSlide('a', 'One'), textSlide('b', 'Two'), textSlide('c', 'Three'), textSlide('d', 'Four')],
    [[bg('pic-1')], [bg('pic-1')], [bg('pic-2')], []],
    { transitions: [null, dissolve(1500), null, { kind: 'cut', durationMs: 0 }], transition: dissolve(600) },
  );
  source.set('plain', [textSlide('x', 'Plain'), textSlide('y', 'Plain two')]);
  let clock = 10_000;
  let fallback = appDefault;
  const defaultTransition = vi.fn(() => fallback);
  const engine = new ShowEngine(source, new RecordingTransport(), () => (clock += 10), undefined, {
    defaultTransition,
  });
  return {
    engine,
    source,
    defaultTransition,
    setDefault: (t: Transition) => {
      fallback = t;
    },
  };
}

describe('transitions', () => {
  it('say ahead that a slide of the presentation comes with Through the universes, so that the screens make its worlds ready', () => {
    const { engine, source, setDefault } = setup();
    const universes: Transition = { kind: 'universes', durationMs: 2800 };
    source.set('u', [textSlide('u1', 'One'), textSlide('u2', 'Two'), textSlide('u3', 'Three')], [], {
      // The first is a cut: pressed while a change still runs, this one is a Fade (asPressed).
      transitions: [{ kind: 'cut', durationMs: 0 }, universes, null],
      transition: dissolve(600),
    });
    engine.dispatch({ type: 'goLive', presentationId: 'u', slideIndex: 0 });
    expect(engine.current.next).toMatchObject({ slideIndex: 1, universes: true, chipChanges: ['universes'] });
    engine.dispatch({ type: 'next' });
    expect(engine.current.layers.slide?.transition).toEqual(universes);
    // Not Next's own, but one slide back, or pressed itself: they stay ready for as long as the presentation has it.
    expect(engine.current.next).toMatchObject({ slideIndex: 2, chipChanges: ['universes'] });
    expect(engine.current.next).not.toHaveProperty('universes');
    // As Drashti's default, too.
    setDefault(universes);
    engine.dispatch({ type: 'goLive', presentationId: 'plain', slideIndex: 0 });
    expect(engine.current.next).toMatchObject({ slideIndex: 1, universes: true, chipChanges: ['universes'] });
  });

  it('say ahead which of the presentation’s changes a graphics chip draws, the next slide’s first, each once', () => {
    const { engine, source, setDefault } = setup();
    const by = (kind: Transition['kind']): Transition => ({ kind, durationMs: 1000 });
    source.set(
      'c',
      ['c1', 'c2', 'c3', 'c4', 'c5'].map((id) => textSlide(id, id)),
      [],
      {
        transitions: [by('gl-page'), by('whirlwind'), null, by('universes'), by('dawn')],
        transition: by('silk-curtain'),
      },
    );
    engine.dispatch({ type: 'goLive', presentationId: 'c', slideIndex: 0 });
    expect(engine.current.next).toMatchObject({
      chipChanges: ['whirlwind', 'gl-page', 'silk-curtain', 'universes', 'dawn'],
    });
    engine.dispatch({ type: 'next' });
    expect(engine.current.next).toMatchObject({
      chipChanges: ['silk-curtain', 'gl-page', 'whirlwind', 'universes', 'dawn'],
    });
    // Drashti's default is a slide's without one of its own; nothing is said where the chip draws none.
    setDefault(by('lens'));
    engine.dispatch({ type: 'goLive', presentationId: 'plain', slideIndex: 0 });
    expect(engine.current.next).toMatchObject({ chipChanges: ['lens'] });
    engine.dispatch({ type: 'goLive', presentationId: 'p', slideIndex: 0 });
    expect(engine.current.next).not.toHaveProperty('chipChanges');
  });

  it('ask Drashti’s default as often for a long presentation as for a short one', () => {
    const { engine, source, defaultTransition } = setup({ kind: 'dawn', durationMs: 1000 });
    const asked = [2, 400].map((slides) => {
      source.set(
        'long',
        Array.from({ length: slides }, (_, i) => textSlide(`s${String(i)}`, 'Words')),
      );
      defaultTransition.mockClear();
      engine.dispatch({ type: 'goLive', presentationId: 'long', slideIndex: 0 });
      expect(engine.current.next).toMatchObject({ chipChanges: ['dawn'] });
      return defaultTransition.mock.calls.length;
    });
    expect(asked[1]).toBe(asked[0]);
  });

  it('come from the slide, else the presentation, else Drashti’s default; a cut is left out', () => {
    const { engine, setDefault } = setup();
    engine.dispatch({ type: 'goLive', presentationId: 'p', slideIndex: 0 });
    expect(engine.current.layers.slide?.transition).toEqual(dissolve(600));
    engine.dispatch({ type: 'next' });
    expect(engine.current.layers.slide?.transition).toEqual(dissolve(1500));
    engine.dispatch({ type: 'goLive', presentationId: 'p', slideIndex: 3 });
    expect(engine.current.layers.slide).not.toHaveProperty('transition');
    // A presentation with none of its own: Drashti's default (a cut until it is changed).
    engine.dispatch({ type: 'goLive', presentationId: 'plain', slideIndex: 0 });
    expect(engine.current.layers.slide).not.toHaveProperty('transition');
    setDefault(dissolve(900));
    engine.dispatch({ type: 'next' });
    expect(engine.current.layers.slide?.transition).toEqual(dissolve(900));
  });

  it('fade a background the slide brings with it, from the same moment; the same file carries on', () => {
    const { engine } = setup();
    engine.dispatch({ type: 'goLive', presentationId: 'p', slideIndex: 0 });
    const first = engine.current;
    const layer = first.layers.background;
    expect(layer).toMatchObject({
      mediaId: 'pic-1',
      fade: { at: first.layers.slide?.shownAt, durationMs: 600 },
    });
    engine.dispatch({ type: 'next' });
    // The same picture: it carries on (same start, nothing new to fade).
    expect(engine.current.layers.background).toEqual(layer);
    engine.dispatch({ type: 'next' });
    expect(engine.current.layers.background).toMatchObject({
      mediaId: 'pic-2',
      fade: { at: engine.current.layers.slide?.shownAt, durationMs: 600 },
    });
    // The operator's own background change is not part of a slide: it does not fade.
    engine.dispatch({
      type: 'setBackground',
      background: { kind: 'media', mediaId: 'pic-3', media: 'image', fit: 'fit', loop: false },
    });
    expect(engine.current.layers.background).not.toHaveProperty('fade');
  });

  it('a slide pressed again while a change still runs brings its background by the same Fade, and a short one by its least time', () => {
    const { engine, source } = setup();
    const by = (kind: Transition['kind'], durationMs: number) => {
      const of = (name: string) => [textSlide(`${name}-a`, 'One'), textSlide(`${name}-b`, 'Two')];
      source.set(kind, of(kind), [[bg(`${kind}-1`)], [bg(`${kind}-2`)]], {
        transition: { kind, durationMs },
      });
      engine.dispatch({ type: 'goLive', presentationId: kind, slideIndex: 0 });
    };
    const both = () => {
      const { slide, background } = engine.current.layers;
      expect(background).toMatchObject({ fade: { at: slide?.shownAt } });
      return [slide?.transition, background?.kind === 'media' ? background.fade?.durationMs : null];
    };
    by('universes', 300);
    expect(both()).toEqual([{ kind: 'universes', durationMs: 1200 }, 1200]);
    engine.dispatch({ type: 'next' });
    expect(both()).toEqual([dissolve(500), 500]);
    by('liquid', 1000);
    expect(both()).toEqual([dissolve(500), 500]);
    // Saved with five seconds, the slide is drawn for its own most, and the background with it.
    const long = setup();
    long.source.set('p', [textSlide('a', 'One')], [[bg('pic-1')]], {
      transition: { kind: 'dawn', durationMs: 5000 },
    });
    long.engine.dispatch({ type: 'goLive', presentationId: 'p', slideIndex: 0 });
    expect(long.engine.current.layers.background).toMatchObject({ fade: { durationMs: 1500 } });
    // So a kirtan's Word by word, which comes line by line.
    long.source.set('k', [{ ...textSlide('k', 'One'), kirtan: true }], [[bg('pic-2')]], {
      transition: { kind: 'words', durationMs: 5000 },
    });
    long.engine.dispatch({ type: 'goLive', presentationId: 'k', slideIndex: 0 });
    expect(long.engine.current.layers.background).toMatchObject({ fade: { durationMs: 1100 } });
  });

  it('do not run again when the live slide is refreshed or put back after a restart', () => {
    const { engine, source } = setup();
    engine.dispatch({ type: 'goLive', presentationId: 'p', slideIndex: 1 });
    const shown = engine.current.layers.slide;
    // An edit to the live slide: new content, the same time and transition (outputs do not fade again).
    source.set(
      'p',
      [textSlide('a', 'One'), textSlide('b', 'Two, edited'), textSlide('c', 'Three'), textSlide('d', 'Four')],
      [[], [], [], []],
      { transitions: [null, { kind: 'cut', durationMs: 0 }, null, null], transition: null },
    );
    engine.refreshLive('p');
    expect(engine.current.layers.slide).toMatchObject({
      shownAt: shown?.shownAt,
      transition: dissolve(1500),
      slide: { elements: [{ text: 'Two, edited' }] },
    });
    // After a restart the slide is simply there.
    const fresh = setup();
    fresh.engine.restore({
      slide: { presentationId: 'p', slideIndex: 1 },
      background: null,
      blackout: false,
    });
    expect(fresh.engine.current.layers.slide).not.toHaveProperty('transition');
  });
});

describe('PowerPoint slide transitions', () => {
  it('starts the whole-slide transition on Next and starts automatic effects at its exact end', () => {
    const { engine, source } = setup();
    const wipe: DeckNativeTransition = { kind: 'wipe', durationMs: 650, deckEffect: 'wipe', direction: 'up' };
    source.set('deck', [
      textSlide('previous', 'Placeholder previous slide'),
      {
        ...textSlide('incoming', 'Placeholder incoming slide'),
        deck: {
          media: [],
          steps: [],
          motion: { effects: [], stepsMs: [200], approximate: false },
          transition: { name: 'p:wipe', durationMs: 650, nativeTransition: wipe },
        },
      },
    ]);
    engine.dispatch({ type: 'goLive', presentationId: 'deck', slideIndex: 0 });
    engine.dispatch({ type: 'next' });
    const shown = engine.current.layers.slide;
    expect(shown?.transition).toEqual(wipe);
    expect(shown?.stepAt).toBe((shown?.shownAt ?? 0) + 650);

    engine.dispatch({ type: 'goLive', presentationId: 'deck', slideIndex: 0 });
    engine.dispatch({ type: 'goLive', presentationId: 'deck', slideIndex: 1 });
    const jump = engine.current.layers.slide;
    expect(jump?.transition).toBeUndefined();
    expect(jump?.stepAt).toBe(jump?.shownAt);
  });

  it('keeps the PowerPoint motion when an operator chooses a longer transition over it', () => {
    const { engine, source } = setup();
    const wipe: DeckNativeTransition = { kind: 'wipe', durationMs: 650, deckEffect: 'wipe', direction: 'up' };
    source.set('deck', [
      textSlide('previous', 'Placeholder previous slide'),
      {
        ...textSlide('incoming', 'Placeholder incoming slide'),
        deck: {
          media: [],
          steps: [],
          motion: { effects: [], stepsMs: [200], approximate: false },
          transition: { name: 'p:wipe', durationMs: 650, nativeTransition: wipe },
          drashti: { mode: 'over', transition: dissolve(900) },
        },
      },
    ]);
    engine.dispatch({ type: 'goLive', presentationId: 'deck', slideIndex: 0 });
    engine.dispatch({ type: 'next' });
    const shown = engine.current.layers.slide;
    expect(shown?.transition).toMatchObject({
      ...wipe,
      durationMs: 900,
      deckDurationMs: 650,
      over: dissolve(900),
    });
    expect(shown?.stepAt).toBe((shown?.shownAt ?? 0) + 650);
  });
});
