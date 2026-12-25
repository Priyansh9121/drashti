import { describe, expect, it } from 'vitest';
import type { DeckEffect } from './deck';
import {
  deckEdgeShows,
  deckMotionFrame,
  deckPathAt,
  deckWipeClip,
  deckWipeMask,
  settledDeckElements,
} from './deck-motion';
import { deckFromJson } from './deck-schema';
import type { RenderSlide } from '../slides/model';

/*
 * alpha.28, exact motion for every effect the owner's decks use (ECMA-376 Part 1 §19.5, p:timing): a motion path
 * (p:animMotion), Grow/Shrink from one size to another (p:animScale from and to), the text's colour (p:animClr), all as
 * the spec says PowerPoint plays them. PowerPoint's own movie of run 7 then measures them (deck-motion-powerpoint.test.ts).
 */

const slide = { width: 1920, height: 1080 };
const bounds = { x: 100, y: 100, width: 600, height: 400 };

function effect(more: Partial<DeckEffect>): DeckEffect {
  return { shapeId: '7', step: 1, phase: 'in', kind: 'fade', delayMs: 0, durationMs: 600, ...more };
}

const at = (effects: readonly DeckEffect[], step: number, ms: number) =>
  deckMotionFrame(effects, step, ms, bounds, slide);

describe('a motion path (p:animMotion)', () => {
  it('moves the shape from its place along the path, its points shares of the slide, from its start to its end', () => {
    // The owner's Fade with a path from the left (deck13, 39 times): 0.028125 of the slide's width to the left, to its place.
    const along = effect({
      path: [
        [-0.028125, 0],
        [0, 0],
      ],
    });
    expect(at([along], 1, 0)).toMatchObject({ opacity: 0, x: -54, y: 0, moving: true });
    expect(at([along], 1, 300)).toMatchObject({ opacity: 0.5, x: -27, y: 0 });
    expect(at([along], 1, 600)).toMatchObject({ opacity: 1, x: 0, y: 0, moving: false });
    // From below (deck13, 8 times): a thirtieth of the slide's height.
    const rising = effect({
      path: [
        [0, 0.033333],
        [0, 0],
      ],
    });
    expect(at([rising], 1, 0).y).toBeCloseTo(36, 3);
    expect(at([rising], 1, 450).y).toBeCloseTo(9, 3);
    // Its smooth start and end apply to the way as they do to the fade, on the same clock.
    const eased = { ...along, decel: 0.6 };
    const share = at([eased], 1, 300).opacity;
    expect(share).toBeGreaterThan(0.5);
    expect(at([eased], 1, 300).x).toBeCloseTo(-54 * (1 - share), 10);
  });

  it('travels at an even pace along a way of several lines and curves, in slide pixels', () => {
    // 192 px to the right, then 108 px down: 300 px in all.
    const turn = effect({
      phase: 'emphasis',
      kind: 'grow-shrink',
      scale: 1,
      path: [
        [0, 0],
        [0.1, 0],
        [0.1, 0.1],
      ],
    });
    expect(at([turn], 1, 300)).toMatchObject({ x: 150, y: 0 });
    expect(at([turn], 1, 480).x).toBeCloseTo(192, 10);
    expect(at([turn], 1, 480).y).toBeCloseTo(48, 10);
    // A cubic curve (C): half its length is its middle when it is the same either side of it.
    const arch = [
      [0, 0],
      [0, -0.1, 0.1, -0.1, 0.1, 0],
    ];
    expect(deckPathAt(arch, 0, slide)).toEqual([0, 0]);
    const [x, y] = deckPathAt(arch, 0.5, slide);
    expect(x).toBeCloseTo(96, 1);
    expect(y).toBeCloseTo(-81, 1);
    expect(deckPathAt(arch, 1, slide)).toEqual([192, 0]);
  });

  it('holds the path’s end once it has run (fill="hold"), on later clicks and in a still', () => {
    const away = effect({
      phase: 'emphasis',
      kind: 'grow-shrink',
      scale: 1,
      path: [
        [0, 0],
        [0.1, 0.05],
      ],
    });
    expect(at([away], 1, 600)).toMatchObject({ x: 192, y: 54, moving: false });
    expect(at([away], 2, 0)).toMatchObject({ x: 192, y: 54, moving: false });
    // Before it starts the shape rests where it is.
    expect(at([{ ...away, delayMs: 100 }], 1, 50)).toMatchObject({ x: 0, y: 0, nextAt: 100 });
    const still: RenderSlide = {
      id: 'placeholder-slide',
      ...slide,
      background: null,
      elements: [
        {
          id: 'placeholder-card',
          kind: 'image',
          frame: { ...bounds },
          mediaId: 'placeholder-image',
          fit: 'fit',
          sourceShapeId: '7',
        },
      ],
    };
    const motion = { effects: [away], stepsMs: [0, 600], approximate: false };
    expect(settledDeckElements(still, motion, 0)[0]?.frame).toEqual(bounds);
    expect(settledDeckElements(still, motion, 1)[0]?.frame).toEqual({ ...bounds, x: 292, y: 154 });
  });

  it('is kept with a stored deck, and a path that is not one is refused', () => {
    const along = effect({
      path: [
        [-0.028125, 0],
        [0, 0],
        [0, 0.1, 0.1, 0.1, 0.1, 0],
      ],
    });
    const deck = {
      steps: [],
      media: [],
      motion: { effects: [along], stepsMs: [0, 600], approximate: false },
    };
    expect(deckFromJson(JSON.stringify(deck))?.motion?.effects).toEqual([along]);
    for (const path of [
      [[0, 0]],
      [
        [0, 0, 1],
        [1, 1],
      ],
      [
        [0, 0],
        [1, 1, 1],
      ],
      [
        [0, 0],
        [Number.NaN, 1],
      ],
    ])
      expect(
        deckFromJson(JSON.stringify({ ...deck, motion: { ...deck.motion, effects: [{ ...along, path }] } })),
        JSON.stringify(path),
      ).toBeNull();
  });
});

