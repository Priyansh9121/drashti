import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DeckNativeTransition } from '../../../../shared/decks/deck-transition';
import type { SlideLayer } from '../../../../shared/engine/state';
import { effectsChip } from '../warm-up/capability';
import { drawsWithoutChip, setDrawsWithoutChip, subscribeDrawsWithoutChip } from './chipless';
import { paintLayers, SlideLayerView, type Paint } from '../slide/SlideLayerView';
import source from '../slide/SlideLayerView.tsx?raw';

/*
 * A slide layer's chip word is subscribed, not read at render (B159, as the Max layers' are): told "no chip" while it
 * is up, React renders it again at once, so its transitions' GPU effects take their fallback and a deck's own move
 * draws as without a chip (X11) then, not at its next render. Each store a hook subscribes to is kept here (React's
 * useSyncExternalStore, otherwise unchanged); a test may give a store's answer itself, without asking the store, so a
 * read that is not through a subscription shows as a call of the page's word.
 */
const stores = vi.hoisted(() => ({
  subscribed: [] as { subscribe: unknown; snapshot: unknown }[],
  given: new Map<unknown, unknown>(),
}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSyncExternalStore: <T,>(subscribe: (changed: () => void) => () => void, snapshot: () => T): T => {
    stores.subscribed.push({ subscribe, snapshot });
    return stores.given.has(snapshot) ? (stores.given.get(snapshot) as T) : snapshot();
  },
}));
// The page's word, counted: every read of it, a subscription's or not.
vi.mock('./chipless', async (importOriginal) => {
  const chipless = await importOriginal<{ drawsWithoutChip: () => boolean }>();
  return { ...chipless, drawsWithoutChip: vi.fn(chipless.drawsWithoutChip) };
});

const slide = (id: string): SlideLayer => ({
  presentationId: 'p',
  slideIndex: 0,
  slide: { id, width: 1920, height: 1080, background: null, elements: [] },
  shownAt: 1000,
  notes: '',
});
const render = () =>
  renderToStaticMarkup(
    createElement(SlideLayerView, {
      layer: slide('a'),
      canvas: { width: 1920, height: 1080 },
      scaling: 'fit',
      effectScope: 'output',
    }),
  );

afterEach(() => {
  setDrawsWithoutChip(false);
  stores.subscribed.length = 0;
  stores.given.clear();
  vi.mocked(drawsWithoutChip).mockClear();
});

describe('a slide layer’s chip word is subscribed (B159)', () => {
  it('subscribes to the page’s word, for what it draws without a chip and for its GPU effects', () => {
    render();
    expect(stores.subscribed).toContainEqual({
      subscribe: subscribeDrawsWithoutChip,
      snapshot: drawsWithoutChip,
    });
    expect(stores.subscribed).toContainEqual({ subscribe: subscribeDrawsWithoutChip, snapshot: effectsChip });
  });

  it('reads the word only through those subscriptions as it renders', () => {
    stores.given.set(drawsWithoutChip, true);
    stores.given.set(effectsChip, false);
    expect(render()).toContain('data-slide-in=""');
    expect(vi.mocked(drawsWithoutChip)).not.toHaveBeenCalled();
  });

  it('reads it nowhere else in the layer: its effects, its backings and its paint take the subscribed word', () => {
    const layer = source.slice(source.indexOf('export function SlideLayerView('));
    expect(layer.length).toBeGreaterThan(0);
    expect(layer).not.toMatch(/\b(?:drawsWithoutChip|effectsChip)\(\)/u);
  });
});

/** A slide's box on a screen, as the paint writes it (no page in a unit test: its inline style only). */
const box = (): HTMLDivElement =>
  ({
    style: { opacity: '', transform: '', clipPath: '', maskImage: '', filter: '', zIndex: '' },
  }) as unknown as HTMLDivElement;
const WIPE: DeckNativeTransition = { kind: 'wipe', deckEffect: 'wipe', durationMs: 700, direction: 'left' };
const FULL = { x: 0, y: 0, width: 1920, height: 1080 };
const wipe = (chipless?: boolean): Paint => ({
  kind: WIPE.kind,
  native: WIPE,
  movement: 'calm',
  move: null,
  width: 1920,
  height: 1080,
  scaleIn: 1,
  scaleOut: 1,
  placeIn: FULL,
  placeOut: FULL,
  ...(chipless === undefined ? {} : { chipless }),
});
/** The outgoing slide of a deck's own Wipe drawn without a chip: a still layer of its own (X11). */
const STILL = 'translate3d(0px, 0px, 0px)';
const going = (how: Paint): string => {
  const out = box();
  paintLayers({ in: box(), out, black: null, wordsIn: null, wordsOut: null }, how, 0.4);
  return out.style.transform;
};

describe('a frame’s paint takes its layer’s word on a chip (B159)', () => {
  it('draws as its layer has it, whatever the page says meanwhile; the page’s word where none is given', () => {
    expect(going(wipe(true))).toBe(STILL);
    expect(going(wipe(false))).toBe('');
    expect(going(wipe())).toBe('');
    setDrawsWithoutChip(true);
    expect(going(wipe(false))).toBe('');
    expect(going(wipe(true))).toBe(STILL);
    expect(going(wipe())).toBe(STILL);
  });
});
