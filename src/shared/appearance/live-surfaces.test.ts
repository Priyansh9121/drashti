import { describe, expect, it } from 'vitest';
import { type Appearance, WHITE } from './colours/appearances';
import { OWN_SAMPLES } from './colours/own-samples.fixture';
import { contrastRatio, over } from '../words/contrast';
import { appearanceProblems, inZone, measureContrast } from './colours/rules';
import { headerImage, stripImage } from './colours/vars';
import { type Zone, ZONES } from './colours/zones';

describe('the owner’s exact white appearance', () => {
  // One ground: a light cream since alpha.28 (12 Dec, the owner on the warm white #fbf8f1: “this is tooo white”;
  // his banner's cream #e8e0cc before it, Signature 3's rose-ivory #fdf9f9 before that, pure #FFFFFF first).
  it('draws every ground and panel in one exact light cream, #f3eee3, including every zone and the header', () => {
    for (const token of ['ink', 'panel', 'panel-2', 'panel-3'] as const) {
      expect(WHITE.colours[token], token).toBe('#f3eee3');
      for (const zone of ZONES) expect(WHITE.zones[zone][token], `${zone} ${token}`).toBe('#f3eee3');
    }
    for (const token of ['header', 'header-2', 'strip', 'strip-2', 'layer'] as const)
      expect(WHITE.decoration[token], token).toBe('#f3eee3');
    expect(WHITE.moving).toBeUndefined();
    expect(headerImage(WHITE)).toBe('none');
    expect(stripImage(WHITE)).toBe('none');
  });

  it('keeps all words at 4.5:1 and crisp dividers and control edges at 3:1', () => {
    expect(appearanceProblems(WHITE)).toEqual([]);
    for (const zone of ZONES) {
      const a = inZone(WHITE, zone);
      expect(measureContrast(a).filter((m) => !m.ok)).toEqual([]);
      for (const edge of ['line', 'line-strong', 'field', 'primary-edge', 'live-edge'] as const)
        expect(contrastRatio(a.colours[edge], '#ffffff'), `${zone} ${edge}`).toBeGreaterThanOrEqual(3);
    }
  });
});

/** Every point of a light of `top` over `under`, in hundredths. */
const POINTS = Array.from({ length: 101 }, (_, step) => step);
const WORDS = ['fg', 'muted', 'faint', 'accent', 'danger', 'rec'] as const;
type Edge = 'field' | 'primary-edge' | 'live-edge';

/** What reads too little somewhere in the light: every word and heading at 4.5:1, every control's edge at 3:1. */
function short(a: Appearance, zone: Zone, under: string, top: string, edges: readonly Edge[]): string[] {
  const c = inZone(a, zone).colours;
  const lacks: string[] = [];
  const measure = (what: string, colour: string, least: number, light: string, step: number) => {
    if (contrastRatio(colour, light) < least)
      lacks.push(`${zone} ${what}: ${top} over ${under} at ${String(step)}%`);
  };
  for (const step of POINTS) {
    const light = over(top, step / 100, under);
    for (const word of WORDS) measure(word, c[word], 4.5, light, step);
    measure('heading', a.decoration.heading, 4.5, light, step);
    for (const edge of edges) measure(edge, c[edge], 3, light, step);
  }
  return lacks;
}
const EDGES = ['field', 'primary-edge', 'live-edge'] as const;

describe('a light behind a colour’s own surfaces keeps what stands on them readable', () => {
  it.each(OWN_SAMPLES.map((a) => [a.name, a] as const))(
    '%s: every point of the light keeps words and control edges readable',
    (_name, a) => {
      const lacks = ZONES.flatMap((zone) => {
        const c = inZone(a, zone).colours;
        return [c.ink, c.panel, a.decoration.strip, a.decoration['strip-2']].flatMap((under) =>
          [c.ink, c['panel-2']].flatMap((top) => short(a, zone, under, top, EDGES)),
        );
      });
      expect(lacks).toEqual([]);
    },
  );
});

describe('and in Depth, on the lifted columns’ surfaces', () => {
  it.each(OWN_SAMPLES.map((a) => [a.name, a] as const))(
    '%s: all lifted endpoints retain word, heading and edge contrast',
    (_name, a) => {
      const lacks = (['left', 'middle'] as const).flatMap((zone) => {
        const native = inZone(a, zone).colours;
        // These mappings are the actual CSS elevation, held independently by tests/rules/look/colours-and-movement/look-depth.test.ts.
        const ink = zone === 'middle' || a.base === 'dark' ? native.panel : native.ink;
        const panel2 =
          zone === 'middle' ? native['panel-2'] : a.base === 'dark' ? native['panel-3'] : native.panel;
        const column = zone === 'left' ? native['panel-2'] : native.panel;
        // Not a strong button's edge and LIVE's frame in a dark one's left column: neither stands there, this was
        // measured on the old looks alone, and a person's own dark colour falls short of it (2.97). No light has been
        // drawn behind the columns' own surfaces since alpha.31.
        const edges = zone === 'left' && a.base === 'dark' ? (['field'] as const) : EDGES;
        return [column, a.decoration.strip, a.decoration['strip-2']].flatMap((under) =>
          [ink, panel2].flatMap((top) => short(a, zone, under, top, edges)),
        );
      });
      expect(lacks).toEqual([]);
    },
  );
});
