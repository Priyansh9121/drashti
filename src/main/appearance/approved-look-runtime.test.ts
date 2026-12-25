import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createConsoleAppearanceService } from './appearance-service';
import { APPEARANCE_FILE } from './appearance-file';
import { contrastRatio } from '../../shared/words/contrast';
import { neverWanted31 } from '../../shared/appearance/colours/derive';
import {
  CLEAR_COLOUR_IDS,
  clearTokenName,
  COMBINATION_TOOL_IDS,
  GROUP_COLOUR_CONTEXTS,
  GROUP_COLOUR_SLUGS,
  groupTokenName,
  TOOL_COLOUR_CONTEXTS,
  toolTokenName,
} from '../../shared/appearance/combinations/combination-contract';
import { APPROVED_COLOURS_30 } from '../../shared/appearance/colours/approved-look';
import approved from '../../shared/appearance/colours/approved-colours30.json';
import { COLOUR_COUNT } from '../../shared/appearance/colours/colour-count.fixture';

it('offers every approved colour and keeps Console through a retired arrangement command', () => {
  const userData = mkdtempSync(join(tmpdir(), 'look30-'));
  const service = createConsoleAppearanceService({ userData, say: () => undefined });
  expect(service.list()).toHaveLength(COLOUR_COUNT);
  expect(service.choose('s55')).toBe(true);
  expect(service.now().vars['--color-ink']).toBe('#071232');
  expect(service.now().vars['--wordmark']).toBe('#ffffff');
  expect(service.choose('arrangement:night')).toBe(false);
  expect(service.now().arrangement).toBe('console');
  const reopened = createConsoleAppearanceService({ userData, say: () => undefined });
  expect(reopened.shown().id).toBe('s55');
});

it('opens each colour alpha.30 had as the one that took its place, and leaves its file as it was', () => {
  const opens = approved.dropped.flatMap((d) => ('opens' in d ? [d] : []));
  expect(opens).toHaveLength(51);
  for (const { id, name, opens: now } of opens) {
    const userData = mkdtempSync(join(tmpdir(), 'look30-gone-'));
    const file = join(userData, APPEARANCE_FILE);
    // As alpha.30 wrote it: its one arrangement, its one layout.
    const saved = JSON.stringify({
      version: 1,
      choice: id,
      motion: 'calm',
      arrangement: 'console',
      layout: 'saral',
      colourState: { version: 1, selections: { console: { mode: 'chosen', id } } },
    });
    writeFileSync(file, saved);
    const service = createConsoleAppearanceService({ userData, say: () => undefined });
    expect(service.shown().id, name).toBe(now);
    expect(service.now().id, name).toBe(now);
    expect(readFileSync(file, 'utf8'), name).toBe(saved);
  }
});

it('opens retired alpha.29 settings as Console and an approved colour', () => {
  const userData = mkdtempSync(join(tmpdir(), 'look30-old-'));
  writeFileSync(
    join(userData, APPEARANCE_FILE),
    JSON.stringify({ version: 1, choice: 'white', motion: 'calm', arrangement: 'night', layout: 'ek' }),
  );
  const service = createConsoleAppearanceService({ userData, say: () => undefined });
  expect(service.now().arrangement).toBe('console');
  expect(service.now().layout).toBe('saral');
  expect(service.list().some((entry) => entry.id === service.shown().id)).toBe(true);
});

it('keeps a saved custom appearance chosen through the Console upgrade', () => {
  const userData = mkdtempSync(join(tmpdir(), 'look30-own-'));
  const own = { id: 'own-abc123', name: 'Saved custom', base: 'dark', accent: '#5aa2ff' };
  writeFileSync(
    join(userData, APPEARANCE_FILE),
    JSON.stringify({
      version: 1,
      choice: own.id,
      motion: 'calm',
      arrangement: 'night',
      layout: 'ek',
      own: [own],
    }),
  );
  const service = createConsoleAppearanceService({ userData, say: () => undefined });
  expect(service.shown().id).toBe(own.id);
  expect(service.now().arrangement).toBe('console');
  expect(service.own()).toMatchObject([own]);
  expect(service.list().filter((entry) => entry.id === own.id)).toHaveLength(1);
});

