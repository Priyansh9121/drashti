import { describe, expect, it, vi } from 'vitest';
import {
  PHASE2_PACES,
  PHASE2_TRANSITIONS,
  phase2TransitionPace,
} from '../../../../../shared/decks/phase2-transition-registry';
import {
  WORD_MOVES31,
  CATALOGUE_TRANSITIONS,
  TRANSITION_KINDS,
} from '../../../../../shared/slides/transition-registry';
import {
  drawnSlideTransition,
  failedKindsAt,
  resolveTransitionDuration,
  resolveTransitionKind,
} from '../catalogue-motion';
import { catalogueFrame, paintCatalogueLayers } from '../catalogue-paint';
import { curvedEdge31, curvedRise31, curvedSheet31, notCutHere31, sheetPlace31 } from './curved-reveal';
import layerSource from '../../slide/SlideLayerView.tsx?raw';

const hall = { width: 1920, height: 1080 };
const steps = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** A cut on the arc, in the layer's own pixels as it is moved: the arc's four points, and the end it runs to. */
function cutOf(part: { clip: string; transform: string }, size = hall) {
  const pattern = /-?[\d.]+(?=%)/gu;
  const n = (part.clip.match(pattern) ?? []).map(Number);
  const moved = Number(/^translateY\((-?[\d.]+)%\)$/u.exec(part.transform)?.[1] ?? Number.NaN);
  const point = (i: number) => ({
    x: ((n[i] ?? Number.NaN) * size.width) / 100,
    y: (((n[i + 1] ?? Number.NaN) + moved) * size.height) / 100,
  });
  // from, to, the two that bend it, then the two corners it is closed by.
  return {
    count: n.length,
    from: point(0),
    to: point(2),
    one: point(4),
    two: point(6),
    end: point(8),
    moved,
  };
}
/** The arc's height at `t` along it. */
const arcAt = (cut: ReturnType<typeof cutOf>, t: number) => {
  const at = (axis: 'x' | 'y') =>
    (1 - t) ** 3 * cut.from[axis] +
    3 * (1 - t) ** 2 * t * cut.one[axis] +
    3 * (1 - t) * t * t * cut.two[axis] +
    t ** 3 * cut.to[axis];
  return { x: at('x'), y: at('y') };
};

