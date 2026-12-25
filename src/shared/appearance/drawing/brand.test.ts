import { describe, expect, it } from 'vitest';
import { contrastRatio, deltaE00, VISIONS } from '../../words/contrast';
import type { Appearance } from '../colours/appearances';
import { BLACK, BUILT_IN, WHITE } from '../colours/appearances';
import { brandGold, GOLD_APART, GOLD_SHADES, goldGrounds, HAIRLINE_ALPHA, tickProblems } from './brand';

import { madeAppearance } from '../colours/derive';
import { hexToOklch } from '../colours/oklch';
import { OWN_SAMPLES } from '../colours/own-samples.fixture';
import { appearanceProblems, DISTANCE_RULES, measureBrand } from '../colours/rules';
import { SIGNAL_MIN } from '../colours/signals';
import { appearanceVars } from '../colours/vars';
import { BRAND } from './wordmark';
import { ZONES } from '../colours/zones';

/*
 * The brand's gold (alpha.28, P12 Signature 3: the carved throne's, from the owner's opening photo): the ticks on the
 * chosen playlist, the open tool and the chosen wallpaper, and the hairlines of the running order's groups and the
 * status bar's top. Brand, never a signal: a tick reads at 3:1 wherever it can sit and is 10 from LIVE, its frame,
 * bhagwa (next) and kesar (a warning) for everyone; where no gold can be, the look keeps its own colour.
 */

const apart = (x: string, y: string) => Math.min(...VISIONS.map((v) => deltaE00(x, y, v)));

describe('the brand’s gold (alpha.28, Signature 3)', () => {
  it('starts from the throne’s gold, the wordmark’s rule, and every shade is that gold’s hue', () => {
    expect(GOLD_SHADES.light[0]).toBe(BRAND.gold.light);
    expect(GOLD_SHADES.dark[0]).toBe(BRAND.gold.dark);
    for (const shade of [...GOLD_SHADES.light, ...GOLD_SHADES.dark]) {
      const c = hexToOklch(shade);
      expect(c.h, shade).toBeGreaterThanOrEqual(70);
      expect(c.h, shade).toBeLessThanOrEqual(90);
      expect(c.c, shade).toBeGreaterThanOrEqual(0.05);
    }
  });

  it('Black and White: the throne’s gold (on White’s cream its next shade), its hairlines half of it, a black ✓ on it', () => {
    expect(brandGold(BLACK)).toEqual({ tick: '#c2a26c', gold: true, on: '#000000', line: '#c2a26c80' });
    // The throne's own #ab8d5c is 2.71:1 on White's light cream (alpha.28; the owner: “this is tooo white”).
    expect(brandGold(WHITE)).toEqual({ tick: '#8c7759', gold: true, on: '#000000', line: '#8c775980' });
    expect(HAIRLINE_ALPHA).toBe(0.5);
  });

  it('is never taken for a signal: 10 from LIVE, its frame, what goes next and a warning, as rules.ts measures', () => {
    expect(GOLD_APART).toEqual(['live', 'live-edge', 'next', 'warning']);
    const pairs = DISTANCE_RULES.map(([, x, y, min]) => `${x}|${y}|${String(min)}`);
    for (const s of GOLD_APART) expect(pairs).toContain(`brand-gold|${s}|${String(SIGNAL_MIN)}`);
  });

  it('a tick reads wherever it can sit: the window’s own surfaces and every zone’s', () => {
    for (const zone of ZONES) expect(goldGrounds(WHITE)).toContain(WHITE.zones[zone].panel);
    const rows = measureBrand(WHITE);
    expect(rows.map((r) => r.min)).toEqual(goldGrounds(WHITE).map(() => 3));
    expect(rows.every((r) => r.ok)).toBe(true);
  });

  it.each([...BUILT_IN, ...OWN_SAMPLES].map((a) => [a.name, a] as const))(
    '%s: its tick at 3:1 on every surface and 10 from every signal; gold, or its own colour where no gold can be',
    (_name, a: Appearance) => {
      const gold = brandGold(a);
      expect(tickProblems(a, gold.tick)).toEqual([]);
      for (const g of goldGrounds(a)) expect(contrastRatio(gold.tick, g)).toBeGreaterThanOrEqual(3);
      for (const s of GOLD_APART) expect(apart(gold.tick, a.colours[s])).toBeGreaterThanOrEqual(SIGNAL_MIN);
      const shades: string[] = [...GOLD_SHADES.light, ...GOLD_SHADES.dark];
      if (gold.gold) {
        expect(shades).toContain(gold.tick);
        expect(gold.line).toBe(`${gold.tick}80`);
      } else {
        // No gold shade holds there: the look's own (its accent, as the open tool's bar was, or its words' grey).
        expect(shades.every((s) => tickProblems(a, s).length > 0)).toBe(true);
        expect([a.colours.accent, a.colours.fg, a.colours.muted, a.colours.faint]).toContain(gold.tick);
        expect(gold.line).toBe(a.colours.line);
      }
      // Its ✓ (the chosen wallpaper's) reads on it.
      expect(contrastRatio(gold.on, gold.tick)).toBeGreaterThanOrEqual(3);
      const vars = appearanceVars(a);
      expect([vars['--brand-gold'], vars['--brand-gold-on'], vars['--brand-gold-line']]).toEqual([
        gold.tick,
        gold.on,
        gold.line,
      ]);
      expect(appearanceProblems(a)).toEqual([]);
    },
  );

  it('one’s own appearances: gold on every accent sampled, so no accent is refused for it', () => {
    for (const base of ['dark', 'light'] as const)
      for (const accent of ['#d0302f', '#16a3a0', '#3a6fd8', '#8e4ec6', '#2f9e44', '#e8590c']) {
        const a = madeAppearance('own-gold', 'Gold', base, accent);
        expect(brandGold(a).gold, `${base} ${accent}`).toBe(true);
        expect(tickProblems(a, brandGold(a).tick)).toEqual([]);
      }
  });
});