describe('Grow/Shrink from one size to another (p:animScale from and to)', () => {
  it('grows from its own size to the size it is going to, or from a size it starts at', () => {
    // The owner's slow Grow (deck13, 5 times): 100 % to 104 % over 8 s, decelerating over its second half.
    const grow = effect({
      phase: 'emphasis',
      kind: 'grow-shrink',
      scale: 1.04,
      durationMs: 8000,
      decel: 0.5,
    });
    expect(at([grow], 1, 0).scale).toBe(1);
    expect(at([grow], 1, 8000)).toMatchObject({ scale: 1.04, moving: false });
    expect(at([grow], 2, 0).scale).toBe(1.04);
    // From 50 % to 150 %: it starts at half its size the moment it begins, and before then rests at its own.
    const from = effect({ phase: 'emphasis', kind: 'grow-shrink', scale: 1.5, scaleFrom: 0.5, delayMs: 100 });
    expect(at([from], 1, 50).scale).toBe(1);
    expect(at([from], 1, 100).scale).toBe(0.5);
    expect(at([from], 1, 400).scale).toBe(1);
    expect(at([from], 1, 700).scale).toBe(1.5);
    const deck = { steps: [], media: [], motion: { effects: [from], stepsMs: [0, 700], approximate: false } };
    expect(deckFromJson(JSON.stringify(deck))?.motion?.effects).toEqual([from]);
  });
});

