import { describe, expect, it } from 'vitest';
import {
  MORPH_FROM,
  MORPH_SWAP,
  MORPH_TO,
  morphCopies,
  morphCopyPlace,
  morphColor,
  morphCurves,
  morphElement,
  morphLayers,
  morphPairs,
  morphSameContent,
} from './deck-morph';
import type { MediaElement, ShapeElement, SlideElement, TextElement } from './model';

/*
 * PowerPoint's Morph drawn by Drashti's own engine (alpha.28): its curves against PowerPoint's own movie of deck13
 * (deck13-timed.mp4, 11 Dec 2026; the plan and the probes: assister/s59-notes/reports/import28/morph-plan.md), and
 * its pairing by PowerPoint's own rules.
 */

const box = (x: number, y: number, width = 100, height = 50) => ({ x, y, width, height });
const shape = (id: string, more: Partial<ShapeElement> = {}): ShapeElement => ({
  id,
  kind: 'shape',
  frame: box(0, 0),
  fill: '#ff0000',
  cornerRadius: 0,
  opacity: 1,
  ...more,
});
const text = (id: string, words: string, more: Partial<TextElement> = {}): TextElement => ({
  id,
  kind: 'text',
  frame: box(0, 0),
  text: words,
  lang: null,
  style: {
    fontFamily: null,
    fontSize: 40,
    fontWeight: 400,
    color: '#ffffff',
    align: 'left',
    verticalAlign: 'top',
    lineHeight: 1.2,
    shadow: false,
  },
  ...more,
});
const picture = (id: string, mediaId: string, more: Partial<MediaElement> = {}): MediaElement => ({
  id,
  kind: 'image',
  frame: box(0, 0),
  mediaId,
  fit: 'fill',
  ...more,
});

describe('Morph’s curves, against PowerPoint’s own movie of deck13 (11 Dec 2026)', () => {
  // [progress, background blended, going shapes showing, coming shapes showing]: deck13-timed.mp4's 750 ms Morph at
  // 25.047 s, 30 frames a second from its start (67 ms into the probe's window), measured at 320 x 180 (the shapes'
  // share from each picture's own detail, the background's from strips where both slides show only background).
  const MOVIE_750: readonly (readonly [number, number, number | null, number])[] = [
    [0 / 750, 0.016, 0.943, 0],
    [33 / 750, 0.063, 0.813, 0],
    [66 / 750, 0.129, 0.617, 0],
    [100 / 750, 0.208, 0.384, 0],
    [133 / 750, 0.288, 0.134, 0],
    [166 / 750, 0.372, 0, 0],
    [200 / 750, 0.455, 0, 0],
    [233 / 750, 0.533, 0, 0],
    [266 / 750, 0.608, 0, 0],
    [300 / 750, 0.671, 0, 0.008],
    [333 / 750, 0.732, 0, 0.186],
    [366 / 750, 0.781, 0, 0.343],
    [400 / 750, 0.825, 0, 0.477],
    [433 / 750, 0.867, 0, 0.595],
    [466 / 750, 0.902, 0, 0.694],
    [500 / 750, 0.929, 0, 0.777],
    [533 / 750, 0.952, 0, 0.844],
    [566 / 750, 0.968, 0, 0.897],
    [600 / 750, 0.98, 0, 0.937],
    [633 / 750, 0.99, 0, 0.966],
    [666 / 750, 0.995, 0, 0.984],
    [700 / 750, 1, 0, 0.996],
  ];

  it('the backgrounds blend, the going shapes fade out and the coming fade in, each within its measured fit of the movie', () => {
    let worst = { background: 0, out: 0, in: 0 };
    for (const [p, background, out, coming] of MOVIE_750) {
      const c = morphCurves(p);
      worst = {
        background: Math.max(worst.background, Math.abs(c.background - background)),
        out: Math.max(worst.out, out === null ? 0 : Math.abs(c.out - out)),
        in: Math.max(worst.in, Math.abs(c.in - coming)),
      };
    }
    // The fit's own worst frames (morph-plan.md §2): 1.6%, 5.7% (one frame of the steepest part: 8 ms) and 2.6%.
    expect(worst.background).toBeLessThanOrEqual(0.02);
    expect(worst.out).toBeLessThanOrEqual(0.06);
    expect(worst.in).toBeLessThanOrEqual(0.03);
  });

  it('starts as the going slide and ends as the coming one; no unpaired shape shows in the quiet middle', () => {
    expect(morphCurves(0)).toEqual({ background: 0, out: 1, in: 0 });
    expect(morphCurves(1)).toEqual({ background: 1, out: 0, in: 1 });
    for (let p = 0.21; p <= 0.39; p += 0.01) {
      expect(morphCurves(p).out, `out at ${p.toFixed(2)}`).toBe(0);
      expect(morphCurves(p).in, `in at ${p.toFixed(2)}`).toBe(0);
    }
    expect(MORPH_SWAP).toBeGreaterThan(0.21);
    expect(MORPH_SWAP).toBeLessThan(0.39);
  });
});

