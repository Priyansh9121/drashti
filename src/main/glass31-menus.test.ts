import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { APPROVED_COLOURS_30 } from '../shared/appearance/approved-look30';
import { insetOf31 } from '../renderer/src/motion/console-choice-motion30';
import { contrastRatio } from '../shared/contrast';
import { glass31, parts31, saying31 } from './testing/glass31';
import { declarationsOf } from './testing/window-style-rules';

/* A menu and a tip: a solid pane with an edge of glass (styles/buttons31.css, after 10; alpha.31). */
const read = (file: string) => readFileSync(new URL(`../renderer/src/${file}`, import.meta.url), 'utf8');
const [PANE, ...more] = saying31('var(--shadow-overlay);').filter((r) =>
  r.selectors.some((s) => s.includes('[data-console-choice-menu]')),
);
const said = declarationsOf(PANE?.body ?? '');
/** The way each light of the edge reaches in from it, in px. */
const reach = (light: string) =>
  Math.max(
    ...(light.replace(/^inset/u, '').match(/-?\d+(?:px)?(?= |$)/gu) ?? []).map((n) =>
      Math.abs(parseInt(n, 10)),
    ),
  );

it('is an edge alone: lines without a blur, none more than 3 px in, where no word begins', () => {
  expect(more).toEqual([]);
  expect(said.map((d) => d.property)).toEqual(['box-shadow']);
  const lights = parts31(said[0]?.value ?? '');
  expect(lights.pop()).toBe('var(--shadow-overlay)');
  expect(lights).toHaveLength(5);
  for (const light of lights) {
    const lengths = /^inset ((?:-?\d+(?:px)? )+)/u.exec(light)?.[1]?.trim().split(' ') ?? [];
    expect(lengths.length, light).toBeGreaterThanOrEqual(3);
    expect(lengths[2], `${light}: no blur`).toBe('0');
    expect(reach(`inset ${lengths.join(' ')}`), light).toBeLessThanOrEqual(3);
  }
  // Each pane keeps 4 px or more round what it says.
  expect(read('ui/Menu.tsx')).toContain(
    "'z-50 min-w-48 rounded-lg border border-line-strong bg-panel-2 p-1 shadow-overlay'",
  );
  expect(read('ui/Tooltip.tsx')).toMatch(
    /border-line-strong bg-panel-3 px-2 py-1 text-xs text-fg shadow-overlay/u,
  );
  expect(read('editor/WordsGroup.tsx')).toMatch(
    /rounded-lg border border-line-strong bg-panel-2 p-3 shadow-overlay/u,
  );
});

it('stands on a solid ground, where its words read at 7:1 in all 55 colours', () => {
  for (const entry of APPROVED_COLOURS_30) {
    const { paint } = glass31(entry);
    for (const [words, ground] of [
      ['var(--color-fg)', 'var(--color-panel-2)'],
      ['var(--console-quiet-s2)', 'var(--color-panel-2)'],
      ['var(--color-fg)', 'var(--color-panel-3)'],
    ] as const) {
      expect(paint(ground).a, entry.id).toBe(1);
      expect(
        contrastRatio(paint(words).hex, paint(ground).hex),
        `${entry.id}: ${words} on ${ground}`,
      ).toBeGreaterThanOrEqual(7);
    }
  }
});

it('is there while the menu opens: its face carries the lights that lie within, and a plain menu has none', () => {
  // As the browser gives them back: the colour first, `inset` last.
  const [light, line, shadow] = [
    'rgba(255, 255, 255, 0.58) 0px 1px 0px 0px inset',
    'color(srgb 1 1 1 / 0.09) 0px 0px 0px 1px inset',
    'rgba(0, 0, 0, 0.6) 0px 24px 48px -12px',
  ];
  expect(insetOf31([light, line, shadow].join(', '))).toBe([light, line].join(', '));
  expect(insetOf31(shadow)).toBe('none');
  expect(insetOf31('none')).toBe('none');
});
