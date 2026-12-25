import {
  APPROVED_COLOURS_30,
  approvedConsoleVars30,
  VEIL31,
} from '../../../../src/shared/appearance/colours/approved-look';
import { hexToOklch, oklchToHex } from '../../../../src/shared/appearance/colours/oklch';
import { contrastRatio, over } from '../../../../src/shared/words/contrast';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('uses the authored Console region surfaces, soft controls and red live words', () => {
  const css = readFileSync(join(__dirname, '../../../../src/renderer/src/styles/console-look.css'), 'utf8');
  expect(css).toContain('--color-ink: var(--console-s1)');
  expect(css).toContain('--color-ink: var(--console-bg)');
  expect(css).toContain('background-color: var(--console-s2)');
  expect(css).toContain('border-radius: 11px');
  expect(css).toContain('inset 3px 0 0 var(--console-ac)');
  expect(css).toMatch(/#live-preview-title\[data-lit='true'\][^}]*color:\s*var\(--console-live\)/u);
  // Over a colour's moving light the red word would read 2 to 1: there LIVE is in the words' own colour, its dot red.
  const light = readFileSync(join(__dirname, '../../../../src/renderer/src/styles/light.css'), 'utf8');
  expect(light).toMatch(/#live-preview-title\[data-lit='true'\] \{\s*color:\s*var\(--console-tx\)/u);
  // The veil under the middle's words, as strong as the colours' own numbers for it (`wbg`) were worked out with.
  expect(light).toContain(
    `--l31-veil: color-mix(in srgb, var(--console-bg) ${String(VEIL31)}%, transparent);`,
  );
  expect(light).toMatch(/& \[data-zone='middle'\] \{\s*background-color: var\(--l31-veil\);/u);
});

it('uses authored muted ink exactly on each readable ground, else the quietest that still reads, always quieter than the words', () => {
  for (const { id, t } of APPROVED_COLOURS_30) {
    const vars = approvedConsoleVars30(t);
    // The ground and the panels as they are, and with the colour's own light at its strongest behind them: 7 on both, as
    // alpha.30 had it, and a quiet word still looks quieter than a full one.
    const lit = { bg: t.wbg, s1: t.w1, s2: t.s2, s3: t.s3 };
    for (const ground of ['bg', 's1', 's2', 's3'] as const) {
      const ink = vars[`--console-quiet-${ground}`];
      if (!ink) throw new Error('Missing contextual quiet paint');
      const what = `${id} on ${ground}`;
      const reads = (words: string) =>
        contrastRatio(words, t[ground]) >= 7 && contrastRatio(words, lit[ground]) >= 7;
      expect(contrastRatio(ink, t[ground]), what).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(ink, lit[ground]), `${what}, its light at its strongest`).toBeGreaterThanOrEqual(
        7,
      );
      expect(contrastRatio(t.tx, ink), `${what}, quieter than the words`).toBeGreaterThanOrEqual(1.5);
      if (reads(t.mu)) {
        expect(ink, what).toBe(t.mu);
        continue;
      }
      // No further from the muted ink than reading needs: a hundredth back towards it would no longer read.
      const steps = Array.from({ length: 101 }, (_, i) => over(t.tx, i / 100, t.mu));
      const at = steps.indexOf(ink);
      expect(at, `${what}: ${ink} is between the muted ink and the words`).toBeGreaterThan(0);
      expect(reads(steps[at - 1] ?? ''), `${what}: a step quieter`).toBe(false);
    }
  }
});

it('keeps the picture border transparent and draws matching red viewfinder paint above it', () => {
  const css = readFileSync(join(__dirname, '../../../../src/renderer/src/styles/console-look.css'), 'utf8');
  expect(css).toMatch(/\[data-testid='live-preview'\]\.border-live-edge[^}]*border-color:\s*transparent/u);
  expect(css).toMatch(
    /\[data-testid='live-corners'\]\[data-lit='true'\]::before[^}]*border-color:\s*var\(--console-live\)/u,
  );
  expect(css).toMatch(/\[data-today-place\][^}]*background-color:\s*var\(--console-bg\)/u);
  expect(css).toContain('width: fit-content');
});

