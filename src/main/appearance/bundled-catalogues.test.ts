import { APPROVED_APPEARANCES_30 } from '../../shared/appearance/colours/approved-appearance';
import { createCombinationProvider } from '../../shared/appearance/combinations/combination-provider.fixture';
import { EventEmitter } from 'node:events';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DRAFT_ARRANGEMENTS } from '../../shared/appearance/combinations/combination-manifest';
import { APPEARANCE_FILE } from './appearance-file';
import type { ComputerTheme } from './appearance-service';
import { createMountedAppearanceService } from './combination-mount.fixture';
import { BUNDLED_CATALOGUES } from './bundled-catalogues';

interface Entry {
  id: string;
  name: string;
  base: 'dark' | 'light';
  default: boolean;
  tokens: Record<string, string>;
}
const entries = (id: (typeof DRAFT_ARRANGEMENTS)[number]) =>
  (BUNDLED_CATALOGUES[id] as { combinations: Entry[] }).combinations;
class Computer extends EventEmitter implements ComputerTheme {
  themeSource: 'system' | 'light' | 'dark' = 'system';
  constructor(public shouldUseDarkColors: boolean) {
    super();
  }
}
const start = (arrangement: string, dark: boolean) => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-bundled-catalogues-'));
  writeFileSync(
    join(dir, APPEARANCE_FILE),
    JSON.stringify({
      version: 1,
      choice: 'follow',
      arrangement,
      motion: 'off',
      layout: 'rekha',
      moving: false,
      own: [],
      favourites: [],
      colourState: { version: 1, selections: { [arrangement]: { mode: 'system' } } },
    }),
  );
  const service = createMountedAppearanceService({ userData: dir, say: () => undefined }, BUNDLED_CATALOGUES);
  service.start(new Computer(dark));
  return service;
};

describe('the bundled catalogues Main starts with (alpha.29)', () => {
  it('holds exactly the twenty approved arrangements, in their order', () => {
    expect(Object.keys(BUNDLED_CATALOGUES)).toEqual([...DRAFT_ARRANGEMENTS]);
  });

  it.each(DRAFT_ARRANGEMENTS)(
    '%s: at least 100 sets, the Black and White defaults, every set listed',
    (id) => {
      const own = entries(id);
      expect(own.length).toBeGreaterThanOrEqual(100);
      expect(own.filter((entry) => entry.default).map((entry) => [entry.id, entry.base])).toEqual([
        ['black', 'dark'],
        ['white', 'light'],
      ]);
      for (const dark of [false, true]) {
        const service = start(id, dark);
        expect(service.list().map((entry) => entry.id)).toEqual(
          APPROVED_APPEARANCES_30.map((entry) => entry.id),
        );
        const expected = own.find((entry) => entry.id === (dark ? 'black' : 'white'));
        if (!expected) throw new Error('The default is missing.');
        expect(service.shown().base).toBe(expected.base);
        const provider = createCombinationProvider(BUNDLED_CATALOGUES);
        expect(provider.resolve(id, { mode: 'system' }, dark).vars).toMatchObject(expected.tokens);
        expect(service.now().arrangement).toBe('console');
      }
    },
  );
});
