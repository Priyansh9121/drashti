import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { APPROVED_COLOURS_30, approvedConsoleVars30 } from '../../../shared/appearance/approved-look30';
import type * as LookMotionModule from './LookMotion';
import { BLAZE, MovingLight31, POOLS } from './MovingLight31';

/*
 * The owner's "rich movable colours" (23 Dec 2026): pools of a colour's own light drift behind the panels. Here they are
 * followed for three hours in four sizes of window, with the window's own numbers, to where they meet: at the strongest
 * meeting of all, the words on the glass over them still read 7 to 1, and quiet ones too. The colours' generator does the
 * same sums; `w1` (a panel) and `wbg` (the bare ground) in approved-colours30.json are what it found, and the window
 * chooses its quiet words by them.
 */

const shown = vi.hoisted(() => ({ look: [] as string[], now: 'moving' }));
vi.mock('./LookMotion', async (original) => ({
  ...(await original<typeof LookMotionModule>()),
  useLookMoving: () => shown,
}));
afterEach(() => {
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
      // As MovingLight31.tsx's place() has them.
      const at = pools.map((p, n) => ({
        x: ((p.x + p.dx * Math.sin((s / p.a) * 2 * Math.PI + n * 2)) * wide) / 100,
        y: ((p.y + p.dy * Math.cos((s / p.b) * 2 * Math.PI + n)) * high) / 100,
        r: (p.r * Math.max(wide, high)) / 100,
      }));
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
const QUIET = 4.5;

describe('the moving light at its strongest', () => {
  const together = { three: meetings(POOLS, 4), five: meetings(BLAZE, 9) };

  it('is behind the eighteen Ultra Pro Max and Extreme master colours, five lights in the five', () => {
    expect(five.map((c) => c.id)).toEqual(['s71', 's72', 's73', 's74', 's75']);
    expect(lit.filter((c) => !five.includes(c)).every((c) => c.group === 'Extreme master')).toBe(true);
    expect(lit).toHaveLength(18);
    for (const c of APPROVED_COLOURS_30)
      if (!lit.includes(c)) expect([c.t.pa, c.t.w1, c.t.wbg], c.id).toEqual(['100%', c.t.s1, c.t.bg]);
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
      // In a blaze the middle is glass too (light31.css): no word is ever on the bare ground.
      const under = blaze ? behind : light;
      least.ground = Math.min(least.ground, contrast(words, under));
      least.quietGround = Math.min(least.quietGround, contrast(quiet.ground, under));
    }
    expect(least.panel, 'words on the glass').toBeGreaterThanOrEqual(WORDS);
    expect(least.ground, 'words over the light itself').toBeGreaterThanOrEqual(WORDS);
    expect(least.quietPanel, 'quiet words on the glass').toBeGreaterThanOrEqual(QUIET);
    expect(least.quietGround, 'quiet words over the light itself').toBeGreaterThanOrEqual(QUIET);
    // The colour's own worst case is this one: never a kinder one, or the quiet words chosen by it would be too quiet.
    expect(contrast(words, channels(t.w1)), 'w1').toBeCloseTo(least.panel, 1);
    expect(contrast(words, channels(t.wbg)), 'wbg').toBeCloseTo(least.ground, 1);
    expect(least.quietPanel, 'the quiet words are chosen to read as the others').toBeGreaterThan(WORDS - 0.1);
    expect(least.quietGround).toBeGreaterThan(WORDS - 0.1);
  });
});

describe('the moving light’s own layers', () => {
  const draw = () => renderToStaticMarkup(createElement(MovingLight31));

  it('draws three pools and one curved line, five and a run along the metal in a blaze, and nothing in any other', () => {
    expect(draw()).toBe('');
    shown.look = ['sweep'];
    expect(draw()).toBe('');
    shown.look = ['light', 'sweep'];
    expect(draw().match(/data-pool31="/gu)).toHaveLength(3);
    expect(draw()).toContain('data-arc31');
    expect(draw()).not.toContain('data-run31');
    shown.look = ['light', 'blaze', 'sweep'];
    expect(draw().match(/data-pool31="/gu)).toHaveLength(5);
    expect(draw()).toContain('data-run31');
  });

  it('is decoration only: hidden from a screen reader, inert, and no press ever lands on it', () => {
    shown.look = ['light', 'blaze', 'sweep'];
    const layers = [...draw().matchAll(/<div\b[^>]*class="light31"[^>]*>/gu)].map(([tag]) => tag);
    expect(layers).toHaveLength(2);
    for (const tag of layers) {
      expect(tag).toContain('aria-hidden="true"');
      expect(tag).toMatch(/\binert\b/u);
    }
    const css = readFileSync(join(__dirname, '../styles/light31.css'), 'utf8');
    expect(css).toMatch(/\.light31 \{[^}]*z-index: 0;[^}]*pointer-events: none;/u);
    // Everything in the window stands over it, but for the line that runs along the metal, which is 2 px of the bar's edge.
    expect(css).toMatch(/& > :not\(\.light31\) \{\s*position: relative;\s*z-index: 1;/u);
    expect(css).toMatch(/\.light31\[data-run31\] \{[^}]*height: 2px;/u);
  });
});