describe('the text’s colour (p:animClr on style.color)', () => {
  it('goes from the text’s own colour to the colour given, and back with autoReverse, as the share says', () => {
    // The owner's Pulse (deck13, 13 times): to 103 % and to a colour, there and back, 300 ms each way.
    const pulse = effect({
      phase: 'emphasis',
      kind: 'grow-shrink',
      scale: 1.03,
      color: 'FFE3B0',
      autoReverse: true,
    });
    expect(at([pulse], 1, 0).color).toEqual({ to: 'FFE3B0', share: 0 });
    expect(at([pulse], 1, 150).color).toEqual({ to: 'FFE3B0', share: 0.5 });
    expect(at([pulse], 1, 300).color).toEqual({ to: 'FFE3B0', share: 1 });
    expect(at([pulse], 1, 450).color).toEqual({ to: 'FFE3B0', share: 0.5 });
    expect(at([pulse], 1, 600)).toMatchObject({ color: null, scale: 1, moving: false });
    // Held at the colour when it does not go back (fill="hold").
    const held = { ...pulse, autoReverse: undefined };
    expect(at([held], 2, 0).color).toEqual({ to: 'FFE3B0', share: 1 });
    expect(at([{ ...held, delayMs: 100 }], 1, 50).color).toBeNull();
    const deck = {
      steps: [],
      media: [],
      motion: { effects: [pulse], stepsMs: [0, 600], approximate: false },
    };
    expect(deckFromJson(JSON.stringify(deck))?.motion?.effects).toEqual([pulse]);
    expect(
      deckFromJson(
        JSON.stringify({ ...deck, motion: { ...deck.motion, effects: [{ ...pulse, color: 'red' }] } }),
      ),
    ).toBeNull();
  });

  it('draws a held colour into a still: each run’s own colour, or the box’s, mixed in sRGB as the share says', () => {
    const recolour = effect({ phase: 'emphasis', kind: 'grow-shrink', scale: 1, color: 'FFFFFF' });
    const still: RenderSlide = {
      id: 'placeholder-slide',
      ...slide,
      background: null,
      elements: [
        {
          id: 'placeholder-words',
          kind: 'text',
          frame: { ...bounds },
          text: 'Placeholder words',
          lang: null,
          style: {
            fontFamily: null,
            fontSize: 40,
            fontWeight: 400,
            color: '#000000',
            align: 'left',
            verticalAlign: 'top',
            lineHeight: 1.2,
            shadow: false,
          },
          runs: [{ text: 'Placeholder ', color: '#FF0000' }, { text: 'words' }],
          sourceShapeId: '7',
        },
      ],
    };
    const motion = { effects: [recolour], stepsMs: [0, 600], approximate: false };
    expect(settledDeckElements(still, motion, 0)[0]).toEqual(still.elements[0]);
    const [words] = settledDeckElements(still, motion, 1);
    expect(words?.kind === 'text' ? words.runs?.map((run) => run.color) : null).toEqual([
      'rgb(255 255 255)',
      'rgb(255 255 255)',
    ]);
  });
});

