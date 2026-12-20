import { describe, expect, it } from 'vitest';
import approved from './approved-colours30.json';
import { APPROVED_COLOURS_30, nearestApprovedColour30 } from './approved-look30';

/** The owner's rules for the 51: words at least 7 to 1, buttons 4.5, and never green, aqua, purple or pink. */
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
const solid = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/iu.test(value);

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

  it('is never green, aqua, purple or pink', () => {
    for (const [key, value] of Object.entries(c.t)) {
      if (!solid(value)) continue;
      const { h, strength } = hue(value);
      if (strength < 0.2) continue;
      expect(h >= 70 && h <= 195, `${key} ${value} is green or aqua`).toBe(false);
      expect(h >= 255 && h <= 340, `${key} ${value} is purple or pink`).toBe(false);
    }
  });

  it('opens as itself when saved', () => {
    expect(nearestApprovedColour30(c.id, '#123456')).toBe(c);
  });
});

describe('colours the owner dropped', () => {
  it('none is offered', () => {
    const kept = new Set(APPROVED_COLOURS_30.map((c) => c.id));
    expect(approved.dropped).toHaveLength(15);
    expect(approved.dropped.filter((d) => kept.has(d.id))).toEqual([]);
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
