import { expect, it } from 'vitest';
import { APPROVED_COLOURS_30 } from '../shared/appearance/approved-look30';
import { contrastRatio } from '../shared/contrast';
import { glass31, parts31, said31 } from './testing/glass31';

/* The bead of every level and slider (styles/buttons31.css, 10): glass in a ring of metal (alpha.31). */
const BEAD = said31('styles/buttons31.css', 'var(--live-level-fill) 42% 58%');

it('is found on every ground a level lies on, in all 55 colours: its ring or the line about it is 3:1', () => {
  expect(BEAD['box-shadow']).toContain('inset 0 0 0 1px var(--g31-metal), 0 0 0 1px var(--g31-line)');
  for (const entry of APPROVED_COLOURS_30) {
    const { t, id } = entry;
    const { on } = glass31(entry);
    for (const ground of [t.bg, t.s1, t.s2, t.s3, t.wbg, t.w1])
      expect(
        Math.max(
          contrastRatio(on('var(--g31-metal)', ground), ground),
          contrastRatio(on('var(--g31-line)', ground), ground),
        ),
        `${id} on ${ground}`,
      ).toBeGreaterThanOrEqual(3);
  }
});

it('shows the level’s own colour through it, muted or not, and has the place and the size it had', () => {
  const layers = parts31(BEAD['background'] ?? '');
  expect(layers.slice(0, 3)).toEqual(['var(--g31-point)', 'var(--g31-gather)', 'var(--g31-thick)']);
  expect(layers).toHaveLength(5);
  // No colour of its own in it: the level's, and light.
  const own = (layers[4] ?? '').replaceAll('color-mix(in srgb,', '').replaceAll('#ffffff', '');
  expect(own.replaceAll('var(--live-level-fill)', '')).not.toMatch(/#|rgb|var\(/u);
  expect(Object.keys(BEAD).sort()).toEqual(['background', 'border', 'box-shadow']);
});

it('is no white ball, not even where the level is white: in a dark window its side is far darker than its heart', () => {
  const beside = (parts31(BEAD['background'] ?? '')[3] ?? '').replaceAll('( ', '(').replaceAll(' )', ')');
  const dark = /^radial-gradient\(circle at 50% 46%, rgb\(0 0 0 \/ 0%\) 2px, light-dark\((.+)\) 6px\)$/u.exec(
    beside,
  );
  const [inLight = '', inDark = ''] = parts31(dark?.[1] ?? '');
  expect(inLight).toBe('rgb(0 0 0 / 0%)');
  for (const entry of APPROVED_COLOURS_30.filter((c) => c.dark)) {
    const glass = glass31(entry);
    const heart = glass.paint('var(--console-sl)').hex;
    expect(contrastRatio(glass.on(inDark, heart), heart), entry.id).toBeGreaterThanOrEqual(1.5);
  }
});
