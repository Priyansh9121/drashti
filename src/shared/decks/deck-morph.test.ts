import { describe, expect, it } from 'vitest';
import {
  MORPH_FROM,
  MORPH_SWAP,
  MORPH_TO,
  morphCopies,
  morphCopyPlace,
  morphMove,
  morphPairsExact,
  morphColor,
  morphCurves,
  morphElement,
  morphLayers,
  morphPairs,
  morphSameContent,
} from './deck-morph';
import type { MediaElement, ShapeElement, SlideElement, TextElement } from '../slides/model';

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

  /*
   * deck13's frames were counted from the first one that changed, which already shows the going shapes 6% faded: the
   * Morph had begun before it. Fitted together with run 8's 2 s Morph (11 Dec), it began 31 ms before that frame.
   */
  const DECK13_LATE = 31 / 750;

  it('the backgrounds blend, the going shapes fade out and the coming fade in, each within its measured fit of the movie', () => {
    let worst = { background: 0, out: 0, in: 0 };
    for (const [p, background, out, coming] of MOVIE_750) {
      const c = morphCurves(p + DECK13_LATE);
      worst = {
        background: Math.max(worst.background, Math.abs(c.background - background)),
        out: Math.max(worst.out, out === null ? 0 : Math.abs(c.out - out)),
        in: Math.max(worst.in, Math.abs(c.in - coming)),
      };
    }
    // The fit's own worst frames (with run 8's, below): 1.5%, 5.1% (one frame of the steepest part) and 2.8%.
    expect(worst.background).toBeLessThanOrEqual(0.02);
    expect(worst.out).toBeLessThanOrEqual(0.06);
    expect(worst.in).toBeLessThanOrEqual(0.03);
  });

  it('starts as the going slide and ends as the coming one; no unpaired shape shows in the quiet middle', () => {
    expect(morphCurves(0)).toEqual({ background: 0, out: 1, in: 0 });
    expect(morphCurves(1)).toEqual({ background: 1, out: 0, in: 1 });
    for (let p = 0.28; p <= 0.43; p += 0.01) {
      expect(morphCurves(p).out, `out at ${p.toFixed(2)}`).toBe(0);
      expect(morphCurves(p).in, `in at ${p.toFixed(2)}`).toBe(0);
    }
    expect(MORPH_SWAP).toBeGreaterThan(0.28);
    expect(MORPH_SWAP).toBeLessThan(0.43);
  });

  /*
   * Run 8, slide 13 to 14 (11 Dec): "!!box" renamed "box" is not paired, so the old box fades out where it was and the
   * new fades in at its own place. Each frame's share of the box at its centre (60 px square, BT.709), p from the
   * old box's first change. The old one goes with a soft start over 28% of the way, nothing shows to 43%, then the new
   * one comes, slowing, to the end. Both within 3%: a third of a frame of the steepest part.
   */
  const RUN8_FADES: readonly (readonly [number, number, number])[] = [
    [0.0055, 1.0, 0.0],
    [0.021, 0.992, 0.0],
    [0.038, 0.965, 0.0],
    [0.0545, 0.933, 0.0],
    [0.071, 0.886, 0.0],
    [0.088, 0.831, 0.0],
    [0.1035, 0.768, 0.0],
    [0.1205, 0.701, 0.0],
    [0.137, 0.622, 0.0],
    [0.1535, 0.531, 0.0],
    [0.1705, 0.445, 0.0],
    [0.186, 0.354, 0.0],
    [0.203, 0.264, 0.0],
    [0.2195, 0.169, 0.0],
    [0.236, 0.079, 0.0],
    [0.253, 0.0, 0.0],
    [0.2685, 0.0, 0.0],
    [0.2855, 0.0, 0.0],
    [0.302, 0.0, 0.0],
    [0.3185, 0.0, 0.0],
    [0.3355, 0.0, 0.0],
    [0.351, 0.0, 0.0],
    [0.368, 0.0, 0.0],
    [0.3845, 0.0, 0.0],
    [0.401, 0.0, 0.0],
    [0.418, 0.0, 0.0],
    [0.4335, 0.0, 0.0],
    [0.4505, 0.0, 0.035],
    [0.467, 0.0, 0.114],
    [0.4835, 0.0, 0.169],
    [0.5005, 0.0, 0.236],
    [0.516, 0.0, 0.291],
    [0.533, 0.0, 0.354],
    [0.5495, 0.0, 0.402],
    [0.566, 0.0, 0.453],
    [0.583, 0.0, 0.5],
    [0.5985, 0.0, 0.543],
    [0.6155, 0.0, 0.587],
    [0.632, 0.0, 0.63],
    [0.6485, 0.0, 0.665],
    [0.6655, 0.0, 0.701],
    [0.681, 0.0, 0.732],
    [0.698, 0.0, 0.768],
    [0.7145, 0.0, 0.787],
    [0.731, 0.0, 0.819],
    [0.748, 0.0, 0.846],
    [0.7635, 0.0, 0.866],
    [0.7805, 0.0, 0.886],
    [0.797, 0.0, 0.902],
    [0.8135, 0.0, 0.921],
    [0.8305, 0.0, 0.933],
    [0.846, 0.0, 0.945],
    [0.863, 0.0, 0.957],
    [0.8795, 0.0, 0.965],
    [0.896, 0.0, 0.976],
    [0.913, 0.0, 0.984],
    [0.9285, 0.0, 0.984],
    [0.9455, 0.0, 0.992],
    [0.962, 0.0, 1.0],
    [0.9785, 0.0, 1.0],
    [0.9955, 0.0, 1.0],
  ];

  it('an unpaired shape fades out and in as run 8’s movie shows it (2 s Morph)', () => {
    let worst = { out: 0, in: 0 };
    for (const [p, out, coming] of RUN8_FADES) {
      const c = morphCurves(p);
      worst = {
        out: Math.max(worst.out, Math.abs(c.out - out)),
        in: Math.max(worst.in, Math.abs(c.in - coming)),
      };
    }
    expect(worst.out).toBeLessThanOrEqual(0.03);
    expect(worst.in).toBeLessThanOrEqual(0.03);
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

/*
 * Run 8 (the owner's PowerPoint movie, 11 Dec 2026: assister/s59-notes/reports/import28/owner-run8.md), slides 7 and 8:
 * a red rectangle moved, grown and turned 30° by a 2 s Morph, then moved back, shrunk, unturned and made yellow. Each
 * frame's centre, long and short side (px) and turn (degrees), measured from its coverage
 * (reports/import28/tools/morph/moving.py), at p from the motion's own start in the movie (its timeline runs late of
 * the deck's by 0.3–0.45 s, the same for every frame of one transition). Each shape's centre at rest is where the movie
 * draws it (PowerPoint puts a resting rectangle up to half a pixel off its box, on whole pixels: a still shows the same),
 * its size and turn the deck's own (in pixels of the 1920 x 1080 movie). Every frame must be met within the fidelity
 * bar: centre 0.5 px, size 1 px, 1°. Slide 8 was not used to make the curve: it is the curve's own check.
 */
/** A pose: centre x and y, width, height (px at 1920 x 1080) and turn (°). A frame: p, then the pose. */
type Pose = readonly [number, number, number, number, number];
type Frame = readonly [number, number, number, number, number, number];

const RUN8: readonly { slide: number; from: Pose; to: Pose; frames: readonly Frame[] }[] = [
  {
    slide: 7,
    from: [288, 230.9, 288, 172.8, 0],
    to: [1440.38, 749.19, 576, 345.6, 30],
    frames: [
      [0.02, 291.56, 232.41, 288.66, 173.27, 0.09],
      [0.053, 313.42, 242.17, 294.32, 176.79, 0.63],
      [0.086, 353.18, 260.01, 304.2, 182.69, 1.68],
      [0.119, 406.03, 283.79, 317.37, 190.62, 3.07],
      [0.152, 468.22, 311.75, 332.88, 199.87, 4.68],
      [0.185, 536.5, 342.48, 349.93, 210.12, 6.47],
      [0.218, 608.09, 374.68, 367.86, 220.84, 8.32],
      [0.251, 680.86, 407.42, 386.01, 231.77, 10.22],
      [0.284, 753.1, 439.9, 404.06, 242.58, 12.09],
      [0.317, 823.42, 471.55, 421.64, 253.11, 13.93],
      [0.35, 890.89, 501.91, 438.53, 263.21, 15.69],
      [0.383, 954.84, 530.67, 454.46, 272.79, 17.36],
      [0.416, 1014.74, 557.61, 469.46, 281.78, 18.92],
      [0.449, 1070.33, 582.64, 483.38, 290.09, 20.36],
      [0.482, 1121.49, 605.66, 496.17, 297.77, 21.69],
      [0.515, 1168.15, 626.65, 507.81, 304.72, 22.91],
      [0.548, 1210.36, 645.64, 518.37, 311.04, 24.01],
      [0.581, 1248.25, 662.7, 527.84, 316.7, 25.0],
      [0.614, 1281.97, 677.88, 536.27, 321.75, 25.87],
      [0.647, 1311.74, 691.29, 543.69, 326.21, 26.65],
      [0.68, 1337.75, 703.0, 550.2, 330.1, 27.33],
      [0.713, 1360.24, 713.11, 555.81, 333.48, 27.91],
      [0.746, 1379.42, 721.75, 560.59, 336.34, 28.42],
      [0.779, 1395.54, 729.01, 564.67, 338.76, 28.83],
      [0.812, 1408.8, 734.97, 567.94, 340.73, 29.18],
      [0.845, 1419.45, 739.76, 570.62, 342.32, 29.46],
      [0.878, 1427.67, 743.47, 572.68, 343.57, 29.67],
      [0.911, 1433.7, 746.18, 574.22, 344.47, 29.83],
      [0.944, 1437.7, 747.97, 575.17, 345.05, 29.93],
      [0.977, 1439.84, 748.96, 575.72, 345.41, 29.98],
    ],
  },
  {
    slide: 8,
    from: [1440.38, 749.19, 576, 345.6, 30],
    to: [864.01, 374.63, 288, 172.8, 0],
    frames: [
      [0.02, 1438.9, 748.21, 575.07, 344.98, 29.92],
      [0.053, 1427.86, 741.02, 569.61, 341.77, 29.34],
      [0.086, 1407.92, 728.07, 559.86, 335.89, 28.31],
      [0.119, 1381.54, 710.91, 546.47, 327.89, 26.93],
      [0.152, 1350.42, 690.63, 530.97, 318.61, 25.32],
      [0.185, 1316.26, 668.42, 513.87, 308.39, 23.54],
      [0.218, 1280.43, 645.12, 496.0, 297.68, 21.68],
      [0.251, 1244.01, 621.45, 477.77, 286.78, 19.78],
      [0.284, 1207.87, 597.96, 459.73, 275.96, 17.9],
      [0.317, 1172.66, 575.07, 442.18, 265.44, 16.07],
      [0.35, 1138.9, 553.13, 425.3, 255.34, 14.31],
      [0.383, 1106.93, 532.34, 409.31, 245.75, 12.65],
      [0.416, 1076.95, 512.86, 394.38, 236.79, 11.08],
      [0.449, 1049.14, 494.79, 380.46, 228.46, 9.64],
      [0.482, 1023.55, 478.17, 367.65, 220.77, 8.3],
      [0.515, 1000.22, 463.01, 356.01, 213.79, 7.09],
      [0.548, 979.11, 449.29, 345.44, 207.48, 5.99],
      [0.581, 960.13, 436.96, 335.99, 201.79, 5.0],
      [0.614, 943.26, 426.0, 327.57, 196.74, 4.12],
      [0.647, 928.39, 416.32, 320.13, 192.28, 3.35],
      [0.68, 915.36, 407.87, 313.62, 188.37, 2.67],
      [0.713, 904.12, 400.56, 307.98, 185.01, 2.09],
      [0.746, 894.52, 394.33, 303.19, 182.1, 1.6],
      [0.779, 886.48, 389.09, 299.15, 179.67, 1.17],
      [0.812, 879.83, 384.78, 295.84, 177.7, 0.83],
      [0.845, 874.55, 381.32, 293.23, 176.09, 0.57],
      [0.878, 870.37, 378.64, 291.13, 174.85, 0.33],
      [0.911, 867.36, 376.67, 289.64, 173.98, 0.17],
      [0.944, 865.39, 375.36, 288.62, 173.31, 0.07],
      [0.977, 864.24, 374.69, 288.07, 173.07, 0.02],
    ],
  },
];

describe('a paired shape moves as PowerPoint’s own movie shows it (run 8, alpha.28)', () => {
  const rect = (id: string, [cx, cy, w, h, turn]: Pose): ShapeElement => ({
    ...shape(id, { frame: box(cx - w / 2, cy - h / 2, w, h) }),
    rotation: turn,
  });
  it.each(RUN8)(
    'slide $slide: centre within 0.5 px, sides within 1 px, turn within 1° on every frame',
    (run) => {
      const from = rect('a', run.from);
      const to = rect('A', run.to);
      for (const [p, cx, cy, w, h, turn] of run.frames) {
        const at = morphElement(from, to, morphMove(p));
        const centre = Math.hypot(
          at.frame.x + at.frame.width / 2 - cx,
          at.frame.y + at.frame.height / 2 - cy,
        );
        expect({ p, centre: centre <= 0.5 }).toEqual({ p, centre: true });
        expect({ p, w: Math.abs(at.frame.width - w) <= 1, h: Math.abs(at.frame.height - h) <= 1 }).toEqual({
          p,
          w: true,
          h: true,
        });
        expect({ p, turn: Math.abs((at.rotation ?? 0) - turn) <= 1 }).toEqual({ p, turn: true });
      }
    },
  );

  it('runs from nothing to whole, never back', () => {
    expect([morphMove(0), morphMove(1), morphMove(-0.5), morphMove(1.5)]).toEqual([0, 1, 0, 1]);
    for (let i = 1; i <= 200; i++)
      expect(morphMove(i / 200)).toBeGreaterThanOrEqual(morphMove((i - 1) / 200));
  });
});

it('a "!!" shape renamed on the next slide is not paired, though nothing else changed (run 8, slide 14)', () => {
  // The owner's movie: "!!box" fades out where it was and "box" fades in, the same rectangle, colour, size and turn.
  const going = shape('a', { name: '!!box', frame: box(1152, 576, 576, 432), rotation: 45, fill: '#ffc000' });
  const coming = shape('A', { name: 'box', frame: box(144, 144, 576, 432), rotation: 45, fill: '#ffc000' });
  expect(morphPairs([going], [coming])).toEqual([]);
});

describe('which Morph pairs Drashti draws as PowerPoint does (alpha.28)', () => {
  const plain = (id: string, more: Partial<ShapeElement> = {}) => shape(id, more);
  it('plain filled rectangles and ellipses, wherever they go, however big, turned or coloured: exact', () => {
    expect(
      morphPairsExact(
        [plain('a', { frame: box(10, 10) }), plain('e', { shape: 'ellipse' })],
        [
          plain('A', { frame: box(500, 300, 300, 200), rotation: 30, fill: '#ffff38' }),
          plain('E', { shape: 'ellipse', frame: box(9, 9, 40, 90) }),
        ],
      ),
    ).toBe(true);
    // No pair at all: nothing moves.
    expect(morphPairsExact([plain('a')], [text('b', 'words')])).toBe(true);
  });
  it('an outline, a gradient, rounded corners, see-through, a flip or words: not yet measured, so not exact', () => {
    const outline = { color: '#000000', width: 2 } as unknown as ShapeElement['outline'];
    for (const more of [
      { outline },
      { gradient: { kind: 'linear' } as unknown as ShapeElement['gradient'] },
      { cornerRadius: 8 },
      { opacity: 0.5 },
      { flipX: true },
    ] satisfies Partial<ShapeElement>[])
      expect(morphPairsExact([plain('a')], [plain('A', { ...more, frame: box(200, 100) })])).toBe(false);
    expect(morphPairsExact([text('a', 'same')], [text('A', 'same', { frame: box(300, 300) })])).toBe(false);
  });
});
