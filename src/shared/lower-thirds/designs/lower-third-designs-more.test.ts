import { describe, expect, it } from 'vitest';
import { contrastRatio, over } from '../../words/contrast';
import { animationById } from './lower-third-animations';
import { DESIGN_MOTIONS, isDesignMotion } from './lower-third-design-motions';
import { LOWER_THIRD_DESIGNS } from './lower-third-designs';
import { MORE_LOWER_THIRD_DESIGNS } from './lower-third-designs-more';
import { isOffered, OFFERED_MOTIONS, OFFERED_STYLES } from '../templates/lower-third-studio';
import { LOWER_THIRD_MOTIONS } from '../templates/lower-third-styles';
import { LOWER_THIRD_TEMPLATES } from '../templates/lower-third-templates';
import { lowerThirdInputSchema } from '../lower-thirds';
import { shownLines } from '../lower-third-words';

/*
 * The templates made since alpha.17 (Session 58, C14): after alpha.17's 50 (the studio's 10 and the 40 name-and-role
 * designs), part A's 18 with alpha.17's moving backgrounds and plain ones, then part B's 12 with alpha.18's new
 * moving backgrounds, in several layouts. Original designs,
 * placeholder words only, each made only of what the studio offers, its words easy to read on what they sit on, and
 * the gallery's words saying how it moves. Each is measured by the Performance check's lower-thirds-more scenario
 * (main/lower-thirds/perf-lower-thirds.ts) before it ships.
 */

const ALPHA17 = 50;
const ALPHA17_MOTIONS: readonly string[] = [
  'sweep',
  'shine',
  'shapes',
  'stripes',
  'glow',
  'line',
  'sparkles',
];
const PLACEHOLDER = /^(Placeholder|નમૂના|नमूना)/u;
const made = MORE_LOWER_THIRD_DESIGNS;
const templateOf = (id: string) => LOWER_THIRD_TEMPLATES.find((t) => t.id === id);
const linesOf = (d: (typeof made)[number]) =>
  shownLines(d.lines ?? ['Placeholder name', 'Placeholder role', '']);

