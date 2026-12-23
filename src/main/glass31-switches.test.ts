import { expect, it } from 'vitest';
import { APPROVED_COLOURS_30 } from '../shared/appearance/approved-look30';
import { contrastRatio, over } from '../shared/contrast';
import { glass31, parts31, said31 } from './testing/glass31';

/* The switches' beads and the Pro / Simple knob (styles/buttons31.css, 9 and 10): glass over the switch's colour. */
const SHEET = 'styles/buttons31.css';
const OFF = said31(SHEET, 'linear-gradient(180deg, var(--g31-in), var(--g31-out))');
const ON = said31(SHEET, 'inset 0 -1px 0 var(--g31-metal), inset 0 0 0 1px var(--g31-bright), 0 0 0 1px');
const KNOB = said31(SHEET, 'var(--console-knob) !important');
const GROOVE = said31(SHEET, 'linear-gradient(180deg, #050506, #1b1b1f)');
const OTHER = said31(SHEET, 'color: #b9b9c2 !important');
/** The track of a switch that is on (shine31.css): a colour's own paint for it, else its main button's. */
const TRACK = said31('styles/shine31.css', 'background-color: var(--console-tg, var(--color-primary))')[
  'background-color'
] as string;
const groove = GROOVE['background']?.match(/#[0-9a-f]{6}/gu) ?? [];

it('a switch’s bead is found on its track, on and off, in all 55 colours: its ring or the line about it is 3:1', () => {
  expect(OFF['box-shadow']).toContain('inset 0 0 0 1px var(--g31-metal), 0 0 0 1px var(--g31-line)');
  expect(ON['box-shadow']).toContain('inset 0 0 0 1px var(--g31-bright), 0 0 0 1px var(--g31-line)');
  for (const entry of APPROVED_COLOURS_30) {
    const glass = glass31(entry);
    const track = glass.paint(TRACK).hex;
    for (const [state, ring, ground] of [
      ['on', 'var(--g31-bright)', track],
      ['off', 'var(--g31-metal)', glass.paint('var(--color-panel-3)').hex],
    ] as const)
      expect(
        Math.max(
          contrastRatio(glass.on(ring, ground), ground),
          contrastRatio(glass.on('var(--g31-line)', ground), ground),
        ),
        `${entry.id}, ${state}`,
      ).toBeGreaterThanOrEqual(3);
  }
});

it('a switch that is on is told from one that is off by its track, 1.6:1 or more in all 55 colours', () => {
  for (const entry of APPROVED_COLOURS_30) {
    const { paint } = glass31(entry);
    expect(
      contrastRatio(paint(TRACK).hex, paint('var(--color-panel-3)').hex),
      `${entry.id}, ${entry.name}`,
    ).toBeGreaterThanOrEqual(1.6);
  }
});

it('on and off are told by the bead too, which was the same white ball in both', () => {
  for (const entry of APPROVED_COLOURS_30) {
    const glass = glass31(entry);
    const track = glass.paint(TRACK).hex;
    // The middle of the bead: half way between the two ends of its light.
    const middle = (said: Record<string, string>, ground: string) =>
      over(glass.on(said['--g31-in'] ?? '', ground), 0.5, glass.on(said['--g31-out'] ?? '', ground));
    const [on, off] = [middle(ON, track), middle(OFF, glass.paint('var(--color-panel-3)').hex)].map((hex) =>
      [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)),
    );
    const apart = Math.hypot(...(on ?? []).map((c, i) => c - (off?.[i] ?? 0)));
    expect(apart, entry.id).toBeGreaterThanOrEqual(40);
  }
});

/** The knob is 32 px high; its word, 13 px on its middle, is never above or below these. */
const HIGH = 32;
const WORD = [9, 24.5] as const;

it('no light of the glass lies on Pro or Simple, and each reads at 4.5:1 or more in all 55 colours', () => {
  const layers = parts31((KNOB['background'] ?? '').replace(' !important', ''));
  expect(layers.at(-1)).toBe('var(--console-knob)');
  const lights = layers.slice(0, -1);
  expect(lights).toHaveLength(2);
  for (const light of lights) {
    const [, tall = 'NaN', at = 'NaN', unit] =
      /^radial-gradient\(ellipse \d+% (\d+)px at 50% (\d+)(px|%),/u.exec(light) ?? [];
    const middle = unit === '%' ? (Number(at) / 100) * HIGH : Number(at);
    const [from, to] = [middle - Number(tall), middle + Number(tall)];
    expect(to <= WORD[0] || from >= WORD[1], light).toBe(true);
  }
  for (const entry of APPROVED_COLOURS_30) {
    const { vars, paint } = glass31(entry);
    const resolve = (name: string) => {
      const value = vars[name] ?? '';
      return /^var\((--[\w-]+)\)$/u.exec(value)?.[1] ?? name;
    };
    const face = vars[resolve('--console-knob')] ?? '';
    const words = paint(`var(--console-knob-words)`).hex;
    // Across, every stop of the metal may be behind a letter; from top to foot, those in the word's room and beside it.
    const stops = [...face.matchAll(/(#[0-9a-f]{6})(?:\s+([\d.]+)%)?/giu)].map((m) => ({
      hex: m[1] ?? '',
      at: Number(m[2] ?? 50),
    }));
    expect(stops.length, entry.id).toBeGreaterThan(0);
    const down = face.startsWith('linear-gradient(180deg');
    for (const { hex } of stops.filter((s) => !down || (s.at > 20 && s.at < 80)))
      expect(contrastRatio(words, hex), `${entry.id}: ${hex}`).toBeGreaterThanOrEqual(4.5);
  }
});

it('which side is chosen is plainer than it was: a lit ring round it, and the other word quieter, still 7:1', () => {
  expect(groove).toHaveLength(2);
  const other = /#[0-9a-f]{6}/u.exec(OTHER['color'] ?? '')?.[0] ?? '';
  expect(KNOB['box-shadow']).toContain('inset 0 0 0 1px var(--g31-bright)');
  for (const ground of groove) {
    // It was #f1f1f4, as loud as the word that is chosen.
    expect(contrastRatio(other, ground)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(other, ground)).toBeLessThan(0.62 * contrastRatio('#f1f1f4', ground));
    for (const entry of APPROVED_COLOURS_30)
      expect(contrastRatio(glass31(entry).paint('var(--g31-bright)').hex, ground), entry.id).toBeGreaterThan(
        contrastRatio(other, ground) * 0.6,
      );
  }
});
