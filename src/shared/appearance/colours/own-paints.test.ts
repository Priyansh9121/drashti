import { describe, expect, it } from 'vitest';
import { contrastRatio, deltaE00, over } from '../../words/contrast';
import type { Appearance, AppearanceBase } from './appearances';
import { approvedConsoleVars30, BAR_EDGE31, BAR_PLACE31, keyMetal30, keyTop30 } from './approved-look';
import { madeAppearance, neverWanted31, ownFamily31 } from './derive';
import { hexToOklch, oklchToHex } from './oklch';
import { ownPaints31 } from './own-paints';
import { appearanceProblems } from './rules';

/* A colour a person made has every paint the 55 have (own-paints.ts), held to what approved-look.test.ts holds them to. */
const ACCENTS = [
  '#888888',
  '#5aa2ff',
  ...Array.from({ length: 24 }, (_, i) => i * 15).flatMap((h) =>
    [0.4, 0.55, 0.7, 0.85].flatMap((l) => [0.05, 0.12, 0.2].map((c) => oklchToHex({ l, c, h }))),
  ),
  // The ones a person most likely takes, closer together: copper to gold, the blues, and the greys.
  ...[25, 35, 40, 50, 65, 80, 85, 95, 102, 110, 235, 245, 250, 260, 265, 280].flatMap((h) =>
    [0.3, 0.5, 0.65, 0.8, 0.92].flatMap((l) => [0.03, 0.08, 0.16].map((c) => oklchToHex({ l, c, h }))),
  ),
  ...['#000000', '#404040', '#c0c0c0', '#ffffff', '#fff196', '#ffd60a'],
];
const made = (base: AppearanceBase): Appearance[] =>
  [
    ...ACCENTS.map((accent) => madeAppearance('own-sweep', accent, base, accent)),
    ...ACCENTS.filter((_, i) => i % 7 === 0).map((accent, i) =>
      madeAppearance('own-sweep', `${accent} and a second`, base, accent, ACCENTS[(i * 13) % ACCENTS.length]),
    ),
  ].filter((appearance) => appearanceProblems(appearance).length === 0);