describe('Morph’s layers: every pixel is a shape over the two backgrounds blended, as PowerPoint draws it', () => {
  it('the going slide above until the quiet middle, its background fading out; then the coming slide above, fading in', () => {
    for (let i = 0; i <= 100; i++) {
      const p = i / 100;
      const c = morphCurves(p);
      const l = morphLayers(p);
      // A pixel with an unpaired shape of the upper slide (its colour 1, both backgrounds 0 and 0.5 apart): over the
      // blended background, by the shape's share, as PowerPoint's movie shows.
      const [bgOut, bgIn, shapeOut, shapeIn] = [0.2, 0.7, 1, 0.05];
      const blended = bgOut + (bgIn - bgOut) * c.background;
      const powerPoint =
        p < MORPH_SWAP ? c.out * shapeOut + (1 - c.out) * blended : c.in * shapeIn + (1 - c.in) * blended;
      // Drawn: the lower slide's background whole, the upper's background and shapes at their shares.
      const lower = l.above === 'out' ? bgIn : bgOut;
      const upperBg = l.above === 'out' ? bgOut : bgIn;
      const upperShape = l.above === 'out' ? shapeOut : shapeIn;
      const underShape = l.background * upperBg + (1 - l.background) * lower;
      const drawn = l.shapes * upperShape + (1 - l.shapes) * underShape;
      expect(Math.abs(drawn - powerPoint), `at ${String(p)}`).toBeLessThanOrEqual(1e-9);
      expect(l.above).toBe(p < MORPH_SWAP ? 'out' : 'in');
    }
  });
});

describe('Morph’s pairs, by PowerPoint’s own rules', () => {
  it('pairs "!!" names first, whatever the shapes, then the same content', () => {
    const from: SlideElement[] = [
      shape('a', { name: '!!Hero', shape: 'ellipse' }),
      shape('b', { name: 'Rectangle 3' }),
      text('c', 'Same words'),
      picture('d', 'm1'),
      shape('e', { name: 'Only going', shape: 'star' }),
    ];
    const to: SlideElement[] = [
      picture('D', 'm1', { frame: box(300, 200, 40, 20) }),
      text('C', 'Same words', { frame: box(10, 400) }),
      shape('B', { name: 'Rectangle 3', fill: '#0000ff' }),
      shape('A', { name: '!!Hero', shape: 'rectangle' }),
      text('F', 'Only coming'),
    ];
    expect(morphPairs(from, to)).toEqual([
      { from: 'a', to: 'A' },
      { from: 'd', to: 'D' },
      { from: 'c', to: 'C' },
      { from: 'b', to: 'B' },
    ]);
  });

  it('never pairs by an ordinary name alone: deck13’s titles of one name with other words fade in its own movie (11 Dec 2026)', () => {
    // deck13's slide 4 to 5 (Morph): "slide-title" on both, other words, moved across the slide; PowerPoint's movie
    // fades one out where it stood and the other in, nothing moving. So, too, its slide numbers.
    expect(
      morphPairs(
        [
          text('a', 'AI today: doing the work', { name: 'slide-title', frame: box(4953, 724) }),
          text('b', '04', { name: 'slide-number' }),
        ],
        [
          text('A', 'One task, shared work', { name: 'slide-title', frame: box(686, 686) }),
          text('B', '05', { name: 'slide-number' }),
        ],
      ),
    ).toEqual([]);
  });

  it('a shape holding words pairs only with one holding the same words, its words with it', () => {
    const boxed = (id: string, words: string, source: string): SlideElement[] => [
      shape(id, { sourceShapeId: source }),
      text(`${id}-words`, words, { sourceShapeId: source }),
    ];
    expect(morphPairs(boxed('a', 'One', '7'), boxed('A', 'Two', '9'))).toEqual([]);
    expect(morphPairs(boxed('a', 'One', '7'), boxed('A', 'One', '9'))).toEqual([
      { from: 'a', to: 'A' },
      { from: 'a-words', to: 'A-words' },
    ]);
  });

  it('never pairs across kinds by name, a "!!" name with an ordinary one, a hidden shape, or one shape twice', () => {
    expect(morphPairs([text('a', 'x', { name: 'Box' })], [shape('A', { name: 'Box' })])).toEqual([]);
    expect(
      morphPairs([shape('a', { name: 'Box', shape: 'ellipse' })], [shape('A', { name: 'Box' })]),
    ).toEqual([]);
    expect(morphPairs([shape('a', { name: '!!Box' })], [shape('A', { name: 'Box' })])).toEqual([]);
    expect(morphPairs([shape('a', { hidden: true })], [shape('A')])).toEqual([]);
    expect(morphPairs([shape('a')], [shape('A'), shape('B')])).toEqual([{ from: 'a', to: 'A' }]);
    // deck13's four Morphs: nothing alike on either side, nothing paired (all fade, as its movie shows).
    expect(
      morphPairs(
        [text('a', 'Can AI Replace All IT Jobs?'), picture('b', 'photo')],
        [text('A', 'What could change?'), picture('B', 'robot')],
      ),
    ).toEqual([]);
  });
});

