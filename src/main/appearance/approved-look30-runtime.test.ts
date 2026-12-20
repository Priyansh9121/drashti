import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createMountedAppearanceService } from './appearance-service';
import { APPEARANCE_FILE } from './appearance-file';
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
