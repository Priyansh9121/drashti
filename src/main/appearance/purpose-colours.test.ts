import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio, luminance, over } from '../../shared/words/contrast';
import {
  APPROVED_COLOURS_30,
  approvedConsoleVars30,
  type ApprovedColour30,
} from '../../shared/appearance/colours/approved-look';
import { oklabMix } from '../../shared/appearance/colours/oklab';

/*
 * Made for a purpose (the owner, 25 Dec 2026: "60/30/10, use multiple premium colours to create some useful colour
 * combinations"). Each says on its card what it is for; here each has to earn it, and be better at it than the colours of
 * Day and night. The rules every colour keeps are in approved-colours.test.ts and approved-look.test.ts.
 */
const eight = APPROVED_COLOURS_30.filter((colour) => colour.group === 'Made for a purpose');
const dayAndNight = APPROVED_COLOURS_30.filter((colour) => colour.group === 'Day and night');
const named = (name: string): ApprovedColour30 => {
  const colour = eight.find((entry) => entry.name === name);
  if (!colour) throw new Error(`No colour ${name}`);
  return colour;
};

type Light = readonly [number, number, number];
const linear = (hex: string): Light => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return [r, g, b];
};
/** What eyes without red, or without green, see of a light (Machado and others, 2009). */
const EYES = {
  'all three': [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  'no red': [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  'no green': [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
} as const;
const seenBy = (eyes: keyof typeof EYES, hex: string): Light => {
  const light = linear(hex);
  const [r = 0, g = 0, b = 0] = EYES[eyes].map((row) =>
    Math.min(1, Math.max(0, row[0] * light[0] + row[1] * light[1] + row[2] * light[2])),
  );
  return [r, g, b];
};
/** How far apart two lights look: the distance in Oklab. 0.02 is just seen side by side. */
const apart = (one: Light, other: Light): number => {
  const [a, b] = [one, other].map(([r, g, b]) => {
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  });
  return Math.hypot(...(a ?? []).map((v, i) => v - (b?.[i] ?? 0)));
};
const states = ({ t }: ApprovedColour30) => ({
  LIVE: t.lvp,
  Next: t.acb,
  'a switch that is on': t.tg,
  'a key': t.k2,
  'a level': t.sl,
});
/** The two states nearest to each other, as these eyes see them. */
const nearest = (colour: ApprovedColour30, eyes: keyof typeof EYES): number => {
  const paints = Object.values(states(colour)).map((paint) => seenBy(eyes, paint));
  return Math.min(...paints.flatMap((one, i) => paints.slice(i + 1).map((other) => apart(one, other))));
};
/** What is left of a contrast when other light, a share of the screen's white, falls on the picture. */
const under = (light: number, one: string, other: string): number => {
  const [dark = 0, lit = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (lit + light) / (dark + light);
};
/** The parts that have to be told from each other: words, keys and the bar from what they lie on. */
const parts = ({ t }: ApprovedColour30): [string, string][] => [
  [t.tx, t.bg],
  [t.tx, t.s1],
  [t.k2, t.s1],
  [t.hd, t.bg],
];

describe('the eight made for a purpose', () => {
  it('stand after Day and night, each with its purpose in a few plain words', () => {
    expect(eight.map(({ id, name }) => [id, name])).toEqual([
      ['s93', 'Clear Noon'],
      ['s94', 'Candlelight'],
      ['s95', 'Festival Lamps'],
      ['s96', 'Sky and Sunflower'],
      ['s97', 'Denim and Copper'],
      ['s98', 'Graphite and Ice'],
      ['s99', 'Sandstone and Cobalt'],
      ['s100', 'Sapphire and Pearl'],
    ]);
    const groups = [...new Set(APPROVED_COLOURS_30.map((colour) => colour.group))];
    expect(groups.slice(0, 2)).toEqual(['Day and night', 'Made for a purpose']);
    for (const { name, use } of eight) expect(use?.split(' ').length, name).toBeLessThanOrEqual(6);
    expect(new Set(eight.map((colour) => colour.use)).size).toBe(8);
  });

  it('look like none of each other, nor of Day and night: ground, panels, keys and Next together', () => {
    const look = ({ t }: ApprovedColour30) => [t.bg, t.s1, t.k2, t.acb].map(linear);
    const all = [...dayAndNight, ...eight];
    for (const one of eight)
      for (const other of all) {
        if (one === other) continue;
        const [a, b] = [look(one), look(other)];
        const far = a.reduce((sum, light, i) => sum + apart(light, b[i] ?? [0, 0, 0]), 0);
        expect(far, `${one.name} beside ${other.name}`).toBeGreaterThanOrEqual(0.2);
      }
  });

  it('Clear Noon stays the clearest with the sun on the screen', () => {
    const clear = named('Clear Noon');
    /** A third of the screen's own white falls on it: a window behind the desk. */
    const words = (colour: ApprovedColour30) => under(0.3, colour.t.tx, colour.t.bg);
    for (const other of [...dayAndNight, ...eight]) expect(words(clear)).toBeGreaterThanOrEqual(words(other));
    for (const [one, other] of parts(clear))
      expect(under(0.3, one, other), `${one} on ${other}`).toBeGreaterThanOrEqual(3);
  });

  it('Candlelight gives little light, and warm light only', () => {
    const { t } = named('Candlelight');
    for (const ground of [t.bg, t.s1, t.s2, t.s3, t.k1, t.k2, t.hd])
      expect(luminance(ground), ground).toBeLessThanOrEqual(0.03);
    // No white, and no paint of its own with more blue in it than red: that is what keeps eyes awake at night.
    expect(luminance(t.tx)).toBeLessThanOrEqual(0.76);
    for (const [key, paint] of Object.entries<string | undefined>(t)) {
      if (['lvp', 'lvpt', 'live', 'lvs', 'kg', 'ln'].includes(key)) continue;
      for (const hex of paint?.match(/#[0-9a-f]{6}/gu) ?? []) {
        const [red, , blue] = linear(hex);
        expect(blue, `${key} ${hex}`).toBeLessThan(red);
        // Nothing but LIVE, Next and the words themselves is brighter than a third of white.
        if (!['tx', 'mu', 'kt', 'hdt', 'hdd', 'nxt', 'acbi', 'ach'].includes(key))
          expect(luminance(hex), `${key} ${hex}`).toBeLessThanOrEqual(1 / 3);
      }
    }
  });

  it('Graphite and Ice keeps every part apart on a pale screen, better than any of Day and night', () => {
    /** A projector in a lit hall, or a tired screen: its black is a tenth of its white. */
    const weakest = (colour: ApprovedColour30) =>
      Math.min(
        ...[...parts(colour), [colour.t.acb, colour.t.s1]].map(([a = '', b = '']) => under(0.1, a, b)),
      );
    const ice = weakest(named('Graphite and Ice'));
    expect(ice).toBeGreaterThanOrEqual(5);
    for (const other of dayAndNight) expect(ice, other.name).toBeGreaterThan(weakest(other));
  });

  it('Sandstone and Cobalt tells every state without red and green, and by light as well', () => {
    const cobalt = named('Sandstone and Cobalt');
    for (const eyes of ['no red', 'no green'] as const) {
      expect(nearest(cobalt, eyes), eyes).toBeGreaterThanOrEqual(0.15);
      for (const other of dayAndNight)
        expect(nearest(cobalt, eyes), `${eyes}: ${other.name}`).toBeGreaterThan(nearest(other, eyes));
    }
    const { t } = cobalt;
    expect(contrastRatio(t.lvp, t.acb), 'LIVE beside Next').toBeGreaterThanOrEqual(1.5);
    expect(contrastRatio(t.tg, t.s3), 'a switch on, and off').toBeGreaterThanOrEqual(7);
    // What is chosen is pale blue on sand, the one pair of hues these eyes see as everybody does, in an edge of 3 to 1.
    const [r = 0, g = 0, b = 0, share = 0] = (t.acs.match(/[\d.]+/gu) ?? []).map(Number);
    const tint = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    const chosen = over(tint, share, t.s1);
    for (const eyes of ['no red', 'no green'] as const)
      for (const ground of [t.bg, t.s1])
        expect(
          apart(seenBy(eyes, chosen), seenBy(eyes, ground)),
          `${eyes}, on ${ground}`,
        ).toBeGreaterThanOrEqual(0.08);
    expect(contrastRatio(t.ch, chosen)).toBeGreaterThanOrEqual(3);
  });

  it('Denim and Copper has no hard step between its large parts, for a long day', () => {
    const { t } = named('Denim and Copper');
    for (const [one, other] of [
      [t.bg, t.s1],
      [t.bg, t.hd],
      [t.s1, t.k2],
    ] as const)
      expect(contrastRatio(one, other), `${one} beside ${other}`).toBeLessThanOrEqual(2);
    // Neither night nor day: its ground is between them.
    expect(luminance(t.bg)).toBeGreaterThan(0.03);
  });

  it('point with a clear light: never a warm one on a cool pane, which is mud', () => {
    /** White is of either family. */
    const cool = (hex: string) => {
      const [red, , blue] = linear(hex);
      return blue >= red;
    };
    for (const { name, dark, t } of [...dayAndNight, ...eight]) {
      const vars = approvedConsoleVars30(t);
      const [chosen = '', pane, ground] = [
        vars['--console-selected'],
        vars['--console-hv'],
        vars['--console-hg'],
      ];
      // Half of a warm light on a cool pane came out beige in Clear Noon and brown in Denim and Copper.
      if (cool(t.s1) && !cool(chosen)) expect(ground, name).not.toBe('initial');
      /** How much of it lies on a pane at most (ui/lists/follow-light.css), and flat on a row, resting and pressed (glass-material.css). */
      for (const [light = '', shares, on] of [
        [pane, [0.28], [t.s1, t.s2]],
        [ground, [0.24, 0.36], [t.bg, t.s1, t.s2]],
      ] as const) {
        if (light === 'initial') continue;
        for (const under of on) {
          expect(cool(light), `${name}: ${light} is of the family of ${under}`).toBe(cool(under));
          for (const share of shares) {
            const seen = over(light, share, under);
            const at = `${name}: ${light} on ${under}`;
            expect(contrastRatio(t.tx, seen), `${at}: words`).toBeGreaterThanOrEqual(7);
            expect(contrastRatio(dark ? t.ch : t.fr, seen), `${at}: signs`).toBeGreaterThanOrEqual(3);
            expect(contrastRatio(seen, under), `${at}: seen`).toBeGreaterThanOrEqual(1.2);
          }
        }
      }
    }
  });

  it('let every word of a row read, 7 to 1, pointed at and pressed, on every ground', () => {
    // Its quiet words are its full ones then: with any light that is seen (1.2 to 1) they came to 4.7 in one of these.
    const css = readFileSync(resolve('src/renderer/src/styles/glass-material.css'), 'utf8');
    // However its lines are broken.
    const rule =
      /:is\( ?(\.d-row[^)]*?) ?\):not\( ?:disabled, \[aria-disabled='true'\], \[aria-current='true'\], \[aria-selected='true'\] ?\):is\( ?:hover, :active ?\) \{([^}]*)\}/u.exec(
        css.replace(/\s+/gu, ' '),
      );
    for (const row of ['.d-row', 'data-follow-row31', 'slide-thumb', 'menuitem', "role='option'", 'label'])
      expect(rule?.[1]).toContain(row);
    for (const words of ['--color-muted', '--color-faint'])
      expect(rule?.[2]).toContain(`${words}: var(--console-tx);`);
    for (const { name, dark, t } of [...dayAndNight, ...eight]) {
      const vars = approvedConsoleVars30(t);
      const [chosen = '', pane = '', ground = ''] = [
        vars['--console-selected'],
        vars['--console-hv'],
        vars['--console-hg'],
      ];
      // The light that goes with the mouse, where it is strongest (ui/lists/follow-light.css).
      const own = t.kt !== t.tx;
      const follow =
        pane !== 'initial'
          ? pane
          : !own
            ? oklabMix(t.h2, 0.5, t.tx)
            : dark
              ? oklabMix(t.s3, 0.5, t.tx)
              : oklabMix(t.acb, 0.7, t.ac);
      for (const under of [t.bg, t.s1, t.s2]) {
        // And flat on a row, resting and pressed (glass-material.css).
        const flat = ([0.24, 0.36] as const).map((share, pressed) =>
          ground !== 'initial'
            ? over(ground, share, under)
            : oklabMix(chosen, pressed ? 0.72 : 0.5, dark ? t.s1 : '#ffffff'),
        );
        for (const seen of [over(follow, 0.28, under), ...flat])
          expect(contrastRatio(t.tx, seen), `${name}: words on ${seen}`).toBeGreaterThanOrEqual(7);
      }
    }
  });

  it('say LIVE in a red that reads where the word stands, and never close to ON AIR', () => {
    for (const { name, t } of [...dayAndNight, ...eight]) {
      // The word stands on the right panel: a pane, the ground through it.
      expect(contrastRatio(t.live, over(t.s1, parseFloat(t.pa) / 100, t.bg)), name).toBeGreaterThanOrEqual(
        4.5,
      );
      // The two marks can stand side by side, LIVE's red and ON AIR in the main colour.
      expect(apart(linear(t.lvp), linear(t.ac)), name).toBeGreaterThanOrEqual(0.13);
    }
  });
});
