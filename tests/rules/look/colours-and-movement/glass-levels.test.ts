import { expect, it } from 'vitest';
import { APPROVED_COLOURS_30 } from '../../../../src/shared/appearance/colours/approved-look';
import { contrastRatio } from '../../../../src/shared/words/contrast';
import { glass31, parts31, said31 } from '../../../../src/main/testing/style-rules/glass';

/* The bead of every level and slider (styles/buttons.css, 10): glass in a ring of metal (alpha.31). */
const BEAD = said31('styles/buttons.css', 'var(--live-level-fill) 45%');
/** Its one gradient, as one line. */
const DRAWN = (BEAD['background'] ?? '').replaceAll('( ', '(').replaceAll(' )', ')');

it('is found on every ground a level lies on, in all 55 colours: its ring or the line about it is 3:1', () => {
  expect(BEAD['box-shadow']).toContain(
    'inset 0 0 0 1px var(--g31-metal), var(--g31-lit), 0 0 0 1px var(--g31-line)',
  );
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
  const [, light = '', heart, side = ''] = parts31(DRAWN.slice(DRAWN.indexOf('(') + 1, -1));
  expect(light).toBe('#ffffff');
  expect(heart).toBe('var(--live-level-fill) 45%');
  // No colour of its own at its side either: the level's, deeper.
  const own = side.replaceAll('color-mix(in srgb, var(--live-level-fill), #000000', '');
  expect(own).not.toMatch(/#|rgb|var\(/u);
  expect(Object.keys(BEAD).sort()).toEqual(['background', 'border', 'box-shadow']);
});

it('is no white ball, not even where the level is white: in a dark window its side is far darker than its heart', () => {
  const side = parts31(DRAWN.slice(DRAWN.indexOf('(') + 1, -1)).at(-1) ?? '';
  for (const entry of APPROVED_COLOURS_30.filter((c) => c.dark)) {
    const glass = glass31(entry);
    glass.vars['--live-level-fill'] = 'var(--console-sl)';
    const [heart, edge] = ['var(--live-level-fill)', side.replace(/ 100%$/u, '')].map(
      (c) => glass.paint(c).hex,
    );
    expect(contrastRatio(edge ?? '', heart ?? ''), entry.id).toBeGreaterThanOrEqual(1.5);
  }
});

it('the Sound desk’s rail is found on its ground, and what is filled in what is empty, in all 55 colours; its thumb is 20 px', () => {
  const rail = said31('sound/sound-desk.css', 'calc(10px + (100% - 20px) * var(--live-level, 0))');
  expect([rail['height'], rail['border']]).toEqual(['8px', '1px solid var(--window-line-strong)']);
  expect(rail['background']).toMatch(
    /^linear-gradient\(var\(--live-level-fill\), .* var\(--window-panel\)$/u,
  );
  const thumb = said31('sound/sound-desk.css', 'margin-top: -7px');
  expect([thumb['width'], thumb['height']]).toEqual(['20px', '20px']);
  for (const entry of APPROVED_COLOURS_30) {
    const { on } = glass31(entry);
    const { bg, s1 } = entry.t;
    for (const ground of [bg, s1])
      expect(
        contrastRatio(on('var(--color-line-strong)', ground), ground),
        `${entry.id}: its line on ${ground}`,
      ).toBeGreaterThanOrEqual(3);
    const empty = on('var(--color-panel)', bg);
    expect(
      contrastRatio(on('var(--console-sl)', empty), empty),
      `${entry.id}: filled and empty`,
    ).toBeGreaterThanOrEqual(3);
  }
});
