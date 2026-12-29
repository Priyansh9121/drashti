import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  APPROVED_COLOURS_30,
  approvedConsoleVars30,
  VEIL31,
} from '../../../shared/appearance/colours/approved-look';
import type * as LookMotionModule from './LookMotion';
import { rootFacts } from './LookMotion';
import { BLAZE, MovingLight31, poolAt31, POOLS, restingLight31 } from './MovingLight';

/*
 * The owner's "rich movable colours" (23 Dec 2026): pools of a colour's own light drift behind the panels. Here they are
 * followed for three hours in four sizes of window, with the window's own movement (poolAt31), to where they meet: at the
 * strongest meeting of all, the words on the glass over them still read 7 to 1, and so do the quiet ones, which stay the
 * quieter (console-board.test.ts). `w1` (a panel) and `wbg` (the ground of the middle, through its veil) in
 * approved-colours30.json are the same sums, and the window chooses its quiet words by them.
 */

const shown = vi.hoisted(() => ({ look: [] as string[], now: 'moving', weak: false }));
vi.mock('./LookMotion', async (original) => ({
  ...(await original<typeof LookMotionModule>()),
  useLookMoving: () => shown,
}));
afterEach(() => {
  vi.unstubAllGlobals();
  shown.look = [];
});

type Rgb = readonly [number, number, number];
const channels = (hex: string): Rgb =>
  [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as unknown as Rgb;
const mixed = (top: Rgb, strength: number, under: Rgb): Rgb =>
  top.map((c, i) => Math.round(c * strength + (under[i] ?? 0) * (1 - strength))) as unknown as Rgb;
const brightness = (colour: Rgb): number => {
  const [r = 0, g = 0, b = 0] = colour.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb): number => {
  const [x, y] = [brightness(a), brightness(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const see = (rgba: string): { colour: Rgb; strength: number } => {
  const [r = 0, g = 0, b = 0, strength = 1] = (rgba.match(/[\d.]+/gu) ?? []).map(Number);
  return { colour: [r, g, b], strength };
};

type Pools = readonly Readonly<Record<'x' | 'y' | 'dx' | 'dy' | 'a' | 'b' | 'r', number>>[];

/**
 * How strong each pool is, together, wherever two of them meet (at their middles and between), in every size of window,
 * over three hours: each set once, to a twentieth, rounded up.
 */
function meetings(pools: Pools, everySeconds: number): number[][] {
  const seen = new Set<string>();
  const windows = [
    [1024, 700],
    [1440, 900],
    [1920, 1080],
    [1920, 1200],
  ] as const;
  for (const [wide, high] of windows)
    for (let s = 0; s < 3 * 3600; s += everySeconds) {
      const at = pools.map((p, n) => {
        const { x, y } = poolAt31(p, s, n);
        return { x: (x * wide) / 100, y: (y * high) / 100, r: (p.r * Math.max(wide, high)) / 100 };
      });
      for (const one of at)
        for (const other of at)
          for (const part of [0, 0.25, 0.5]) {
            const x = Math.min(Math.max(one.x + (other.x - one.x) * part, 0), wide);
            const y = Math.min(Math.max(one.y + (other.y - one.y) * part, 0), high);
            seen.add(
              at.map((p) => Math.ceil(Math.max(0, 1 - Math.hypot(x - p.x, y - p.y) / p.r) * 20)).join(','),
            );
          }
    }
  return [...seen].map((key) => key.split(',').map((v) => Number(v) / 20));
}

const lit = APPROVED_COLOURS_30.filter((c) => c.t.p1 !== 'transparent');
const five = lit.filter((c) => c.t.p4 !== 'transparent');
const WORDS = 7;

describe('the moving light at its strongest', () => {
  const together = { three: meetings(POOLS, 4), five: meetings(BLAZE, 9) };

  it('is behind Palace Sunrise, with five lights, and the thirteen of Jewels and metals', () => {
    expect(five.map((c) => c.id)).toEqual(['s75']);
    expect(lit.filter((c) => !five.includes(c)).every((c) => c.group === 'Jewels and metals')).toBe(true);
    expect(lit).toHaveLength(14);
    // Nor behind the ones of glass, whose silk is still: `w1` is a pane where that silk is hardest on its words.
    for (const c of APPROVED_COLOURS_30.filter((other) => !lit.includes(other))) {
      if (!('mat' in c.t)) expect([c.t.pa, c.t.w1, c.t.wbg], c.id).toEqual(['100%', c.t.s1, c.t.bg]);
      else {
        expect(c.t.run, c.id).toBe('transparent,transparent');
        for (const ground of [c.t.w1, c.t.wbg])
          expect(contrast(channels(c.t.tx), channels(ground)), c.id).toBeGreaterThanOrEqual(WORDS);
      }
    }
  });

  it.each(lit.map((c) => [`${c.id} ${c.name}`, c] as const))('%s: every word still reads', (_, c) => {
    const { t } = c;
    const vars = approvedConsoleVars30(t);
    const blaze = five.includes(c);
    const pools = [t.p1, t.p2, t.p3, t.p4, t.p5].slice(0, blaze ? 5 : 3).map(see);
    const [ground, panel, words] = [t.bg, t.s1, t.tx].map(channels) as [Rgb, Rgb, Rgb];
    const glass = Number.parseFloat(t.pa) / 100;
    const quiet = {
      panel: channels(vars['--console-quiet-s1'] ?? ''),
      ground: channels(vars['--console-quiet-bg'] ?? ''),
    };
    const least = { panel: 99, ground: 99, quietPanel: 99, quietGround: 99 };
    for (const strengths of together[blaze ? 'five' : 'three']) {
      let light = ground;
      // One pool over the other, as the window draws them, each whole (a blaze's swell only ever takes from it).
      strengths.forEach((strength, n) => {
        const pool = pools[n];
        if (pool) light = mixed(pool.colour, pool.strength * strength, light);
      });
      const behind = mixed(panel, glass, light);
      least.panel = Math.min(least.panel, contrast(words, behind));
      least.quietPanel = Math.min(least.quietPanel, contrast(quiet.panel, behind));
      // The middle: the ground's own veil over the light, or in a blaze glass too. No word is ever on the bare light.
      const under = blaze ? behind : mixed(ground, VEIL31 / 100, light);
      least.ground = Math.min(least.ground, contrast(words, under));
      least.quietGround = Math.min(least.quietGround, contrast(quiet.ground, under));
    }
    expect(least.panel, 'words on the glass').toBeGreaterThanOrEqual(WORDS);
    expect(least.ground, 'words in the middle').toBeGreaterThanOrEqual(WORDS);
    expect(least.quietPanel, 'quiet words on the glass').toBeGreaterThanOrEqual(WORDS);
    expect(least.quietGround, 'quiet words in the middle').toBeGreaterThanOrEqual(WORDS);
    expect(contrast(quiet.panel, panel), 'quiet words without the light').toBeGreaterThanOrEqual(WORDS);
    expect(contrast(quiet.ground, ground)).toBeGreaterThanOrEqual(WORDS);
    // The colour's own worst case is this one: never a kinder one, or the quiet words chosen by it would be too quiet.
    expect(contrast(words, channels(t.w1)), 'w1').toBeCloseTo(least.panel, 1);
    expect(contrast(words, channels(t.wbg)), 'wbg').toBeCloseTo(least.ground, 1);
  });
});

describe('the moving light’s own layers', () => {
  const draw = () => renderToStaticMarkup(createElement(MovingLight31));

  it('draws three pools and one curved line, five and a run along the metal in a blaze, and nothing in any other', () => {
    expect(draw()).toBe('');
    shown.look = ['sweep'];
    expect(draw()).toBe('');
    shown.look = ['light', 'sweep'];
    expect(draw().match(/data-pool="/gu)).toHaveLength(3);
    expect(draw()).toContain('data-arc');
    expect(draw()).not.toContain('data-run31');
    shown.look = ['light', 'blaze', 'sweep'];
    expect(draw().match(/data-pool="/gu)).toHaveLength(5);
    expect(draw()).toContain('data-run31');
  });

  it('is decoration only: hidden from a screen reader, and inert (its place under everything: console-board.test.ts)', () => {
    shown.look = ['light', 'blaze', 'sweep'];
    const layers = [...draw().matchAll(/<div\b[^>]*class="light31"[^>]*>/gu)].map(([tag]) => tag);
    expect(layers).toHaveLength(2);
    for (const tag of layers) {
      expect(tag).toContain('aria-hidden="true"');
      expect(tag).toMatch(/\binert\b/u);
    }
  });

  it('rests as one ground where its pools stood, the last on top, each as strong as it was', () => {
    const { x, y } = poolAt31(POOLS[1], 7, 1);
    const inks = [
      { ink: 'rgb(10, 20, 30)', seen: 1 },
      { ink: 'rgba(40, 50, 60, 0.5)', seen: 0.6 },
    ];
    const ground = restingLight31(POOLS, 7, inks).split(/, (?=radial)/u);
    expect(ground).toHaveLength(2);
    expect(ground[0]).toBe(
      `radial-gradient(circle 36vmax at ${x.toFixed(2)}vw ${y.toFixed(2)}vh, rgba(40, 50, 60, 0.3000), rgba(40, 50, 60, 0))`,
    );
    expect(ground[1]).toContain('rgba(10, 20, 30, 1.0000)');
  });

  it('knows a computer that draws slowly', () => {
    const weak = (perf?: string) => {
      vi.stubGlobal('document', { documentElement: { dataset: perf === undefined ? {} : { perf } } });
      return rootFacts().weak;
    };
    expect([weak('light'), weak('minimal'), weak('capable'), weak()]).toEqual([true, true, false, false]);
  });
});