describe('a paired shape part-way', () => {
  it('moves, grows, turns and changes colour evenly from the going shape to the coming one', () => {
    const from = shape('a', {
      frame: box(0, 0, 100, 50),
      rotation: 0,
      fill: '#ff0000',
      cornerRadius: 0,
      opacity: 1,
      outline: { color: '#000000', width: 2 },
    });
    const to = shape('A', {
      frame: box(200, 100, 300, 150),
      rotation: 90,
      fill: '#0000ff80',
      cornerRadius: 20,
      opacity: 0.5,
      outline: { color: '#ffffff', width: 6 },
    });
    expect(morphElement(from, to, 0.5)).toEqual({
      ...to,
      frame: box(100, 50, 200, 100),
      rotation: 45,
      fill: '#800080c0',
      cornerRadius: 10,
      opacity: 0.75,
      outline: { color: '#808080', width: 4 },
    });
    expect(morphElement(from, to, 0)).toMatchObject({ frame: from.frame, rotation: 0, fill: '#ff0000' });
    expect(morphElement(from, to, 1)).toMatchObject({
      frame: to.frame,
      rotation: 90,
      fill: '#0000ff' + '80',
    });
  });

  it('its words grow and change colour; a picture’s crop moves; content that differs is the coming one’s', () => {
    const words = morphElement(
      text('a', 'Hello', { style: { ...text('x', '').style, fontSize: 20, color: '#000000' } }),
      text('A', 'Hello', { style: { ...text('x', '').style, fontSize: 60, color: '#ffffff' } }),
      0.25,
    );
    expect(words).toMatchObject({ style: { fontSize: 30, color: '#404040' } });
    const crop = morphElement(
      picture('a', 'm', { crop: box(0, 0, 1, 1) }),
      picture('A', 'm', { crop: box(0.5, 0.5, 0.5, 0.5) }),
      0.5,
    );
    expect(crop).toMatchObject({ crop: box(0.25, 0.25, 0.75, 0.75) });
    expect(morphSameContent(text('a', 'Hello'), text('A', 'Hello'))).toBe(true);
    expect(morphSameContent(text('a', 'Hello'), text('A', 'Goodbye'))).toBe(false);
    expect(morphElement(text('a', 'Hello'), text('A', 'Goodbye'), 0.5)).toMatchObject({ text: 'Goodbye' });
  });

  it('blends colours channel by channel; one it cannot read changes at half way', () => {
    expect(morphColor('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(morphColor('#f00', '#00f', 1)).toBe('#0000ff');
    expect(morphColor('red', '#0000ff', 0.49)).toBe('red');
    expect(morphColor('red', '#0000ff', 0.5)).toBe('#0000ff');
  });
});

describe('a paired shape’s two copies, drawn above both slides while the Morph runs (alpha.28)', () => {
  it('each copy is moved, turned and scaled from its own box onto the shape part-way, about its centre', () => {
    expect(morphCopyPlace(box(100, 50, 200, 100), { frame: box(300, 150, 400, 200), rotation: 45 })).toEqual({
      translate: '300px 150px',
      rotate: '45deg',
      scale: '2 2',
    });
    expect(morphCopyPlace(box(0, 0, 100, 50), { frame: box(0, 0, 100, 50), rotation: 0 })).toEqual({
      translate: '0px 0px',
      rotate: '0deg',
      scale: '1 1',
    });
  });

  it('the copies: each pair’s going shape then its coming one, unturned (the painter turns them), none hidden', () => {
    const from = [shape('a', { rotation: 30, frame: box(10, 10) }), text('b', 'x')];
    const to = [text('B', 'y'), shape('A', { rotation: 60, frame: box(500, 300), hidden: false })];
    expect(morphCopies([{ from: 'a', to: 'A' }], from, to)).toEqual([
      { ...from[0], id: `a${MORPH_FROM}`, rotation: 0 },
      { ...to[1], id: `A${MORPH_TO}`, rotation: 0 },
    ]);
  });
});
