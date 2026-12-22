import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createMountedAppearanceService } from './appearance-service';
import { APPEARANCE_FILE } from './appearance-file';
import { contrastRatio } from '../../shared/contrast';
import { APPROVED_COLOURS_30 } from '../../shared/appearance/approved-look30';
import { BUNDLED_CATALOGUES } from './bundled-catalogues';

it('offers all 51 approved colours and keeps Console through a retired arrangement command', () => {
  const userData = mkdtempSync(join(tmpdir(), 'look30-'));
  const service = createMountedAppearanceService({ userData, say: () => undefined }, BUNDLED_CATALOGUES);
  expect(service.list()).toHaveLength(51);
  expect(service.choose('01')).toBe(true);
  expect(service.now().vars['--color-ink']).toBe('#0c1634');
  expect(service.now().vars['--wordmark']).toBe('#f2f5fc');
  expect(service.choose('arrangement:night')).toBe(false);
  expect(service.now().arrangement).toBe('console');
  const reopened = createMountedAppearanceService({ userData, say: () => undefined }, BUNDLED_CATALOGUES);
  expect(reopened.shown().id).toBe('01');
});

it('opens retired alpha.29 settings as Console and an approved colour', () => {
  const userData = mkdtempSync(join(tmpdir(), 'look30-old-'));
  writeFileSync(
    join(userData, APPEARANCE_FILE),
    JSON.stringify({ version: 1, choice: 'white', motion: 'calm', arrangement: 'night', layout: 'ek' }),
  );
  const service = createMountedAppearanceService({ userData, say: () => undefined }, BUNDLED_CATALOGUES);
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
  const service = createMountedAppearanceService({ userData, say: () => undefined }, BUNDLED_CATALOGUES);
  expect(service.shown().id).toBe(own.id);
  expect(service.now().arrangement).toBe('console');
  expect(service.own()).toMatchObject([own]);
  expect(service.list().filter((entry) => entry.id === own.id)).toHaveLength(1);
});

it('resolves the public Next and LIVE indicator roles in every approved palette', () => {
  const userData = mkdtempSync(join(tmpdir(), 'look30-indicators-'));
  const service = createMountedAppearanceService({ userData, say: () => undefined }, BUNDLED_CATALOGUES);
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
  }
});