it('keeps the selected row counts readable on the actual accent tint, laid solid on its panel', () => {
  const css = readFileSync(join(__dirname, '../../../../src/renderer/src/styles/console-look.css'), 'utf8');
  expect(css).toMatch(/\[aria-current='true'\] \{[^}]*background-color: var\(--console-selected\)/u);
  for (const { t } of APPROVED_COLOURS_30) {
    const parts = t.acs.match(/[\d.]+/gu)?.map(Number);
    if (parts?.length !== 4) throw new Error('Invalid authored selected tint');
    const colour = `#${parts
      .slice(0, 3)
      .map((channel) => channel.toString(16).padStart(2, '0'))
      .join('')}`;
    const ground = over(colour, parts[3] ?? 0, t.s1);
    expect(approvedConsoleVars30(t)['--console-selected']).toBe(ground);
    const ink = approvedConsoleVars30(t)['--console-quiet-selected'];
    if (!ink) throw new Error('Missing selected row quiet paint');
    expect(contrastRatio(ink, ground)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(t.tx, ink)).toBeGreaterThanOrEqual(1.5);
  }
});

it('uses the authored deep live badge fill with readable white words', () => {
  const css = readFileSync(join(__dirname, '../../../../src/renderer/src/styles/console-look.css'), 'utf8');
  expect(contrastRatio('#ffffff', '#d91e2a')).toBeGreaterThanOrEqual(4.5);
  expect(css).toMatch(
    /\[data-appearance\]\s+\[data-badge\]\.bg-live\s*\{[^}]*background-color:\s*#d91e2a;[^}]*color:\s*#ffffff/u,
  );
});

it('uses the authored faint header edge and contextual off-cover words', () => {
  const css = readFileSync(join(__dirname, '../../../../src/renderer/src/styles/console-look.css'), 'utf8');
  expect(css).toMatch(
    /\[data-header\]\s*\{[^}]*border-bottom-color:\s*var\(--console-ln\);[^}]*box-shadow:\s*none/u,
  );
  expect(css).toContain('--bar-faint: var(--console-quiet-s3)');
});

it('keeps authored header ornaments and Next gold visible without recolouring status words', () => {
  const css = readFileSync(join(__dirname, '../../../../src/renderer/src/styles/console-look.css'), 'utf8');
  expect(css).toMatch(/\[data-header\]\s*\{[^}]*--color-header-field:\s*var\(--console-hdd\)/u);
  expect(css).toMatch(
    /\[data-on='true'\]\s*>\s*span\[aria-hidden='true'\][^}]*background-color:\s*var\(--console-hdd\)/u,
  );
  expect(css).toMatch(/\[data-next-flame='under'\][^}]*background-color:\s*var\(--console-hdd\)/u);
  // The screens' count: a solid disc since alpha.31 (over a metal bar a see-through one read 5 to 1), also with more
  // contrast asked for; its number keeps the bar's own ink.
  // A gold thinned over black, which looks olive, is a warm brown there of the same lightness (25 Dec 2026).
  expect(css).toMatch(
    /\.bg-header-field\\\/25\s*\{\s*background-color:\s*oklch\(\s*from var\(--console-hdc\) l c\s+calc\(\s*h - \(h - 58\) \* clamp\(0, \(0\.5 - l\) \* 99, 1\) \* clamp\(0, \(h - 66\) \* 99, 1\) \*\s*clamp\(0, \(120 - h\) \* 99, 1\)\s*\)\s*\)/u,
  );
  const turned: string[] = [];
  for (const { id, t } of APPROVED_COLOURS_30) {
    expect(t.hdc, id).toMatch(/^#[0-9a-f]{6}$/u);
    const { l, c, h } = hexToOklch(t.hdc);
    const olive = l < 0.5 && c > 0.01 && h > 66 && h < 120;
    if (olive) turned.push(id);
    const disc = olive ? oklchToHex({ l, c, h: 58 }) : t.hdc;
    expect(contrastRatio(t.hdt, disc), id).toBeGreaterThanOrEqual(7);
  }
  // s84 has a disc of its own (glass-material.css): the three golds on black are what this is for.
  expect(turned.sort()).toEqual(['s11', 's37', 's58', 's84']);
});

