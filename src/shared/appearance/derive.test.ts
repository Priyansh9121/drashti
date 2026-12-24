import { describe, expect, it } from 'vitest';
import { type AppearanceBase, COLOUR_TOKENS } from './appearances';
import {
  checkAccent,
  deriveAppearance,
  deriveColours,
  madeAppearance,
  neverWanted31,
  ownFamily31,
} from './derive';
import { hexToOklch, oklchToHex } from './oklch';
import { appearanceProblems, decorationLacks } from './rules';

/*
 * A person's own appearance, worked out from a base and an accent (Session 40): over a sweep of accents on both
 * bases, every appearance worked out meets every rule (rules.ts), or is refused in plain words with the nearest
 * accent that does; only a primary too close to a state is ever refused (the rest is always made to pass); and
 * an accent close to LIVE is refused. Made-up colours only.
 */

/** Accents round the colour wheel: 24 hues, three lightnesses, three strengths (each with the hue it came from). */
const SWEEP_HUES = [
  0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 195, 210, 225, 240, 255, 270, 285, 300, 315, 330,
  345,
]
  .flatMap((h) =>
    [0.5, 0.65, 0.8].flatMap((l) => [0.04, 0.1, 0.18].map((c) => ({ h, hex: oklchToHex({ l, c, h }) }))),
  )
  .filter((accent, i, all) => all.findIndex((a) => a.hex === accent.hex) === i);
const SWEEP = SWEEP_HUES.map((accent) => accent.hex);
/** The greys, and closer together the hues a person most likely takes: copper to gold, and the blues. */
const LIKELY = [
  ...['#000000', '#c0c0c0', '#ffffff', '#5aa2ff', '#ffbe9d', '#b96867', '#fff196'],
  ...[25, 35, 40, 50, 65, 80, 85, 95, 102, 110, 235, 245, 250, 260, 265, 280].flatMap((h) =>
    [0.3, 0.5, 0.65, 0.8, 0.92].flatMap((l) => [0.03, 0.08, 0.16].map((c) => oklchToHex({ l, c, h }))),
  ),
];
/**
 * The sweep in three groups of hues, a row each (LF, the lead's ruling of 4 Dec 2026): every accent checked once, and
 * no row near its timeout on a loaded computer. The bounds give each row about a third of the work: a refused accent
 * costs the most (its nearest is looked for), and most of those are the yellows and greens (45–135).
 */
const HUE_GROUPS = [
  [0, 75],
  [90, 120],
  [135, 345],
].map(([from = 0, to = 0]) => ({
  name: `hues ${String(from)}–${String(to)}`,
  accents: SWEEP_HUES.filter((a) => a.h >= from && a.h <= to).map((a) => a.hex),
}));

/** The problems of the appearance an accent makes, worked out apart from checkAccent: none means it works as it is. */
const madeProblems = (base: AppearanceBase, accent: string): string[] =>
  appearanceProblems(madeAppearance('own-x', 'X', base, accent));