describe('a Wipe as PowerPoint draws it (its own movie of run 7, 11 Dec 2026)', () => {
  const wipe = (direction: DeckEffect['direction'], phase: DeckEffect['phase'] = 'in') =>
    effect({ kind: 'wipe', direction, phase, durationMs: 400 });

  it('comes in travelling its way with a soft edge 0.142 of the way wide, its middle running evenly from half that before the box to half past it', () => {
    // Drashti's direction is the way the edge travels: 'left' comes in from the box's right side (PowerPoint's
    // wipe(right), its "From Right").
    const half = at([wipe('left')], 1, 200).wipe;
    expect(deckEdgeShows(half, 1, 0)).toBe(1);
    expect(deckEdgeShows(half, 0.142, 0.7)).toBeCloseTo(1, 10);
    expect(deckEdgeShows(half, 0, 0)).toBeCloseTo(0.5, 10);
    expect(deckEdgeShows(half, -0.142, -0.7)).toBeCloseTo(0, 10);
    expect(deckEdgeShows(half, -1, 0)).toBe(0);
    expect(deckEdgeShows(at([wipe('left')], 1, 0).wipe, 1, 0)).toBe(0);
    expect(at([wipe('left')], 1, 400).wipe).toBeNull();
    // 'up' comes in from the bottom; a quarter of the way through, the edge's middle is 0.142 × 0.75 short of the top.
    const rising = at([wipe('up')], 1, 100).wipe;
    expect(deckEdgeShows(rising, 0, 1)).toBe(1);
    expect(deckEdgeShows(rising, 0, 0.5)).toBeCloseTo(0.25, 10);
    expect(deckEdgeShows(rising, 0, -1)).toBe(0);
    // Any other wipe, or none, shows the box whole.
    expect(deckEdgeShows(null, -1, -1)).toBe(1);
  });

  it('hides first the side its edge leaves from as it exits', () => {
    const leaving = at([wipe('up', 'out')], 1, 200).wipe;
    expect(deckEdgeShows(leaving, 0, -1)).toBe(0);
    expect(deckEdgeShows(leaving, 0, 0)).toBeCloseTo(0.5, 10);
    expect(deckEdgeShows(leaving, 0, 1)).toBe(1);
  });

  it('is drawn as a mask, never a clip, its edge where it falls across a group’s separately drawn part', () => {
    const half = at([wipe('left')], 1, 200).wipe;
    expect(deckWipeClip(half, bounds, bounds)).toBe('');
    expect(deckWipeMask(half, bounds, bounds)).toBe(
      'linear-gradient(to right, rgb(0 0 0 / 0) 42.9%, rgb(0 0 0 / 1) 57.1%)',
    );
    expect(deckWipeMask(half, bounds, { ...bounds, x: 300, width: 200 })).toBe(
      'linear-gradient(to right, rgb(0 0 0 / 0) 28.7%, rgb(0 0 0 / 1) 71.3%)',
    );
    expect(deckWipeMask(at([wipe('right')], 1, 200).wipe, bounds, bounds)).toBe(
      'linear-gradient(to left, rgb(0 0 0 / 0) 42.9%, rgb(0 0 0 / 1) 57.1%)',
    );
    expect(deckWipeMask(at([wipe('up')], 1, 100).wipe, bounds, bounds)).toBe(
      'linear-gradient(to bottom, rgb(0 0 0 / 0) 71.45%, rgb(0 0 0 / 1) 85.65%)',
    );
    expect(deckWipeMask(at([wipe('left')], 1, 400).wipe, bounds, bounds)).toBe('');
  });
});

