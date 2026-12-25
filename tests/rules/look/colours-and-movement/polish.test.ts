import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  APPROVED_COLOURS_30,
  approvedConsoleVars30,
} from '../../../../src/shared/appearance/colours/approved-look';
import { contrastRatio } from '../../../../src/shared/words/contrast';
import {
  declarationsOf,
  windowStyleRules,
} from '../../../../src/main/testing/style-rules/window-style-rules';

/* alpha.31's finish: small paint and edges that no other test would miss. */
const src = (path: string) =>
  readFileSync(new URL(`../../../../src/renderer/src/${path}`, import.meta.url), 'utf8');
const ALL = windowStyleRules();
const said = (file: string, selector: string, property: string) =>
  ALL.filter((r) => r.file === file && r.selectors.includes(selector))
    .flatMap((r) => declarationsOf(r.body))
    .filter((d) => d.property === property)
    .map((d) => d.value);

it('the ring that goes out when work is done is seen on every ground, in all 55 colours', () => {
  expect(said('ui/buttons/console-button-motion.css', '[data-console-ring30]', 'border')).toEqual([
    '1px solid var(--console-divider-active, var(--color-primary))',
  ]);
  for (const { id, t } of APPROVED_COLOURS_30) {
    const ring = approvedConsoleVars30(t)['--console-divider-active'] ?? '';
    for (const ground of [t.bg, t.s1, t.s2, t.s3])
      expect(contrastRatio(ring, ground), id).toBeGreaterThanOrEqual(3);
  }
});

it('a working button’s face becomes a bar a fifth of its height, near its foot, and the button keeps its size', () => {
  const morph = "[data-console-work-morph30='bar']";
  const face = `html[data-console-motion30='on'] ${morph} > [data-console-work-face30]`;
  const button = `html[data-arrangement='console'][data-console-motion30='on'] body:is(.operator, .editor, [data-console-private30]) [data-console-button30]${morph}`;
  const sheet = 'ui/buttons/console-button-motion.css';
  expect(said(sheet, face, 'clip-path')).toEqual(['inset(75% 0 5% round 4px)']);
  expect(said(sheet, button, 'border-color')).toEqual(['transparent']);
  for (const size of ['height', 'width', 'inset', 'padding'])
    expect([...said(sheet, face, size), ...said(sheet, button, size)], size).toEqual([]);
});

it('the tools stand further apart only where the window has room, whatever is live', () => {
  const rail = ":root[data-arrangement='console'] .placed-tools[data-tool-placement='rail']";
  const roomy = ALL.filter((r) => r.selectors.includes(rail) && r.body.includes('--room-tool: '));
  expect(roomy.map((r) => [r.media, r.body])).toEqual([
    [['@media (width >= 1200px) and (height >= 820px)'], '--room-tool: 12px;'],
    // And nearer only where Drashti's least window on Windows has none.
    [['@media (height < 614px)'], '--room-tool: 2px;'],
  ]);
});

it('a drawer’s shadow falls to its open side, in the same blur and spread as every other', () => {
  const shadow = (name: string) =>
    new RegExp(`--shadow-${name}:([^;]+);`, 'u')
      .exec(src('styles/app.css'))?.[1]
      ?.replace(/\s+/gu, ' ')
      .trim();
  expect(shadow('drawer')).toBe(shadow('overlay')?.replace(' 0 24px 52px ', ' -18px 0 52px '));
  expect(src('ui/dialogs/Dialog.tsx')).toMatch(/right\s*\?\s*'h-full border-l shadow-drawer'/u);
});

it('ticks and rounds of the operator’s windows wear the colour’s accent', () => {
  expect(src('styles/app.css')).toContain(
    "body:is(.operator, .editor, [data-console-private30]) input:is([type='checkbox'], [type='radio']) {\n    accent-color: var(--color-accent);",
  );
});

it('no sheet of the operator’s windows asks for a weight the app does not carry', () => {
  const carried = new Set(
    [...src('render/letters/fonts.css').matchAll(/font-weight: (\d+)/gu)].map(([, weight]) => weight),
  );
  expect([...carried].sort()).toEqual(['400', '500', '700']);
  const asked = ALL.filter((r) => !/^(?:web|output|render)\//u.test(r.file)).flatMap((r) =>
    declarationsOf(r.body)
      .filter((d) => d.property === 'font-weight' && /^\d+$/u.test(d.value) && !carried.has(d.value))
      .map((d) => `${r.file}: ${r.selectors.join()} ${d.value}`),
  );
  expect(asked).toEqual([]);
});