it('joins the two native Wallpaper targets into one soft shape without removing either', () => {
  const css = readFileSync(join(__dirname, '../../../../src/renderer/src/styles/console-look.css'), 'utf8');
  expect(css).toMatch(
    /\.arrangement-wallpaper-main[^}]*border-start-end-radius:\s*0;[^}]*border-end-end-radius:\s*0/u,
  );
  expect(css).toMatch(
    /\.arrangement-wallpaper-choose[^}]*border-start-start-radius:\s*0;[^}]*border-end-start-radius:\s*0/u,
  );
});

it('keeps native rail captions whole with authored real gaps and unchanged icon pixels', () => {
  const css = readFileSync(join(__dirname, '../../../../src/renderer/src/styles/console-look.css'), 'utf8');
  const native = readFileSync(
    join(__dirname, '../../../../src/renderer/src/operator/tools/tool-rail-placement.css'),
    'utf8',
  );
  expect(css).toContain('--room-tool-min: 55px');
  expect(css).toContain('--room-tool-min: 46px');
  expect(native).toContain('--room-tool-icon-box: 20px');
  expect(native).toContain('--room-caption-shrink: 0');
  expect(native).toContain('gap: var(--room-tool, 0px)');
  expect(native).toContain('width: var(--room-rail-width, 58px)');
  expect(css).not.toContain('inset 0 0 0 3px var(--console-s1)');
});

// alpha.31's moving light (appearance/MovingLight.tsx): decoration, under every word and control of the window.
it('keeps the moving light under everything, where no press lands on it, and out of forced colours and more contrast', () => {
  const css = readFileSync(join(process.cwd(), 'src/renderer/src/styles/light.css'), 'utf8');
  expect(css).toMatch(/\.light31 \{[^}]*z-index: 0;[^}]*pointer-events: none;/u);
  // All else stands over it, but for the line that runs along the metal, 2 px of the bar's own edge, and the number typed
  // to jump to a row, which floats over the window by itself.
  expect(css).toMatch(
    /& > :not\(\.light31, \[data-testid='jump-box'\]\) \{\s*position: relative;\s*z-index: 1;/u,
  );
  expect(css).toMatch(/\.light31\[data-run31\] \{[^}]*height: 2px;/u);
  expect(css).toMatch(
    /@media \(forced-colors: active\) or \(prefers-contrast: more\) \{\s*\.light31 \{\s*display: none;/u,
  );
});

// approved-look.ts keyTop30 works this top out, so that a ring on the key keeps 3:1 there.
it('draws a key from the light top its ring is measured on', () => {
  const css = readFileSync(join(__dirname, '../../../../src/renderer/src/styles/buttons.css'), 'utf8');
  expect(css.replace(/\s+/gu, ' ')).toContain(
    '--k3-face-a: light-dark( color-mix(in oklab, var(--console-s1), #ffffff 70%), color-mix(in oklab, var(--console-s3), #ffffff 15%) );',
  );
});

it('draws the words of an empty field quieter than the quiet ones, so they never look typed, and still to be read', () => {
  for (const { id, t } of APPROVED_COLOURS_30) {
    const vars = approvedConsoleVars30(t);
    const ink = vars['--console-empty-field'] ?? '';
    for (const ground of [t.bg, t.s1, t.s2, t.s3, t.wbg, t.w1])
      expect(contrastRatio(ink, ground), `${id} on ${ground}`).toBeGreaterThanOrEqual(4.6);
    // Further from typed words than the quiet ones have to be (1.5), and quieter than those in every colour.
    expect(contrastRatio(t.tx, ink), `${id}: from typed words`).toBeGreaterThanOrEqual(1.8);
    expect(contrastRatio(t.tx, ink), `${id}: quieter than the quiet words`).toBeGreaterThan(
      contrastRatio(t.tx, vars['--console-quiet-s2'] ?? ''),
    );
  }
  // One's own colours keep their own ink there.
  expect(approvedConsoleVars30()['--console-empty-field']).toBe('initial');
  const css = readFileSync(join(__dirname, '../../../../src/renderer/src/styles/console-look.css'), 'utf8');
  expect(css).toMatch(
    /:is\(input, textarea\):not\(\[data-dissolving31\], \[data-header\] \*\)::placeholder \{\s*color: var\(--console-empty-field, var\(--color-faint\)\);/u,
  );
});