describe.each(['dark', 'light'] as const)('a colour of one’s own, %s', (base) => {
  const all = made(base);
  const least = (
    what: string,
    ratio: number,
    of: (a: Appearance) => readonly (readonly [string, string])[],
  ) => {
    const low: string[] = [];
    for (const a of all)
      for (const [x, y] of of(a)) {
        const got = contrastRatio(x, y);
        if (got < ratio) low.push(`${a.name}: ${x} on ${y} ${got.toFixed(2)}`);
      }
    expect(low, what).toEqual([]);
  };
  const on = (a: Appearance) => {
    const t = ownPaints31(a);
    return { t, vars: approvedConsoleVars30(t) as Record<string, string>, grounds: [t.bg, t.s1, t.s2, t.s3] };
  };

  it('is checked over many accents, each a colour the maker allows', () => {
    expect(all.length).toBeGreaterThan(100);
  });
  it('reads: 7 or more on its keys and grounds, 4.5 for quiet words on a key and for a key pointed at', () => {
    least('words on the keys', 7, (a) => {
      const { t } = on(a);
      return [t.k1, t.k2, t.k3].map((face) => [t.tx, face] as const);
    });
    least('words on the grounds', 7, (a) => {
      const { t, grounds } = on(a);
      return grounds.map((ground) => [t.tx, ground] as const);
    });
    least(
      'quiet words on the keys, words on a key pointed at, on Next, on a switch, on the bar',
      4.5,
      (a) => {
        const { t, vars } = on(a);
        const bar = t.hdi.match(/#[0-9a-f]{6}/gu) ?? [];
        return [
          ...[t.k1, t.k2, t.k3].map((face) => [t.mu, face] as const),
          ...[t.h1, t.h2, t.h3].map((face) => [t.tx, face] as const),
          ...[t.acb, t.ach, t.acp].map((face) => [t.act, face] as const),
          [t.tgt, t.tg] as const,
          [t.tlt, t.tl] as const,
          ...bar.map((ground) => [t.hdt, ground] as const),
          [vars['--console-live-words'] ?? '', t.live] as const,
          [vars['--console-onair-words'] ?? '', t.ac] as const,
        ];
      },
    );
    least('quiet words, each on its own ground', 7, (a) => {
      const { t, vars } = on(a);
      return [
        ...(['bg', 's1', 's2', 's3'] as const).map(
          (g) => [vars[`--console-quiet-${g}`] ?? '', t[g]] as const,
        ),
        [vars['--console-quiet-selected'] ?? '', vars['--console-selected'] ?? ''],
        [t.tx, vars['--console-selected'] ?? ''],
        [vars['--console-next-s1'] ?? '', t.s1],
        [vars['--console-next-s2'] ?? '', over('#ffffff', 0.06, t.s2)],
      ];
    });
    least('quiet words stay quieter than the full ones', 1.4, (a) => {
      const { t, vars } = on(a);
      return [[t.tx, vars['--console-quiet-s1'] ?? '']];
    });
  });
  it('tells a switch that is on from one that is off, and shows rings, levels and what is chosen', () => {
    least('a switch’s track', 1.6, (a) => {
      const { t } = on(a);
      return [[t.tg, t.s3]];
    });
    least('the time of day’s key: its sign, both halves, and its edge', 3, (a) => {
      const { t, vars } = on(a);
      const place = over(t.hdt, BAR_PLACE31, t.hd);
      return [
        [vars['--console-bar-bead'] ?? '', place],
        [t.hdt, place],
        [over(t.hdt, BAR_EDGE31, t.hd), t.hd],
      ];
    });
    least('edges', 3, (a) => {
      const { t, vars, grounds } = on(a);
      const edge = vars['--console-chosen-edge'] ?? 'initial';
      return [
        ...grounds.flatMap((g) => [
          [t.ch, g] as const,
          [t.sl, g] as const,
          [t.fr, g] as const,
          [vars['--console-divider-active'] ?? '', g] as const,
        ]),
        [vars['--console-rail-ring'] ?? '', keyTop30(t)] as const,
        ...(edge === 'initial' ? [] : [[edge, t.s1] as const]),
      ];
    });
  });
  it('paints no key, switch, level or metal in what the owner never wants, unless the person chose it', () => {
    const seen: string[] = [];
    const theirs = all.filter(({ name }) => /^#[0-9a-f]{6}$/u.test(name) && !ownFamily31(name));
    expect(theirs.length).toBeGreaterThan(100);
    for (const a of theirs) {
      const { t } = on(a);
      for (const job of ['k1', 'k2', 'k3', 'tg', 'tgf', 'sl'] as const)
        if (neverWanted31(t[job])) seen.push(`${a.name}: ${job} ${t[job]}`);
      // What is pointed at and the metal are the main colour's own: only a hue that is not its own is a fault.
      for (const job of ['h2', 'ch'] as const) {
        const turned = Math.abs(((hexToOklch(t[job]).h - hexToOklch(a.name).h + 540) % 360) - 180);
        if (neverWanted31(t[job]) && (turned > 12 || !neverWanted31(a.name)))
          seen.push(`${a.name}: ${job} ${t[job]}`);
      }
    }
    expect(seen).toEqual([]);
  });
  it('has no deep gold that reads as mustard: a key is copper brown, and a bar and a line the approved golds’ brown', () => {
    const seen: string[] = [];
    for (const a of all) {
      const { t } = on(a);
      const deep = [
        ...(['k1', 'k2', 'k3'] as const).map((job) => [job, t[job], 62] as const),
        ...(['h2', 'ch'] as const).map((job) => [job, t[job], 77] as const),
        ['header', a.decoration.header, 77] as const,
        ['accent', a.colours.accent, 77] as const,
      ];
      for (const [job, paint, from] of deep) {
        const { l, c, h } = hexToOklch(paint);
        if (l < 0.58 && c > 0.05 && h > from && h < 115) seen.push(`${a.name}: ${job} ${paint}`);
      }
    }
    expect(seen).toEqual([]);
  });
  it('tells a switch that is on from Next', () => {
    const alike = all
      .filter(({ name }) => /^#[0-9a-f]{6}$/u.test(name) && !ownFamily31(name))
      .map((a) => [a.name, deltaE00(on(a).t.tg, on(a).t.acb)] as const)
      .filter(([, apart]) => apart < 7);
    expect(alike).toEqual([]);
  });
  it('gives each job a paint of its own, never red, and sets its keys in a metal', () => {
    for (const a of all) {
      const { t } = on(a);
      expect(new Set([t.acb, t.k2, t.h2, t.tg, t.sl, t.live]).size, a.name).toBe(6);
      expect(deltaE00(t.k2, t.h2), `${a.name}: a key at rest and pointed at`).toBeGreaterThan(5);
      expect(keyMetal30(t), a.name).not.toContain('initial');
      for (const paint of [t.k2, t.h2, t.tg, t.sl, t.ch]) {
        const { c, h } = hexToOklch(paint);
        const far = Math.abs(((h - 27 + 540) % 360) - 180);
        if (c > 0.05) expect(far, `${a.name}: ${paint} beside LIVE's red`).toBeGreaterThan(22);
      }
      for (const [name, value] of Object.entries(t))
        expect(value, `${a.name}: ${name}`).not.toMatch(/NaN|undefined/u);
    }
  });
});
