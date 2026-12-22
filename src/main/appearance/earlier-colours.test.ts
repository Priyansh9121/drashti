import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { nearestApprovedColour30 } from '../../shared/appearance/approved-look30';
import { DRAFT_ARRANGEMENTS } from '../../shared/appearance/combination-manifest';
import {
  createCombinationProvider,
  type CombinationProvider,
} from '../../shared/appearance/combination-provider.fixture';
import { APPEARANCE_FILE } from './appearance-file';
import {
  AppearanceService,
  createConsoleAppearanceService,
  type AppearanceDeps,
  type ComputerTheme,
} from './appearance-service';
import { BUNDLED_CATALOGUES } from './bundled-catalogues';
import { earlierColoursOf } from './combination-mount.fixture';
import { EARLIER_COLOURS } from './earlier-colours';
import kept from './earlier-colours.v1.json';

/*
 * alpha.31 (mainstart): Main starts from earlier-colours.v1.json, not from the twenty catalogues. Here every set of
 * every catalogue is held against it, so a colour any alpha.29 or alpha.30 saved opens on exactly the approved colour
 * it did when Main still read them. Placeholder names only.
 */

let provider: CombinationProvider;
beforeAll(() => {
  provider = createCombinationProvider(BUNDLED_CATALOGUES);
}, 60_000);

class Computer extends EventEmitter implements ComputerTheme {
  themeSource: 'system' | 'light' | 'dark' = 'system';
  constructor(public shouldUseDarkColors: boolean) {
    super();
  }
}

const OWN = { id: 'own-abc123', name: 'Placeholder own', base: 'dark', accent: '#5aa2ff' };
/** A data folder as alpha.29 left it: this arrangement, this choice in it, and another remembered elsewhere. */
function folder(arrangement: string, choice: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'earlier-colours-'));
  const other = arrangement === 'night' ? 'studio' : 'night';
  writeFileSync(
    join(dir, APPEARANCE_FILE),
    JSON.stringify({
      version: 1,
      choice,
      motion: 'lively',
      layout: 'ek',
      arrangement,
      colourState: {
        version: 1,
        selections: {
          [other]: { mode: 'chosen', id: 'white' },
          [arrangement]: choice === 'follow' ? { mode: 'system' } : { mode: 'chosen', id: choice },
        },
      },
      own: [OWN],
      seconds: {},
      moving: false,
      favourites: ['white', OWN.id],
    }),
  );
  return dir;
}
const opened = (make: (deps: AppearanceDeps) => AppearanceService, dir: string, dark: boolean) => {
  const service = make({ userData: dir, say: () => undefined, cores: 8 });
  service.start(new Computer(dark));
  return {
    choice: service.choice,
    view: service.view(),
    now: service.now(),
    background: service.background(),
  };
};

describe('the colours Main keeps of the twenty arrangements (alpha.31)', () => {
  it("holds every set of every catalogue, by its window colour, and nothing else, with every arrangement's Black", () => {
    const strict = earlierColoursOf(provider);
    expect(Object.keys(kept.backgrounds)).toEqual([...DRAFT_ARRANGEMENTS]);
    expect(kept.backgrounds).toEqual(
      Object.fromEntries(
        DRAFT_ARRANGEMENTS.map((id) => [
          id,
          Object.fromEntries(provider.list(id).map((entry) => [entry.id, strict.background(id, entry.id)])),
        ]),
      ),
    );
    expect(Object.values(kept.backgrounds).flatMap((sets) => Object.keys(sets)).length).toBe(2000);
  });

  it('clears exactly the roles the catalogues’ provider clears, in its order', () => {
    expect(JSON.stringify(EARLIER_COLOURS.resetVars)).toBe(JSON.stringify(provider.resetVars));
  });

  it('gives every saved colour the approved one the catalogues gave it, and an id none of them had its Black’s', () => {
    const strict = earlierColoursOf(provider);
    for (const arrangement of DRAFT_ARRANGEMENTS)
      for (const id of [
        ...provider.list(arrangement).map((entry) => entry.id),
        'never-a-set',
        'constructor',
        'own-gone99',
      ])
        expect(
          nearestApprovedColour30(id, EARLIER_COLOURS.background(arrangement, id)).id,
          `${arrangement}/${id}`,
        ).toBe(nearestApprovedColour30(id, strict.background(arrangement, id)).id);
  });

  it.each(DRAFT_ARRANGEMENTS)(
    '%s: a data folder left in it opens exactly as with the catalogues',
    (arrangement) => {
      const sets = provider.list(arrangement);
      const ids = [
        'follow',
        OWN.id,
        '01',
        'never-a-set',
        ...[0, 1, 2, Math.floor(sets.length / 2), sets.length - 1].map((at) => sets[at]?.id ?? 'black'),
      ];
      for (const id of ids)
        for (const dark of [true, false]) {
          const dir = folder(arrangement, id);
          const before = readFileSync(join(dir, APPEARANCE_FILE), 'utf8');
          const now = opened(createConsoleAppearanceService, dir, dark);
          const strict = opened(
            (deps) => new AppearanceService({ ...deps, earlier: earlierColoursOf(provider) }),
            dir,
            dark,
          );
          expect(now, `${id} ${String(dark)}`).toEqual(strict);
          expect(JSON.stringify(now.now)).toBe(JSON.stringify(strict.now));
          // Opening it writes nothing: a step back to the version before still finds its own choice.
          expect(readFileSync(join(dir, APPEARANCE_FILE), 'utf8')).toBe(before);
        }
    },
  );
});