describe('the owner’s own effects as PowerPoint’s movie of run 7 shows them (11 Dec 2026)', () => {
  /*
   * PowerPoint's own movie of run 7 (the owner's, 10 Dec 2026: ~/Desktop/import28-ref/to-export/run7-effects-timed.mp4),
   * measured frame by frame by a28-import-fid (reports/import28/fidelity.md, its Red list): one effect per slide on a
   * box 160 × 96 at (80, 42) of a 320 × 180 slide. A sample is one frame: its time after the click, the box's centre and
   * size (√12 × its spread along each axis) and how much of it shows (its opacity times its area, as a share of the
   * box's own). Drashti's pose at the same moment, measured the same way, must be within half a pixel (its centre), a
   * pixel (its size) and 3 % of the box.
   */
  const box = { x: 80, y: 42, width: 160, height: 96 };
  const screen = { width: 320, height: 180 };
  type Sample = [ms: number, cx: number, cy: number, w: number, h: number, shows: number];
  const one = (more: Partial<DeckEffect>): DeckEffect => effect({ shapeId: '2', ...more });

  /** Drashti's pose of the box at `ms`: what shows of it across a grid of its own (u, v), moved and sized. */
  function pose(drawn: DeckEffect, ms: number, on = box, size = screen) {
    const frame = deckMotionFrame([drawn], 1, ms, on, size);
    const steps = 160;
    const [mx, my] = [on.x + on.width / 2, on.y + on.height / 2];
    let weight = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let syy = 0;
    for (let i = 0; i < steps; i += 1)
      for (let j = 0; j < steps; j += 1) {
        const [u, v] = [-1 + (2 * (i + 0.5)) / steps, -1 + (2 * (j + 0.5)) / steps];
        const shows = deckEdgeShows(frame.wipe, u, v);
        const [x, y] = [(u * on.width) / 2, (v * on.height) / 2];
        weight += shows;
        sx += shows * x;
        sy += shows * y;
        sxx += shows * x * x;
        syy += shows * y * y;
      }
    const [cx, cy] = weight > 0 ? [sx / weight, sy / weight] : [0, 0];
    const spread = (squares: number, middle: number) =>
      Math.sqrt(12 * Math.max(0, squares / weight - middle ** 2));
    return {
      cx: mx + frame.x + cx * frame.scale,
      cy: my + frame.y + cy * frame.scale,
      w: weight > 0 ? spread(sxx, cx) * frame.scale : 0,
      h: weight > 0 ? spread(syy, cy) * frame.scale : 0,
      shows: (frame.opacity * frame.scale ** 2 * weight) / steps ** 2,
    };
  }

  function expectLikePowerPoint(drawn: DeckEffect, samples: readonly Sample[], on = box): void {
    for (const [ms, cx, cy, w, h, shows] of samples) {
      const like = pose(drawn, ms, on);
      const moment = `${String(ms)} ms after the click`;
      expect(Math.hypot(like.cx - cx, like.cy - cy), `${moment}: centre`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(like.w - w), `${moment}: width`).toBeLessThanOrEqual(1);
      expect(Math.abs(like.h - h), `${moment}: height`).toBeLessThanOrEqual(1);
      expect(Math.abs(like.shows - shows), `${moment}: how much shows`).toBeLessThanOrEqual(0.03);
    }
  }

  it('fades in along a short path from the left', () => {
    expectLikePowerPoint(
      one({
        decel: 0.6,
        path: [
          [-0.028125, 0],
          [0, 0],
        ],
      }),
      [
        [61.7, 152.42, 89.98, 160.15, 96.01, 0.1554],
        [193.3, 155.3, 90, 160.02, 96.04, 0.4613],
        [326.7, 157.94, 90.02, 160.02, 96.06, 0.7577],
        [458.3, 159.66, 90, 160.02, 96.03, 0.9661],
      ],
    );
  });

  it('grows evenly to 104 % over 8 s and holds it', () => {
    expectLikePowerPoint(
      one({ kind: 'grow-shrink', phase: 'emphasis', scale: 1.04, durationMs: 8000, decel: 0.5 }),
      [
        [1018.3, 160.13, 90, 161.01, 96.69, 1.0132],
        [4021.7, 160.13, 90.01, 164.35, 98.68, 1.0555],
        [7025, 160.13, 90.13, 166.34, 99.68, 1.0791],
      ],
    );
  });

  it('pulses to 103 % and back', () => {
    const pulse = {
      kind: 'grow-shrink',
      phase: 'emphasis',
      scale: 1.03,
      durationMs: 600,
      decel: 0.5,
    } as const;
    expectLikePowerPoint(one({ ...pulse, autoReverse: true, color: 'FFE3B0' }), [
      [95, 160, 90, 162.01, 97.36, 1.0266],
      [293.3, 160, 90.13, 164.69, 99.02, 1.0613],
      [491.7, 160, 90, 162.36, 97.35, 1.0287],
    ]);
  });

  it('wipes in from the right with PowerPoint’s soft edge', () => {
    expectLikePowerPoint(one({ kind: 'wipe', direction: 'left', durationMs: 450, decel: 0.6 }), [
      [61.7, 226.84, 90, 29.2, 96.01, 0.1537],
      [161.7, 198.79, 90, 83.47, 96.02, 0.512],
      [260, 171.86, 90, 136.92, 96.02, 0.8498],
    ]);
  });

  it('zooms in from 95 % as it fades in', () => {
    expectLikePowerPoint(one({ kind: 'zoom', fade: true, scale: 0.95, durationMs: 500, decel: 0.6 }), [
      [95, 160.15, 89.99, 154.34, 92.65, 0.244],
      [226.7, 160.02, 90.13, 157.33, 94.36, 0.6238],
      [360, 160, 90.14, 159.34, 95.68, 0.9248],
    ]);
  });

  describe('and of run 8 (the owner’s export, 11 Dec 2026 18:03)', () => {
    /*
     * ~/Desktop/import28-ref/to-export/run8-split-morph.mp4, measured frame by frame by this chat the same way (decoded as
     * BT.709, as PowerPoint wrote it): a red box 96 × 57.6 at (112, 61.2) of the 320 × 180 slide, each effect 400 ms after
     * its slide starts (the click fits at +397 to +410 ms). Samples are the movie's own frames, as measured.
     */
    const run8 = { x: 112, y: 61.2, width: 96, height: 57.6 };

    it('wipes out from the bottom and from the left: the side its filter names hidden first, evenly, soft-edged', () => {
      // Slide 10, wipe(down) "From Bottom", and slide 11, wipe(left) "From Left": 1 s, no easing. Every frame of both
      // (28 each) is within 0.12 px (centre), 0.27 px (size) and 0.2 % (shows) of Drashti's.
      const exit = (direction: 'down' | 'left') =>
        one({ kind: 'wipe', phase: 'out', direction, durationMs: 1000 });
      expectLikePowerPoint(
        exit('down'),
        [
          [64, 160, 89.6, 96, 56.66, 0.9808],
          [195.7, 160, 85.73, 96, 49.1, 0.8453],
          [460.7, 160, 77.13, 95.99, 32.01, 0.5458],
          [690.7, 160, 69.61, 96, 17.25, 0.2825],
          [855.7, 160, 64.51, 95.99, 7.67, 0.0948],
        ],
        run8,
      );
      expectLikePowerPoint(
        exit('left'),
        [
          [64.3, 160.9, 90.13, 94.3, 57.67, 0.9805],
          [196, 167.27, 90.13, 81.84, 57.66, 0.8465],
          [459.3, 181.65, 90.14, 53.26, 57.66, 0.5458],
          [691, 194.14, 90.14, 28.73, 57.66, 0.2831],
          [856, 202.53, 90.17, 13.06, 57.6, 0.0954],
        ],
        run8,
      );
    });

    it('turns the Pulse’s words to its colour and back on the Pulse’s own clock', () => {
      // Slide 9: the owner's Pulse (deck13's own XML) on a box with white words. The words' colour each frame, as a share
      // of the way to FFE3B0: summed over the words, whose mix with the red keeps (B − red) / (G − red) at their own
      // colour's, so their edges and growth do not count. Its peak in the movie is 94 % of FFE3B0 as decoded, within the
      // codec's colour (white itself decodes 1.3 % off), so shares are of that peak; H.264's colour on 40 pt words moves
      // each frame by up to 0.1 of a share.
      const pulse = one({
        kind: 'grow-shrink',
        phase: 'emphasis',
        scale: 1.03,
        color: 'FFE3B0',
        autoReverse: true,
        durationMs: 600,
        decel: 0.5,
      });
      const movie: readonly (readonly [ms: number, share: number])[] = [
        [18.8, 0.09],
        [52.2, 0.225],
        [85.5, 0.335],
        [118.8, 0.486],
        [152.2, 0.773],
        [183.8, 0.842],
        [217.2, 0.94],
        [250.5, 0.947],
        [283.8, 0.962],
        [317.2, 0.959],
        [348.8, 0.955],
        [382.2, 0.909],
        [415.5, 0.884],
        [448.8, 0.692],
        [482.2, 0.544],
        [513.8, 0.382],
        [547.2, 0.248],
        [580.5, 0.022],
        [613.8, 0.01],
      ];
      for (const [ms, share] of movie)
        expect(
          Math.abs((deckMotionFrame([pulse], 1, ms, run8, screen).color?.share ?? 0) - share),
          `${String(ms)} ms after the click`,
        ).toBeLessThanOrEqual(0.1);
    });
  });
});