describe('Curved reveal', () => {
  it('came after every kind there was: none changed its number, nor has it since, and it is nobody’s default', () => {
    expect(TRANSITION_KINDS.indexOf('curved-reveal')).toBe(73);
    expect(TRANSITION_KINDS.indexOf('whirlwind')).toBe(71);
    expect(TRANSITION_KINDS.indexOf('universes')).toBe(72);
    expect(CATALOGUE_TRANSITIONS.find((item) => item.kind === 'curved-reveal')).toEqual({
      number: 65,
      kind: 'curved-reveal',
      name: 'Curved reveal',
      durationMs: 900,
    });
    expect(CATALOGUE_TRANSITIONS.find((item) => item.kind === 'whirlwind')?.number).toBe(63);
    expect(PHASE2_TRANSITIONS[46]).toMatchObject({
      kind: 'curved-reveal',
      family: 'Reveal',
      tier: 'pro',
      durationMs: 900,
    });
    expect(PHASE2_PACES.map((pace) => phase2TransitionPace('curved-reveal', pace))).toEqual([540, 900, 1440]);
  });

  it('plays where it was chosen, on a Calm screen too; reduced motion and a weak computer keep Fade', () => {
    expect(WORD_MOVES31).not.toContain('curved-reveal');
    for (const policy of [
      { movement: 'calm', prefersReducedMotion: true },
      { movement: 'bold', prefersReducedMotion: true },
      // Slides drawn in another style than their own (a lower third's), as the Big moments.
      { movement: 'calm', fullSlide: false },
      // No graphics chip, or a slow one: it would move and cut whole slides at every frame.
      { movement: 'calm', weak: true },
      { movement: 'bold', weak: true },
    ] as const) {
      const drawn = resolveTransitionKind('curved-reveal', policy);
      expect(drawn).toBe('dissolve');
      expect(resolveTransitionDuration('curved-reveal', drawn, 1440)).toBe(500);
    }
    // LIVE in the operator window draws no GPU effect, and follows the hall all the same.
    expect(layerSource).toContain('weak: !chip,');
    for (const movement of ['calm', 'bold'] as const) {
      const drawn = resolveTransitionKind('curved-reveal', {
        movement,
        weak: false,
        gpuAvailable: false,
        fullSlide: true,
      });
      expect(drawn).toBe('curved-reveal');
      expect(resolveTransitionDuration('curved-reveal', drawn, 1440)).toBe(1440);
    }
  });

  it('starts softly, never goes back, and lands without a bounce', () => {
    for (const ms of [540, 900, 1440]) {
      const at = steps(0, Math.floor(ms / 10)).map((i) => curvedRise31((i * 10) / ms, ms));
      expect(at[0]).toBe(0);
      expect(curvedRise31(1, ms)).toBe(1);
      const gone = at.slice(1).map((rise, i) => rise - (at[i] ?? 0));
      expect(gone.every((step) => step >= 0)).toBe(true);
      // Less than a hundredth of its way at the very start, and in the last fifth.
      expect(curvedRise31(0.04, ms)).toBeLessThan(0.01);
      expect(curvedRise31(0.8, ms)).toBeGreaterThan(0.99);
      // One push: it only quickens, then only slows (the last step snaps the last half line home).
      const top = gone.indexOf(Math.max(...gone));
      for (const [i, step] of gone.entries()) {
        if (i > 0 && i <= top) expect(step).toBeGreaterThanOrEqual((gone[i - 1] ?? 0) - 1e-9);
        if (i > top && (at[i + 1] ?? 1) < 1) expect(step).toBeLessThanOrEqual((gone[i - 1] ?? 0) + 1e-9);
      }
    }
    expect(curvedRise31(Number.NaN, 900)).toBe(0);
    expect(curvedRise31(-3, 900)).toBe(0);
    expect(curvedRise31(3, 900)).toBe(1);
  });

  it('bows upwards in its middle, most a little before half-way, and is flat at both ends', () => {
    for (const aspect of [9 / 16, 4 / 3, 16 / 9, 21 / 9, 32 / 9]) {
      const edges = steps(0, 200).map((i) => curvedEdge31(i / 200, aspect));
      const bow = edges.map((edge) => edge.middle - edge.side);
      expect(bow[0]).toBe(0);
      expect(bow[200]).toBeCloseTo(0, 9);
      const most = bow.indexOf(Math.max(...bow));
      expect(most / 200).toBeGreaterThan(0.3);
      expect(most / 200).toBeLessThan(0.5);
      expect(bow[most]).toBeGreaterThan(0.11);
      for (const [i, edge] of edges.entries()) {
        expect(edge.middle).toBeLessThanOrEqual(1);
        if (i > 0) expect(edge.middle).toBeGreaterThanOrEqual(edges[i - 1]?.middle ?? 0);
      }
    }
  });

  it('is one arc of a circle past both sides of the screen, cut in the same place on both slides', () => {
    for (const size of [
      { width: 1920, height: 1080 },
      { width: 1440, height: 1080 },
      { width: 3840, height: 1080 },
      { width: 1080, height: 1920 },
    ])
      for (const rise of [0.004, 0.1, 0.3, 0.5, 0.8, 0.97, 0.999]) {
        const { in: next, out: before } = curvedSheet31(rise, size);
        const [a, b] = [cutOf(next, size), cutOf(before, size)];
        expect([a.count, b.count]).toEqual([12, 12]);
        for (const i of steps(0, 20)) {
          const [p, q] = [arcAt(a, i / 20), arcAt(b, i / 20)];
          expect(p.x).toBeCloseTo(q.x, 1);
          expect(Math.abs(p.y - q.y)).toBeLessThan(0.02);
        }
        expect(a.from.x).toBeLessThan(0);
        expect(a.to.x).toBeGreaterThan(size.width);
        // The next slide below it, past the foot of the screen; the one before above it, past the top.
        expect(a.end.y).toBeGreaterThan(size.height);
        expect(b.end.y).toBeLessThan(0);
        // On the circle its shade is drawn about.
        const edge = curvedEdge31(rise, size.width / size.height);
        const bow = (edge.middle - edge.side) * size.height;
        if (bow > 1) {
          const half = (a.to.x - a.from.x) / 2;
          const radius = (half * half + bow * bow) / (2 * bow);
          const centre = a.from.y - bow + radius;
          for (const i of steps(0, 20)) {
            const p = arcAt(a, i / 20);
            expect(Math.abs(Math.hypot(p.x - size.width / 2, p.y - centre) - radius)).toBeLessThan(0.6);
          }
        }
      }
  });

  it('never shows past either slide: each slide’s own edge is always behind the arc', () => {
    for (const i of steps(1, 999)) {
      const sheet = curvedSheet31(i / 1000, hall);
      const { side, middle } = curvedEdge31(i / 1000, 16 / 9);
      // The next slide's top is no lower than the arc's middle; the slide before's foot no higher than the arc's sides.
      expect(cutOf(sheet.in).moved / 100).toBeLessThanOrEqual(1 - middle + 1e-6);
      expect(cutOf(sheet.in).moved).toBeGreaterThanOrEqual(0);
      expect(-cutOf(sheet.out).moved / 100).toBeLessThanOrEqual(side + 1e-6);
      expect(cutOf(sheet.out).moved).toBeLessThanOrEqual(0);
    }
  });

  it('shades the slide before alone, softly, and without a jump as it comes or goes', () => {
    const shadeAt = (rise: number) => curvedSheet31(rise, hall).shade;
    const alphas = (rise: number) =>
      [...shadeAt(rise).background.matchAll(/rgb\(0 0 0 \/ ([\d.]+)\)/gu)].map((match) => Number(match[1]));
    for (const rise of [0.05, 0.3, 0.6, 0.9]) {
      const shade = shadeAt(rise);
      expect(shade.background).toMatch(/^radial-gradient\(circle [\d.]+px at 960px [\d.]+px, transparent /u);
      expect(shade.background + shade.clip + shade.transform).not.toMatch(/blur|filter|NaN|Infinity/u);
      const a = alphas(rise);
      expect(a).toEqual([...a].sort((x, y) => y - x));
      // A few per cent everywhere, and never a black band.
      expect(a.at(-1)).toBeLessThanOrEqual(0.07);
      expect(a[0]).toBeLessThanOrEqual(0.42);
    }
    expect(alphas(0.0005)[0]).toBeLessThan(0.02);
    expect(shadeAt(0.9999).opacity).toBeLessThan(0.01);
    expect(shadeAt(0)).toMatchObject({ opacity: 0, background: '' });
    expect(shadeAt(1)).toMatchObject({ opacity: 0, background: '' });
  });

  it('never lies on the slide coming on, on an upright screen too, where the arc’s circle closes above the foot', () => {
    for (const [width, height] of [
      [1080, 1920],
      [1080, 2160],
      [720, 1920],
      [1920, 1080],
      [1024, 768],
      [1080, 1080],
    ] as const) {
      const size = { width, height };
      const bad: string[] = [];
      for (const i of steps(1, 999)) {
        const { in: next, shade } = curvedSheet31(i / 1000, size);
        const [cx = 0, cy = 0, clear = 0] = (
          /^radial-gradient\(circle [\d.]+px at ([\d.]+)px (-?[\d.]+)px, transparent ([\d.]+)px/u
            .exec(shade.background)
            ?.slice(1) ?? []
        ).map(Number);
        const end = height - Number(/^inset\(0px 0px ([\d.]+)px 0px\)$/u.exec(shade.clip)?.[1] ?? 0);
        const cut = cutOf(next, size);
        // The shade reaches down past the edge everywhere, and never on to what is below it.
        if (end < cut.from.y - 0.01) bad.push(`${String(i)}: cut above the edge`);
        for (const t of steps(0, 40)) {
          const edge = arcAt(cut, t / 40);
          if (edge.x < 0 || edge.x > width) continue;
          // From just under the edge's own soft pixels: a tall slide's steep arc is a circle to half a pixel or so.
          for (let at = edge.y + 2; at < Math.min(height, end); at += 7)
            if (Math.hypot(edge.x - cx, at - cy) > clear + 0.6) bad.push(`${String(i)}: ${String(at)}`);
        }
      }
      expect(bad, `${String(width)} x ${String(height)}`).toEqual([]);
    }
    // Only an upright screen needs it: a wide one keeps the shade whole.
    expect(curvedSheet31(0.5, { width: 1080, height: 1920 }).shade.clip).toMatch(/^inset\(0px 0px [1-9]/u);
    for (const i of steps(1, 999)) expect(curvedSheet31(i / 1000, hall).shade.clip).toBe('');
  });

  it('is the plain Fade on a page whose browser cannot cut its edge: an older phone', () => {
    const drawn = () =>
      drawnSlideTransition({
        fading: true,
        requested: 'curved-reveal',
        requestedMs: 900,
        native: false,
        kirtan: false,
        policy: {
          movement: 'calm',
          prefersReducedMotion: false,
          fullSlide: true,
          failedKinds: failedKindsAt({ gpu: false, kinds: notCutHere31() }, 'a@1'),
        },
      });
    try {
      const supports = vi.fn(() => false);
      vi.stubGlobal('CSS', { supports });
      expect(drawn()).toEqual({ kind: 'dissolve', ms: 500 });
      // Asked about the very cut it draws.
      expect(supports).toHaveBeenCalledWith('clip-path', expect.stringMatching(/^shape\(from .* curve to /u));
      supports.mockReturnValue(true);
      expect(drawn()).toEqual({ kind: 'curved-reveal', ms: 900 });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(layerSource).toContain('kinds: notCutHere31()');
  });

  it('keeps to the slides: a deck’s bars, beside it or above and below, stay as they are', () => {
    const deck = { x: 240, y: 0, width: 1440, height: 1080 };
    const wide = { x: 0, y: 135, width: 1440, height: 810 };
    const small = { width: 1440, height: 1080 };
    expect(sheetPlace31(hall, [deck, deck])).toEqual(deck);
    expect(sheetPlace31(hall, [deck, { x: 0, y: 0, ...hall }])).toEqual({ x: 0, y: 0, ...hall });
    // Cropped to fill, and before anything is measured.
    expect(sheetPlace31(hall, [{ x: 0, y: -180, width: 1920, height: 1440 }])).toEqual({
      x: 0,
      y: 0,
      ...hall,
    });
    expect(sheetPlace31(hall, [undefined])).toEqual({ x: 0, y: 0, ...hall });
    expect(curvedSheet31(0.5, hall, deck).shade.clip).toBe('inset(0px 240px 0px 240px)');
    const sheet = curvedSheet31(0.5, small, wide);
    expect(sheet.shade.clip).toBe('inset(135px 0px 135px 0px)');
    // Neither slide is drawn over the bar it moves toward or from.
    expect(cutOf(sheet.in, small).end.y).toBeCloseTo(945, 1);
    expect(cutOf(sheet.out, small).end.y).toBeCloseTo(135, 1);
  });

  it('paints every layer of a slide alike, and gives everything back at its end and to the next change', () => {
    const element = () => ({ style: {}, querySelectorAll: () => [] }) as unknown as HTMLDivElement;
    const light = element();
    const layers = {
      in: element(),
      out: element(),
      wordsIn: element(),
      wordsOut: element(),
      ornamentsIn: element(),
      ornamentsOut: element(),
      effects: {
        querySelector: (what: string) => (what === '[data-transition-light]' ? light : null),
        querySelectorAll: () => [],
      } as unknown as HTMLDivElement,
    };
    const next = [layers.in, layers.wordsIn, layers.ornamentsIn];
    const before = [layers.out, layers.wordsOut, layers.ornamentsOut];
    const looks = (all: HTMLDivElement[]) =>
      all.map(({ style }) => [style.opacity, style.transform, style.clipPath].join('|'));
    paintCatalogueLayers(layers, 'curved-reveal', 0.3, hall, 900);
    expect(new Set(looks(next)).size).toBe(1);
    expect(new Set(looks(before)).size).toBe(1);
    expect(layers.in.style.clipPath).toMatch(/^shape\(from /u);
    expect(layers.in.style.opacity).toBe('1');
    expect(layers.out.style.opacity).toBe('1');
    // Over the slide before and its words, under the next slide's.
    expect(light.style.zIndex).toBe('1');
    expect([layers.wordsOut.style.zIndex, layers.wordsIn.style.zIndex]).toEqual(['1', '2']);
    // Where the slides stand on the screen is where they are cut.
    const place = { x: 240, y: 0, width: 1440, height: 1080 };
    paintCatalogueLayers(layers, 'curved-reveal', 0.3, { ...hall, placeIn: place, placeOut: place }, 900);
    expect(light.style.clipPath).toBe('inset(0px 240px 0px 240px)');
    // Still waiting for its pictures: the slide before stands whole.
    paintCatalogueLayers(layers, 'curved-reveal', 0, hall, 900);
    expect(looks(before)).toEqual(['1||', '1||', '1||']);
    expect(looks(next)).toEqual(['0||', '0||', '0||']);
    paintCatalogueLayers(layers, 'curved-reveal', 1, hall, 900);
    expect(looks(next)).toEqual(['1||', '1||', '1||']);
    expect(looks(before)).toEqual(['0||', '0||', '0||']);
    expect(light.style.opacity).toBe('0');
    // Half way, another change takes over: nothing of the sheet stays on what it leaves.
    paintCatalogueLayers(layers, 'curved-reveal', 0.3, hall, 900);
    paintCatalogueLayers(layers, 'diamond', 0.2, hall, 800);
    for (const part of [layers.in, layers.out, layers.wordsOut]) {
      expect(part.style.transform).toBe('');
      expect(part.style.clipPath).toBe('');
    }
    expect(light.style).toMatchObject({ opacity: '0', background: '', zIndex: '0' });
  });

  it('draws one moment one way: the same on every screen of a shape, whatever its size, and each time it is asked', () => {
    for (const p of [0.1, 0.3, 0.5, 0.7]) {
      expect(catalogueFrame('curved-reveal', p, hall, 900)).toEqual(
        catalogueFrame('curved-reveal', p, hall, 900),
      );
      const { rise = 0 } = catalogueFrame('curved-reveal', p, hall, 900).sheet ?? {};
      const [large, small] = [curvedSheet31(rise, hall), curvedSheet31(rise, { width: 1280, height: 720 })];
      expect(small.in).toEqual(large.in);
      expect(small.out).toEqual(large.out);
    }
  });
});