describe('working out an appearance from a base and an accent', () => {
  it('the sweep’s three groups of hues hold every accent once, in order', () => {
    expect(HUE_GROUPS.flatMap((group) => group.accents)).toEqual(SWEEP);
    // 216 made, 5 the same colour as one before: 211 accents.
    expect(HUE_GROUPS.map((group) => group.accents.length)).toEqual([54, 27, 130]);
  });

  for (const base of ['dark', 'light'] as const) {
    for (const group of HUE_GROUPS)
      it(`${base}, ${group.name}: every accent of the sweep makes an appearance that meets every rule, or is refused with the nearest that does`, () => {
        const unexplained: string[] = [];
        for (const accent of group.accents) {
          const check = checkAccent(base, accent);
          const problems = madeProblems(base, accent);
          expect(check.ok, accent).toBe(problems.length === 0);
          if (check.ok) continue;
          // Only the primary against a state is ever refused: contrast is always worked out to pass.
          for (const p of problems)
            if (!/^primary(-hi|-lo|-edge)? vs /u.test(p)) unexplained.push(`${accent}: ${p}`);
          expect(check.why, accent).toMatch(
            /^This colour is too close to .+\. Use the nearest colour that works, or choose another\.$/u,
          );
          // It names only what is drawn: no violet for ON AIR and no green for what worked (alpha.31).
          expect(check.why, accent).not.toMatch(/ON AIR|something worked/u);
          expect(check.nearest, `${accent}: a nearest that works`).not.toBeNull();
          expect(checkAccent(base, check.nearest ?? '').ok, `${accent} -> ${check.nearest ?? ''}`).toBe(true);
        }
        expect(unexplained).toEqual([]);
      });

    it(`${base}: about half the sweep works as it is`, () => {
      // Each accent works as it is exactly when checkAccent says so (each hue row above checks that, accent by
      // accent).
      const passed = SWEEP.filter((accent) => madeProblems(base, accent).length === 0).length;
      // About half work as they are (Session 40: 48% dark, 58% light): the rest are mostly mid-light yellows and
      // greens, which a person without working red cones sees as LIVE's red, and violet-blues, seen as ON AIR's.
      expect(passed / SWEEP.length).toBeGreaterThan(0.4);
    });
  }

  it('refuses an accent close to LIVE, in words, and offers the nearest that works', () => {
    for (const base of ['dark', 'light'] as const) {
      const check = checkAccent(base, '#d0302f');
      expect(check.ok).toBe(false);
      expect(check.why).toContain('LIVE’s red');
      expect(check.nearest).not.toBeNull();
      expect(check.nearest).not.toBe('#d0302f');
      expect(checkAccent(base, check.nearest ?? '').ok).toBe(true);
    }
  });

  it('keeps a colour that works as it is, as the primary, and sets every token', () => {
    const own = deriveAppearance({ id: 'own-a', name: 'Placeholder own', base: 'dark', accent: '#5aa2ff' });
    expect(Object.keys(own.colours).sort()).toEqual([...COLOUR_TOKENS].sort());
    for (const hex of Object.values(own.colours)) expect(hex).toMatch(/^#[0-9a-f]{6}$/u);
    expect(own.colours.primary).toBe('#5aa2ff');
    expect(appearanceProblems(own)).toEqual([]);
    // The same every time: an appearance kept as its base and accent comes back the same.
    expect(deriveColours('dark', '#5aa2ff')).toEqual(own.colours);
  });

  it('works out a decoration from the accent too (Session 42): a deep header of its hue, marks apart from every state', () => {
    for (const base of ['dark', 'light'] as const) {
      const own = deriveAppearance({ id: 'own-b', name: 'Placeholder own', base, accent: '#16a3a0' });
      const d = own.decoration;
      expect(appearanceProblems(own)).toEqual([]);
      // Its surfaces are Session 40's (a trace of the accent's hue), so one kept since then looks as it did there.
      expect(
        decorationLacks(own).filter((l) => l !== 'panels that carry its hue'),
        base,
      ).toEqual([]);
      expect(Math.abs(hexToOklch(d.header).h - hexToOklch('#16a3a0').h)).toBeLessThan(15);
      expect(hexToOklch(d.header).l).toBeLessThan(0.4);
      // The same every time, as the colours are.
      expect(madeAppearance('own-b', 'Placeholder own', base, '#16a3a0').decoration).toEqual(d);
    }
  });

  it('works out no second colour the owner never wants (24 Dec 2026), unless the accent is one itself', () => {
    for (const base of ['dark', 'light'] as const) {
      const seen: string[] = [];
      let made = 0;
      for (const accent of [...LIKELY, ...SWEEP]) {
        const own = madeAppearance('own-x', 'X', base, accent);
        if (ownFamily31(accent) || appearanceProblems(own).length > 0) continue;
        made++;
        for (const what of ['second', 'heading'] as const)
          if (neverWanted31(own.decoration[what])) seen.push(`${accent}: ${what} ${own.decoration[what]}`);
      }
      expect(made, base).toBeGreaterThan(100);
      expect(seen, base).toEqual([]);
      // One saved before keeps only its base and accent, so it gets today's second colour at the next start.
      const saved = { id: 'own-b', name: 'Placeholder saved', base, accent: '#5aa2ff' };
      expect(neverWanted31(deriveAppearance(saved).decoration.second), base).toBe(false);
      // A second colour the person chose is theirs: never moved.
      const chosen = madeAppearance('own-x', 'X', base, '#5aa2ff', '#a98dee');
      expect(Math.abs(hexToOklch(chosen.decoration.second).h - hexToOklch('#a98dee').h), base).toBeLessThan(
        6,
      );
    }
  });

  it('grounds a yellow in cream, never with a tinge of green', () => {
    for (const base of ['dark', 'light'] as const)
      for (const accent of ['#fff196', '#ffe45c', '#ffd60a', '#d8c23a']) {
        const c = deriveColours(base, accent);
        for (const ground of ['ink', 'panel', 'panel-2', 'panel-3'] as const) {
          const { c: chroma, h } = hexToOklch(c[ground]);
          // So near white that a hue is only its rounding: nothing to see.
          if (chroma < 0.004) continue;
          expect(h, `${base} ${accent}: ${ground} ${c[ground]}`).toBeLessThan(90);
          expect(h, `${base} ${accent}: ${ground} ${c[ground]}`).toBeGreaterThan(60);
        }
      }
  });

  it('takes a second colour of one’s own (Session 42): kept in its hue, or refused in words with the nearest that works', () => {
    for (const base of ['dark', 'light'] as const) {
      const own = madeAppearance('own-c', 'Placeholder own', base, '#16a3a0', '#3aa0d8');
      expect(appearanceProblems(own)).toEqual([]);
      expect(Math.abs(hexToOklch(own.decoration.second).h - hexToOklch('#3aa0d8').h)).toBeLessThan(6);
      expect(Math.abs(hexToOklch(own.decoration.heading).h - hexToOklch('#3aa0d8').h)).toBeLessThan(6);
      expect(checkAccent(base, '#16a3a0', '#3aa0d8').ok).toBe(true);
      // Marks that could be taken for LIVE.
      const near = checkAccent(base, '#16a3a0', '#d0302f');
      expect(near.ok).toBe(false);
      expect(near.which).toBe('second');
      expect(near.why).toMatch(
        /^This second colour is too close to .+, so what it marks could be taken for it\. Use the nearest colour that works, or choose another\.$/u,
      );
      expect(near.nearest).not.toBeNull();
      expect(checkAccent(base, '#16a3a0', near.nearest ?? '').ok, `${base} ${near.nearest ?? ''}`).toBe(true);
    }
  });

  it('says in plain words why a violet or a green is refused, though nothing is drawn in either', () => {
    const next = 'Use the nearest colour that works, or choose another.';
    expect(checkAccent('dark', '#7c3aed').why).toBe(
      `This colour is too close to a violet that Drashti does not use. ${next}`,
    );
    expect(checkAccent('dark', '#00aa65').why).toBe(
      `This colour is too close to a green that Drashti does not use. ${next}`,
    );
  });

  it('the signals in one’s own appearance (alpha.28, Signature 3): next and a warning mark 3:1 on its surfaces, every two signals 10 apart, round the wheel on both bases', () => {
    for (const base of ['dark', 'light'] as const)
      for (let h = 0; h < 360; h += 30) {
        const accent = oklchToHex({ l: base === 'dark' ? 0.72 : 0.5, c: 0.14, h });
        // A primary too close to a signal is the accent's own clash, which checkAccent refuses; the rest must hold.
        const signals = madeProblems(base, accent).filter(
          (p) =>
            /\b(next|warning)\b/u.test(p.split(':')[0] ?? '') && !/^primary(-hi|-lo|-edge)? vs /u.test(p),
        );
        expect(signals, `${base} ${accent}`).toEqual([]);
      }
  });

  it('round-trips colours through OKLCH', () => {
    for (const hex of ['#000000', '#ffffff', '#d42a31', '#5aa2ff', '#0b5c7a', '#ee8228'])
      expect(oklchToHex(hexToOklch(hex))).toBe(hex);
  });
});
