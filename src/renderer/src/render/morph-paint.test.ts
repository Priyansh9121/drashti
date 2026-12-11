import { expect, it } from 'vitest';
import { morphLayers } from '../../../shared/deck-morph';
import { paintMorph } from './morph-paint';

/* A deck's own Morph on the two slide layers (alpha.28): what the painter writes, and that it puts all of it back. */

interface Part {
  style: { filter: string; backgroundColor: string };
  dataset: Record<string, string | undefined>;
  children: Part[];
}
const part = (data: Record<string, string> = {}, filter = '', backgroundColor = ''): Part => ({
  style: { filter, backgroundColor },
  dataset: { ...data },
  children: [],
});
/** A slide layer as SlideView draws one: the slide (its own colour), its backdrop, a shape and a word box. */
function layer(colour: string) {
  const backdrop = part({ slideBackdrop: 'gradient' });
  const shape = part({ element: 'a' });
  const words = part({ element: 'b' }, 'drop-shadow(0 0 4px black)');
  const slide: Part = { ...part({ slide: 's' }, '', colour), children: [backdrop, shape, words] };
  const all = [slide, backdrop, shape, words];
  // A layer as the painter reads it: its slide, and the parts it marked (data-morph-filter, data-morph-colour).
  const view = {
    querySelector: () => slide,
    querySelectorAll: (selector: string) =>
      all.filter(
        (p) => p.dataset[selector === '[data-morph-filter]' ? 'morphFilter' : 'morphColour'] !== undefined,
      ),
  } as unknown as HTMLElement;
  return { view, slide, backdrop, shape, words };
}

it('fades the upper slide’s background and shapes and hides the lower’s shapes, and puts it all back after', () => {
  const going = layer('rgb(10, 20, 30)');
  const coming = layer('rgb(200, 100, 50)');
  paintMorph({ in: coming.view, out: going.view }, { above: 'out', background: 0.4, shapes: 0.25 });
  // The going slide above: its colour mixed toward transparent, its backdrop and its parts faded (after their own filter).
  expect(going.slide.style.backgroundColor).toBe('color-mix(in srgb, rgb(10, 20, 30) 40%, transparent)');
  expect(going.backdrop.style.filter).toBe('opacity(0.4)');
  expect(going.shape.style.filter).toBe('opacity(0.25)');
  expect(going.words.style.filter).toBe('drop-shadow(0 0 4px black) opacity(0.25)');
  // The coming slide below: its background whole, its parts hidden.
  expect(coming.slide.style.backgroundColor).toBe('rgb(200, 100, 50)');
  expect(coming.backdrop.style.filter).toBe('');
  expect(coming.shape.style.filter).toBe('opacity(0)');
  expect(coming.words.style.filter).toBe('drop-shadow(0 0 4px black) opacity(0)');

  // Past the quiet middle the two change places; a part already faded keeps its own filter once only.
  paintMorph({ in: coming.view, out: going.view }, morphLayers(0.7));
  const late = morphLayers(0.7);
  expect(late.above).toBe('in');
  expect(coming.words.style.filter).toBe(
    `drop-shadow(0 0 4px black) opacity(${String(Math.round(late.shapes * 10000) / 10000)})`,
  );
  expect(going.slide.style.backgroundColor).toBe('rgb(10, 20, 30)');
  expect(going.shape.style.filter).toBe('opacity(0)');

  // Over (or another transition): everything as it was, nothing marked.
  paintMorph({ in: coming.view, out: going.view }, null);
  for (const l of [going, coming]) {
    expect(l.backdrop.style.filter).toBe('');
    expect(l.shape.style.filter).toBe('');
    expect(l.words.style.filter).toBe('drop-shadow(0 0 4px black)');
    for (const p of [l.slide, l.backdrop, l.shape, l.words]) {
      expect(p.dataset['morphFilter']).toBeUndefined();
      expect(p.dataset['morphColour']).toBeUndefined();
    }
  }
  expect(going.slide.style.backgroundColor).toBe('rgb(10, 20, 30)');
  expect(coming.slide.style.backgroundColor).toBe('rgb(200, 100, 50)');
});

it('at its end the coming slide is drawn exactly as it is, nothing left marked', () => {
  const going = layer('rgb(0, 0, 0)');
  const coming = layer('rgb(255, 255, 255)');
  paintMorph({ in: coming.view, out: going.view }, morphLayers(0.5));
  paintMorph({ in: coming.view, out: going.view }, morphLayers(1));
  expect(coming.slide.style.backgroundColor).toBe('rgb(255, 255, 255)');
  expect(coming.shape.style.filter).toBe('');
  expect(coming.shape.dataset['morphFilter']).toBeUndefined();
  expect(coming.words.style.filter).toBe('drop-shadow(0 0 4px black)');
});

it('a layer no Morph has painted is never read: other transitions and their slides are left as they are', () => {
  // A slide's box as another transition's paint sees it: its inline style only, nothing to search.
  const plain = { style: { filter: '' } } as unknown as HTMLElement;
  expect(() => {
    paintMorph({ in: plain, out: plain }, null);
  }).not.toThrow();
});
