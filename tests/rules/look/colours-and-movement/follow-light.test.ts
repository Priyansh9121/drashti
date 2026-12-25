import { expect, it } from 'vitest';
import { APPROVED_COLOURS_30 } from '../../../../src/shared/appearance/colours/approved-look';
import { oklabMix } from '../../../../src/shared/appearance/colours/oklab';
import { contrastRatio, over } from '../../../../src/shared/words/contrast';
import { glass31, parts31, said31, saying31 } from '../../../../src/main/testing/style-rules/glass';
import { declarationsOf } from '../../../../src/main/testing/style-rules/window-style-rules';

/* What is pointed at in a list of choices, a pane of glass (ui/lists/follow-light.css; alpha.31). How it goes: ui/lists/follow-light.test.ts. */
const SHEET = 'ui/lists/follow-light.css';
const room = said31(SHEET, '--follow:');
/** The same where the keys are of the other kind than the window: dark in a light one, pale in a dark one. */
const own = (base: 'light' | 'dark') =>
  saying31('--follow-wash:').find((rule) =>
    rule.selectors.some((s) => s.includes(`[data-base='${base}'][data-key-tone='own']`)),
  )?.body;
/** How much of a mix is its second colour, or its first where that one says so. */
const share = (mix: string | undefined) =>
  Number(/ ([\d.]+)%(?:, transparent)?\)$/u.exec(mix ?? '')?.[1]) / 100;

it('has its words at 7:1 and its quiet ones at 4.5:1 in every colour, on a panel, a menu and the ground', () => {
  // A colour of glass may have a light of its own for its panes (`hv`), where that wash would be mud on them.
  const mix = /^var\(--console-hv, (.+)\)$/u.exec(room['--follow-wash'] ?? '')?.[1] ?? '';
  expect(mix).toMatch(/^color-mix\(in oklab, var\(--console-h2\), var\(--console-tx\) \d+%\)$/u);
  const lights = parts31(/^linear-gradient\((.+)\)$/su.exec(room['--follow'] ?? '')?.[1] ?? '').slice(1);
  expect(lights).toHaveLength(2);
  for (const light of lights)
    expect(light).toMatch(/^color-mix\(in srgb, var\(--follow-wash\) \d+%, transparent\)$/u);
  // Dark keys in a light window: the colour's own glow, not the keys' wash. Pale ones in a dark window: its own ground's.
  expect(own('light')).toContain(
    'var(--console-hv, color-mix(in oklab, var(--console-acb), var(--console-ac) 30%))',
  );
  expect(own('dark')).toContain(
    'var(--console-hv, color-mix(in oklab, var(--console-s3), var(--console-tx) 50%))',
  );
  for (const entry of APPROVED_COLOURS_30) {
    const { id, t, dark } = entry;
    const { paint } = glass31(entry);
    const ownKeys = t.kt !== undefined && t.kt !== t.tx;
    const mixed =
      ownKeys && !dark ? oklabMix(t.acb, 0.7, t.ac) : oklabMix(ownKeys ? t.s3 : t.h2, 1 - share(mix), t.tx);
    const wash = ('hv' in t ? t.hv : undefined) ?? mixed;
    for (const light of lights)
      for (const ground of ['bg', 's1', 's2'] as const) {
        const pane = over(wash, share(light), t[ground]);
        const at = `${id} on ${ground}`;
        expect(contrastRatio(t.tx, pane), at).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(paint(`var(--console-quiet-${ground})`).hex, pane), at).toBeGreaterThanOrEqual(
          4.5,
        );
        // It is seen, on the blackest ground as well (s83's own wash is all but black).
        if (light === lights[0]) expect(contrastRatio(t[ground], pane), at).toBeGreaterThan(1.25);
      }
  }
});

it('is one gradient and three lines without a blur, the same on the way as on the row, and never blurs what is behind', () => {
  const lines = parts31(room['--follow-edge'] ?? '');
  expect(lines).toHaveLength(3);
  for (const line of lines) expect(line).toMatch(/^inset 0 (?:0|-?1px) 0 (?:1px )?light-dark\(/u);
  const worn = saying31('var(--follow)').map((rule) =>
    rule.body.replace('background-color: var(--follow-ground, transparent); ', ''),
  );
  expect(worn).toHaveLength(2);
  expect(new Set(worn).size).toBe(1);
  for (const { file, selectors, body } of [...saying31('--follow'), ...saying31('var(--follow')].filter(
    (rule) => /--follow(?!-ground)/u.test(rule.body),
  )) {
    // The top bar's keys stand on metal or on the bar's glass, so their light is made with those
    // (key-words.test.ts has its words); every list's is this one.
    if (selectors.every((s) => s.endsWith('[data-top-keys]')))
      expect(['styles/buttons.css', 'styles/glass-material.css']).toContain(file);
    else expect(file).toBe(SHEET);
    expect(declarationsOf(body).map((d) => d.property)).not.toContain('backdrop-filter');
  }
});

it('leaves a chosen, a live and a dangerous row as they are, and what changes the screens', () => {
  const row = saying31('var(--follow)').find((rule) => rule.selectors.some((s) => s.includes(':hover')));
  for (const left of [
    "[aria-current='true']",
    '[data-live]',
    '[data-show-control]',
    '.text-danger',
    '.list-row-marked',
  ])
    expect(row?.selectors.join()).toContain(left);
});
