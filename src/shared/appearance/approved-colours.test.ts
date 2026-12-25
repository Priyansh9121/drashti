import { describe, expect, it } from 'vitest';
import approved from './colours/approved-colours30.json';
import { over } from '../words/contrast';
import { APPROVED_COLOURS_30, nearestApprovedColour30 } from './colours/approved-look';

/**
 * The owner's rules for the 55: words at least 7 to 1, buttons 4.5, and never green, aqua, purple or pink, but for the
 * two they gave themself on 23 Dec 2026 from pictures of their own: smoked jade and velvet moss.
 */
const WORDS = 7;
const BUTTONS = 4.5;

const rgb = (hex: string): [number, number, number] => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return [r, g, b];
};
const light = (hex: string): number => {
  const [r = 0, g = 0, b = 0] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [hi = 0, lo = 0] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** Hue in degrees, with how strong the colour is (0 to 1). */
const hue = (hex: string): { h: number; strength: number } => {
  const [r, g, b] = rgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return { h: 0, strength: 0 };
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, strength: d };
};
/** alpha.30's 24 dark ones, by the ids its computers saved: its navies, blacks, charcoals, graphites and browns. */
const OLD_DARK = new Set(
  '01 02 06 08 11 14 15 16 18 19 22 23 24 25 26 27 28 29 30 31 32 33 34 35'.split(' '),
);
const solid = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/iu.test(value);
/** Every colour written in a value: a plain one, each stop of a metal, a see-through light's own colour. */
const inside = (value: string): string[] =>
  [...value.matchAll(/#[0-9a-f]{6}|rgba\((\d+),(\d+),(\d+)/giu)].map(([whole, ...channels]) =>
    whole.startsWith('#')
      ? whole
      : `#${channels.map((channel) => Number(channel).toString(16).padStart(2, '0')).join('')}`,
  );
/** Green to aqua, or purple to pink, strong enough to see: also a dark one, by its share of its own brightness. */
const banned = (hex: string): boolean => {
  const { h, strength } = hue(hex);
  const share = strength / Math.max(...rgb(hex).map((v) => v / 255));
  return strength >= 0.05 && share >= 0.2 && ((h >= 70 && h <= 195) || (h >= 255 && h <= 340));
};
/** The owner's own two (23 Dec 2026): Oxblood and smoked jade, Velvet moss and antique rose. */
const OWNERS_EXCEPTIONS = ['s52', 's54'];

describe.each(APPROVED_COLOURS_30.map((c) => [`${c.id} ${c.name}`, c] as const))('colour %s', (_, c) => {
  it('reads: words 7 to 1 on every surface', () => {
    for (const surface of [c.t.bg, c.t.s1, c.t.s2, c.t.s3].filter(solid))
      expect(contrast(c.t.tx, surface), `words ${c.t.tx} on ${surface}`).toBeGreaterThanOrEqual(WORDS);
  });

  it('reads: the top bar, in its own words', () => {
    expect(contrast(c.t.hdt, c.t.hd), `words ${c.t.hdt} on ${c.t.hd}`).toBeGreaterThanOrEqual(WORDS);
  });

  it('reads: button words 4.5 to 1 at rest (every shade of a shiny one), under the pointer and pressed', () => {
    const shades = c.t.acbi.match(/#[0-9a-f]{6}/giu) ?? [];
    for (const face of [c.t.acb, c.t.ach, c.t.acp, ...shades].filter(solid))
      expect(contrast(c.t.act, face), `button ${c.t.act} on ${face}`).toBeGreaterThanOrEqual(BUTTONS);
  });

  it('is never green, aqua, purple or pink, in any value: its lights and its metal too', () => {
    const seen = Object.entries<string | undefined>(c.t).flatMap(([key, value = '']) =>
      inside(value)
        .filter(banned)
        .map((colour) => `${key} ${colour}`),
    );
    // Only the owner's own two have one, and each really does: the list of exceptions can never grow by itself.
    if (OWNERS_EXCEPTIONS.includes(c.id)) expect(seen.length).toBeGreaterThan(0);
    else expect(seen).toEqual([]);
    // Nor is either of the two ever strong in it: smoked, as the owner's pictures are.
    for (const value of Object.values(c.t).flatMap(inside)) {
      const { h, strength } = hue(value);
      if (strength >= 0.2) expect((h >= 70 && h <= 195) || (h >= 255 && h <= 340), value).toBe(false);
    }
  });

  it('reads: the top bar’s words on every stop of its metal, with the light that passes over it at its strongest', () => {
    // The metal's own stops: the see-through white over them is the shine along the bar's upper edge, above the words.
    for (const stop of [c.t.hd, ...(c.t.hdi.match(/#[0-9a-f]{6}/giu) ?? [])])
      for (const [ground, what] of [
        [stop, 'at rest'],
        [over('#ffffff', Number(c.t.shn), stop), 'under the passing light'],
      ] as const)
        expect(contrast(c.t.hdt, ground), `words ${c.t.hdt} on ${stop} ${what}`).toBeGreaterThanOrEqual(
          WORDS,
        );
  });

  it('reads: the top bar’s words through the platinum sheen laid over its metal, at its strongest', () => {
    for (const [, r, g, b, strength] of c.t.hdi
      .split('var(')[0]
      ?.matchAll(/rgba\((\d+),(\d+),(\d+),([\d.]+)\)/gu) ?? []) {
      const sheen = `#${[r, g, b].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`;
      for (const stop of c.t.hdi.match(/#[0-9a-f]{6}/giu) ?? [])
        expect(
          contrast(c.t.hdt, over(sheen, Number(strength), stop)),
          `words on ${stop} under ${sheen} ${String(strength)}`,
        ).toBeGreaterThanOrEqual(WORDS);
    }
  });

  it('opens as itself when saved', () => {
    expect(nearestApprovedColour30(c.id, '#123456')).toBe(c);
  });
});

describe('colours the owner dropped', () => {
  const opens = approved.dropped.flatMap((d) => ('opens' in d ? [d] : []));

  it('none is offered: the 15 of the first round, and alpha.30’s 51', () => {
    const kept = new Set(APPROVED_COLOURS_30.map((c) => c.id));
    expect(approved.dropped).toHaveLength(66);
    expect(approved.dropped.map((d) => d.id).sort()).toEqual(
      Array.from({ length: 66 }, (_, i) => String(i + 1).padStart(2, '0')),
    );
    expect(approved.dropped.filter((d) => kept.has(d.id))).toEqual([]);
  });

  it('each of alpha.30’s 51 opens as the one it names, in the list, as dark or as light as it was', () => {
    expect(opens).toHaveLength(51);
    for (const { id, name, opens: now } of opens) {
      const colour = APPROVED_COLOURS_30.find((c) => c.id === now);
      if (!colour) throw new Error(`${id} ${name} opens as ${now}, which is not in the list`);
      expect(colour.dark, `${id} ${name} opens as ${colour.name}`).toBe(OLD_DARK.has(id));
      // Whatever background was saved with it, even a wrong one: the name it had is enough.
      for (const ground of ['#0c1634', '#ffffff', '', 'red'])
        expect(nearestApprovedColour30(id, ground), `${id} saved with "${ground}"`).toBe(colour);
    }
  });

  it('a saved one opens as a kept one, as dark or light as it was, whatever was saved', () => {
    for (const dark of ['#000000', '#0c1634', '#1a1a1a', '#2b1d14'])
      expect(nearestApprovedColour30('gone', dark).dark, `${dark} opens dark`).toBe(true);
    for (const pale of ['#ffffff', '#f5efe4', '#e5e7eb'])
      expect(nearestApprovedColour30('gone', pale).dark, `${pale} opens light`).toBe(false);
    for (const junk of ['', 'red', '#fff', '#zzzzzz', 'rgb(1,2,3)'])
      expect(APPROVED_COLOURS_30).toContain(nearestApprovedColour30('gone', junk));
  });
});
