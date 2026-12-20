import { APPROVED_COLOURS_30, approvedConsoleVars30 } from '../shared/appearance/approved-look30';
import { contrastRatio, over } from '../shared/contrast';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('uses the authored Console region surfaces, soft controls and red live words', () => {
  const css = readFileSync(join(__dirname, '../renderer/src/styles/console-look30.css'), 'utf8');
  expect(css).toContain('--color-ink: var(--console-s1)');
  expect(css).toContain('--color-ink: var(--console-bg)');
  expect(css).toContain('background-color: var(--console-s2)');
  expect(css).toContain('border-radius: 11px');
  expect(css).toContain('inset 3px 0 0 var(--console-ac)');
  expect(css).toMatch(/#live-preview-title\[data-lit='true'\][^}]*color:\s*var\(--console-live\)/u);
});

it('uses authored muted ink exactly on each readable ground, retaining seven-to-one words', () => {
  for (const { t } of APPROVED_COLOURS_30) {
    const vars = approvedConsoleVars30(t);
    for (const ground of ['bg', 's1', 's2', 's3'] as const) {
      const ink = vars[`--console-quiet-${ground}`];
      expect(ink).toBe(contrastRatio(t.mu, t[ground]) >= 7 ? t.mu : t.tx);
      if (!ink) throw new Error('Missing contextual quiet paint');
      expect(contrastRatio(ink, t[ground])).toBeGreaterThanOrEqual(7);
    }
  }
});

it('keeps the picture border transparent and draws matching red viewfinder paint above it', () => {
  const css = readFileSync(join(__dirname, '../renderer/src/styles/console-look30.css'), 'utf8');
  expect(css).toMatch(/\[data-testid='live-preview'\]\.border-live-edge[^}]*border-color:\s*transparent/u);
  expect(css).toMatch(
    /\[data-testid='live-corners'\]\[data-lit='true'\]::before[^}]*border-color:\s*var\(--console-live\)/u,
  );
  expect(css).toMatch(/\[data-today-place\][^}]*background-color:\s*var\(--console-bg\)/u);
  expect(css).toContain('width: fit-content');
});

it('keeps the selected row counts readable on the actual accent tint', () => {
  for (const { t } of APPROVED_COLOURS_30) {
    const parts = t.acs.match(/[\d.]+/gu)?.map(Number);
    if (parts?.length !== 4) throw new Error('Invalid authored selected tint');
    const colour = `#${parts
      .slice(0, 3)
      .map((channel) => channel.toString(16).padStart(2, '0'))
      .join('')}`;
    const ground = over(colour, parts[3] ?? 0, t.s1);
    const ink = approvedConsoleVars30(t)['--console-quiet-selected'];
    if (!ink) throw new Error('Missing selected row quiet paint');
    expect(contrastRatio(ink, ground)).toBeGreaterThanOrEqual(7);
  }
});

it('uses the authored deep live badge fill with readable white words', () => {
  const css = readFileSync(join(__dirname, '../renderer/src/styles/console-look30.css'), 'utf8');
  expect(contrastRatio('#ffffff', '#d91e2a')).toBeGreaterThanOrEqual(4.5);
  expect(css).toMatch(
    /:not\(\[data-appearance\^='own-'\]\)\s+\[data-badge\]\.bg-live\s*\{[^}]*background-color:\s*#d91e2a;[^}]*color:\s*#ffffff/u,
  );
});

it('uses the authored faint header edge and contextual off-cover words', () => {
  const css = readFileSync(join(__dirname, '../renderer/src/styles/console-look30.css'), 'utf8');
  expect(css).toMatch(
    /\[data-header\]\s*\{[^}]*border-bottom-color:\s*var\(--console-ln\);[^}]*box-shadow:\s*none/u,
  );
  expect(css).toContain('--bar-faint: var(--console-quiet-s3)');
});

it('keeps authored header ornaments and Next gold visible without recolouring status words', () => {
  const css = readFileSync(join(__dirname, '../renderer/src/styles/console-look30.css'), 'utf8');
  expect(css).toMatch(/\[data-header\]\s*\{[^}]*--color-header-field:\s*var\(--console-hdd\)/u);
  expect(css).toMatch(
    /\[data-on='true'\]\s*>\s*span\[aria-hidden='true'\][^}]*background-color:\s*var\(--console-hdd\)/u,
  );
  expect(css).toMatch(/\[data-next-flame='under'\][^}]*background-color:\s*var\(--console-hdd\)/u);
  for (const { id, t } of APPROVED_COLOURS_30) {
    // Header ornaments keep the original 25%-disc treatment; its number keeps header ink.
    expect(contrastRatio(t.hdt, over(t.hdd, 0.25, t.hd)), id).toBeGreaterThanOrEqual(7);
  }
});

it('joins the two native Wallpaper targets into one soft shape without removing either', () => {
  const css = readFileSync(join(__dirname, '../renderer/src/styles/console-look30.css'), 'utf8');
  expect(css).toMatch(
    /\.arrangement-wallpaper-main[^}]*border-start-end-radius:\s*0;[^}]*border-end-end-radius:\s*0/u,
  );
  expect(css).toMatch(
    /\.arrangement-wallpaper-choose[^}]*border-start-start-radius:\s*0;[^}]*border-end-start-radius:\s*0/u,
  );
});

it('keeps native rail captions whole with authored real gaps and unchanged icon pixels', () => {
  const css = readFileSync(join(__dirname, '../renderer/src/styles/console-look30.css'), 'utf8');
  const native = readFileSync(join(__dirname, '../renderer/src/operator/tool-rail-placement.css'), 'utf8');
  expect(css).toContain('--room-tool-min: 55px');
  expect(css).toContain('--room-tool-min: 46px');
  expect(native).toContain('--room-tool-icon-box: 20px');
  expect(native).toContain('--room-caption-shrink: 0');
  expect(native).toContain('gap: var(--room-tool, 0px)');
  expect(native).toContain('width: var(--room-rail-width, 58px)');
  expect(css).not.toContain('inset 0 0 0 3px var(--console-s1)');
});