describe('the templates made since alpha.17', () => {
  it('come after alpha.17’s 50 in the gallery: part A’s 18, part B’s 11, then the seven measured again, 86 before alpha.28’s, every one offered', () => {
    // 30 made; Festival fireworks left out by the final Performance round with no replacement (Q58-35): 29. Then the
    // seven left out under Q57-18, offered again once the stream's frames stopped reaching the main process (C26).
    expect(made).toHaveLength(36);
    // alpha.28's templates come after them (lower-third-designs-28.test.ts).
    expect(LOWER_THIRD_TEMPLATES.length).toBeGreaterThanOrEqual(ALPHA17 + made.length);
    expect(LOWER_THIRD_TEMPLATES.slice(ALPHA17, ALPHA17 + made.length).map((t) => t.id)).toEqual(
      made.map((d) => d.id),
    );
    expect(new Set(LOWER_THIRD_TEMPLATES.map((t) => t.id)).size).toBe(LOWER_THIRD_TEMPLATES.length);
    expect(new Set(LOWER_THIRD_TEMPLATES.map((t) => t.name.toLowerCase())).size).toBe(
      LOWER_THIRD_TEMPLATES.length,
    );
    // None of alpha.17's designs is repeated as a new one.
    for (const d of made)
      expect(
        LOWER_THIRD_DESIGNS.some((old) => old.id === d.id),
        d.id,
      ).toBe(false);
  });

  it('part A: each of alpha.17’s seven moving backgrounds in one at least, plain ones, and the studio’s layouts', () => {
    const partA = made.slice(0, 18);
    const motions = new Set(partA.map((d) => d.look.motion ?? 'none'));
    for (const m of ALPHA17_MOTIONS) expect(motions, m).toContain(m);
    expect(partA.filter((d) => (d.look.motion ?? 'none') === 'none').length).toBeGreaterThanOrEqual(8);
    // A name and a role, three lines (a name, a title and a place), one line, a Gujarati name and a Hindi one.
    expect(partA.filter((d) => d.lines === undefined).length).toBeGreaterThanOrEqual(8);
    expect(partA.some((d) => linesOf(d).length === 3)).toBe(true);
    expect(partA.some((d) => linesOf(d).length === 1)).toBe(true);
    expect(partA.some((d) => linesOf(d)[0]?.startsWith('નમૂના'))).toBe(true);
    expect(partA.some((d) => linesOf(d)[0]?.startsWith('नमूना'))).toBe(true);
    // Calm and elegant first, for a mandir hall; a few bold and quick ones.
    const feels = partA.map((d) => d.feel);
    const count = (f: string) => feels.filter((x) => x === f).length;
    expect(count('calm') + count('elegant')).toBeGreaterThanOrEqual(10);
    expect(count('bold')).toBeGreaterThanOrEqual(2);
    expect(count('quick')).toBeGreaterThanOrEqual(2);
  });

  it('part B: eleven with the moving backgrounds added since alpha.17, each another one, calm ones first, in the studio’s layouts', () => {
    const partB = made.slice(18, 29);
    expect(partB).toHaveLength(11);
    const motions = partB.map((d) => d.look.motion ?? 'none');
    for (const m of motions) expect(['none', ...ALPHA17_MOTIONS], m).not.toContain(m);
    expect(new Set(motions).size).toBe(partB.length);
    // Both parts of alpha.18's backgrounds: the registry's first twelve new ones (C11) and the eleven after them (C12).
    const added = LOWER_THIRD_MOTIONS.filter((m) => m !== 'none' && !ALPHA17_MOTIONS.includes(m));
    expect(added.length).toBeGreaterThanOrEqual(23);
    expect(motions.filter((m) => added.indexOf(m) < 12).length).toBeGreaterThanOrEqual(5);
    expect(motions.filter((m) => added.indexOf(m) >= 12).length).toBeGreaterThanOrEqual(5);
    expect(partB.some((d) => linesOf(d).length === 3)).toBe(true);
    expect(partB.some((d) => linesOf(d).length === 1)).toBe(true);
    expect(partB.some((d) => linesOf(d)[0]?.startsWith('નમૂના'))).toBe(true);
    expect(partB.some((d) => linesOf(d)[0]?.startsWith('नमूना'))).toBe(true);
    const feels = partB.map((d) => d.feel);
    expect(feels.filter((f) => f === 'calm' || f === 'elegant').length).toBeGreaterThanOrEqual(8);
  });

  it('offers again, last, the seven left out under Q57-18, as they were designed, with the steadier ones made in their places', () => {
    // Two-core Windows, the streaming check, before C26: Peacock shapes 81% (run 43547437227) and 75% (43553501189);
    // Vermilion stripes under 90% (43547437227, named not smooth) and 70% (43553521539); White and maroon pill 71%
    // (43547437227) and 68% (43553521539); Deep green ribbon 89% (43544996865) and 86% (43557441565); Lotus bloom 87%
    // (43557441565) and 80% (43561734418); Single title band 89% (43553501189) and 78% (43561734418); Festival fireworks
    // 87% (43561751495) and 87% (43564999378): every dip named on the stream's page, whose frames the main process then
    // copied (C26). Measured again in lower-thirds-more with that gone.
    expect(made.slice(29).map((d) => d.id)).toEqual([
      'peacock-shapes',
      'vermilion-stripes',
      'white-and-maroon-pill',
      'deep-green-ribbon',
      'lotus-bloom',
      'single-title-band',
      'festival-fireworks',
    ]);
    const look = (id: string) => made.find((d) => d.id === id)?.look;
    expect(look('peacock-shapes')).toMatchObject({ style: 'glass', motion: 'shapes' });
    expect(look('vermilion-stripes')).toMatchObject({ style: 'slant', motion: 'stripes' });
    expect(look('white-and-maroon-pill')).toMatchObject({ style: 'pill' });
    expect(look('deep-green-ribbon')).toMatchObject({ style: 'ribbon' });
    expect(look('lotus-bloom')).toMatchObject({ style: 'stacked', motion: 'bloom' });
    expect(look('single-title-band')).toMatchObject({ style: 'band' });
    expect(look('festival-fireworks')).toMatchObject({ style: 'slant', motion: 'fireworks' });
    // The steadier designs made in their places stay too.
    for (const id of [
      'peacock-nameplate',
      'vermilion-bar',
      'white-and-maroon-underline',
      'deep-green-nameplate',
      'lotus-nameplate',
      'single-title-plate',
    ])
      expect(
        LOWER_THIRD_TEMPLATES.some((t) => t.id === id),
        id,
      ).toBe(true);
  });

  it('each is a lower third the library takes, with placeholder words only, made only of what the studio offers', () => {
    for (const d of made) {
      const t = templateOf(d.id);
      expect(t, d.id).toBeDefined();
      if (!t) continue;
      expect(lowerThirdInputSchema.safeParse(t.input).success, d.id).toBe(true);
      expect(shownLines(t.input.lines).length, d.id).toBeGreaterThan(0);
      for (const line of shownLines(t.input.lines)) expect(line, d.id).toMatch(PLACEHOLDER);
      expect(isDesignMotion(t.input.animation) || isOffered(t.input.animation), d.id).toBe(true);
      if (t.input.outAnimation) expect(isOffered(t.input.outAnimation), d.id).toBe(true);
      expect(OFFERED_STYLES, d.id).toContain(t.input.look.style ?? 'box');
      expect(OFFERED_MOTIONS, d.id).toContain(t.input.look.motion ?? 'none');
      // Its own look, as designed (nothing fell back).
      expect(t.input.animation, d.id).toBe(d.animation);
      expect(t.input.look, d.id).toMatchObject(d.look);
    }
  });

  it('each one’s words stand out 4.5 to 1 at least from what they sit on: its band, a second colour, a moving background', () => {
    for (const d of made) {
      const look = templateOf(d.id)?.input.look;
      expect(look, d.id).toBeDefined();
      if (!look || look.style === 'words' || look.style === 'glass') continue; // over the picture: a shadow, or glass
      const accent = look.accent ?? '#000000';
      const under = [look.band];
      // The second colour the words sit on: two colours' other lines, and the sweep's colours going by.
      if (look.style === 'split' || look.motion === 'sweep') under.push(accent);
      // A glow's colour and a shine's light at their strongest where the words are.
      if (look.motion === 'glow') under.push(over(accent, 0.6, look.band));
      if (look.motion === 'shine') under.push(over('#ffffff', 0.34, look.band));
      if (look.motion === 'shapes')
        under.push(over(accent, 0.3, look.band), over('#ffffff', 0.16, look.band));
      if (look.motion === 'stripes') under.push(over(accent, 0.28, look.band));
      // alpha.18's that lie broadly where the words are: a band of light rising, lamps along the foot, crests rolling
      // along it, the second colour coming over the band, beams, mist, a spotlight, bars and tiles.
      if (look.motion === 'dawn') under.push(over(accent, 0.4, look.band));
      if (look.motion === 'lamps') under.push(over(accent, 0.6, look.band));
      if (look.motion === 'waves') under.push(over(accent, 0.45, look.band));
      if (look.motion === 'tint') under.push(accent);
      if (look.motion === 'rays') under.push(over('#ffffff', 0.14, look.band));
      if (look.motion === 'mist') under.push(over('#ffffff', 0.16, look.band));
      if (look.motion === 'spotlight') under.push(over('#ffffff', 0.22, look.band));
      if (look.motion === 'bars') under.push(over(accent, 0.6, look.band));
      if (look.motion === 'tiles') under.push(over(accent, 0.5, look.band), over('#ffffff', 0.32, look.band));
      expect(look.bandOpacity, d.id).toBeGreaterThanOrEqual(0.85);
      for (const colour of under)
        expect(contrastRatio(look.text, colour), `${d.id} on ${colour}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the gallery says how each moves: a design’s move its own way, another as given, each at its animation’s speed', () => {
    for (const d of made) {
      const t = templateOf(d.id);
      if (!t) continue;
      if (isDesignMotion(d.animation)) {
        const move = DESIGN_MOTIONS[d.animation];
        expect({ direction: t.direction, kind: t.kind, speed: t.speed }, d.id).toEqual({
          direction: move.direction,
          kind: move.kind,
          speed: move.speed,
        });
      } else {
        expect(d.direction, d.id).toBeDefined();
        expect(d.kind, d.id).toBeDefined();
        expect({ direction: t.direction, kind: t.kind }, d.id).toEqual({
          direction: d.direction,
          kind: d.kind,
        });
        expect(t.speed, d.id).toBe(animationById(d.animation).speed);
      }
      expect(t.feel, d.id).toBe(d.feel);
    }
  });
});