it('gives no colour a tool’s, a group’s or a clear’s mark from the old shared palette: one’s own is as quiet as the 55', () => {
  const service = createConsoleAppearanceService({
    userData: mkdtempSync(join(tmpdir(), 'look30-disc-')),
    say: () => undefined,
  });
  const roles = [
    ...COMBINATION_TOOL_IDS.flatMap((id) =>
      TOOL_COLOUR_CONTEXTS.map((context) => toolTokenName(id, context)),
    ),
    ...CLEAR_COLOUR_IDS.map(clearTokenName),
    ...Object.values(GROUP_COLOUR_SLUGS).flatMap((slug) =>
      GROUP_COLOUR_CONTEXTS.map((context) => groupTokenName(slug, context)),
    ),
  ];
  expect(roles).toHaveLength(11 * 5 + 6 + 8 * 2);
  const none = Object.fromEntries(roles.map((role) => [role, 'initial']));
  for (const base of ['dark', 'light'] as const)
    expect(service.make({ name: `Placeholder ${base}`, base, accent: '#5aa2ff' }).ok, base).toBe(true);
  for (const { id, name } of service.list()) {
    expect(service.choose(id), name).toBe(true);
    const { vars } = service.now();
    expect(Object.fromEntries(roles.map((role) => [role, vars[role]])), name).toEqual(none);
  }
});

it('resolves the public Next and LIVE indicator roles in every approved palette', () => {
  const userData = mkdtempSync(join(tmpdir(), 'look30-indicators-'));
  const service = createConsoleAppearanceService({ userData, say: () => undefined });
  for (const palette of APPROVED_COLOURS_30) {
    expect(service.choose(palette.id)).toBe(true);
    const vars = service.now().vars;
    expect(vars['--color-next'], palette.id).toBe(palette.t.nx);
    expect(vars['--color-live-edge'], palette.id).toBe(palette.t.live);
    expect(contrastRatio(vars['--color-next'] ?? '', palette.t.s1), palette.id).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(vars['--color-live-edge'] ?? '', palette.t.s2), palette.id).toBeGreaterThanOrEqual(
      3,
    );
    const words = vars['--color-next-fg'];
    expect(typeof words).toBe('string');
    expect(contrastRatio(words ?? '', palette.t.s1), palette.id).toBeGreaterThanOrEqual(4.5);
    // Over the colour's own moving light at its strongest: Next's bar, and its word.
    expect(contrastRatio(vars['--color-next'] ?? '', palette.t.w1), palette.id).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(words ?? '', palette.t.wbg), palette.id).toBeGreaterThanOrEqual(7);
  }
});

it('says ON AIR and what worked in one’s own colour’s main paint, as the 55 do: never in violet or green', () => {
  const service = createConsoleAppearanceService({
    userData: mkdtempSync(join(tmpdir(), 'look31-signs-')),
    say: () => undefined,
  });
  for (const [base, accent] of [
    ['dark', '#5aa2ff'],
    ['dark', '#888888'],
    ['light', '#39688e'],
    ['light', '#fff196'],
  ] as const) {
    expect(service.make({ name: `Placeholder ${base} ${accent}`, base, accent }).ok, accent).toBe(true);
    const { vars } = service.now();
    const of = (name: string) => vars[name] ?? '';
    expect(of('--color-onair'), accent).toBe(of('--console-ac'));
    expect(of('--color-success'), accent).toBe(of('--console-ac'));
    expect(of('--color-success-bg'), accent).toBe(of('--console-s1'));
    expect(of('--color-success-fg'), accent).toBe(of('--console-tx'));
    for (const name of ['onair', 'success', 'success-bg', 'success-fg'])
      expect(neverWanted31(of(`--color-${name}`)), `${accent}: ${name}`).toBe(false);
    // Its words were worked out for the main paint already: on the violet they were 3.4:1 in a dark colour.
    expect(contrastRatio(of('--console-onair-words'), of('--color-onair')), accent).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(contrastRatio(of('--color-success-fg'), of('--color-success-bg')), accent).toBeGreaterThanOrEqual(
      7,
    );
    expect(contrastRatio(of('--color-success'), of('--color-success-bg')), accent).toBeGreaterThanOrEqual(3);
  }
});

it('shows ON AIR on one’s own bar, light or dark: its paint is 3:1 there, or it has the bar’s words for an edge', () => {
  const service = createConsoleAppearanceService({
    userData: mkdtempSync(join(tmpdir(), 'look31-on-air-')),
    say: () => undefined,
  });
  const css = readFileSync(join(__dirname, '../../renderer/src/styles/app.css'), 'utf8').replace(
    /\s+/gu,
    ' ',
  );
  expect(css).toContain(
    ":root[data-base='light'][data-appearance^='own-'] .border-onair { border-color: var(--console-hdt); }",
  );
  for (const [base, accent] of [
    ['dark', '#5aa2ff'],
    ['dark', '#888888'],
    ['light', '#39688e'],
    ['light', '#fff196'],
  ] as const) {
    expect(service.make({ name: `Placeholder ${base} ${accent}`, base, accent }).ok, accent).toBe(true);
    const { id, vars } = service.now();
    expect(id).toMatch(/^own-/u);
    const edge = base === 'light' ? '--console-hdt' : '--color-onair';
    expect(contrastRatio(vars[edge] ?? '', vars['--console-hd'] ?? ''), accent).toBeGreaterThanOrEqual(3);
  }
});
