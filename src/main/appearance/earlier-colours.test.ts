import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARRANGEMENT_IDS, type ArrangementId } from '../../shared/appearance/arrangements/arrangements';
import { APPROVED_APPEARANCES_30 } from '../../shared/appearance/colours/approved-appearance';
import { APPROVED_COLOURS_30, nearestApprovedColour30 } from '../../shared/appearance/colours/approved-look';
import { APPEARANCE_FILE } from './appearance-file';
import { createConsoleAppearanceService, type ComputerTheme } from './appearance-service';
import { EARLIER_COLOURS } from './earlier-colours';
import kept from './earlier-colours.v1.json';

/*
 * alpha.31 (mainstart): Main starts from earlier-colours.v1.json, not from alpha.29's twenty catalogues of colours. While
 * the catalogues were still here every one of their 2,000 sets was held against it; before they went (25 Dec 2026) what
 * they gave was written down as the digests below, so a colour any alpha.29 or alpha.30 saved still opens on exactly the
 * approved colour it did when Main read them. Placeholder names only.
 */

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const setsOf = (arrangement: ArrangementId): string[] => Object.keys(kept.backgrounds[arrangement]);
const opensAs = (arrangement: ArrangementId, id: string): string =>
  nearestApprovedColour30(id, EARLIER_COLOURS.background(arrangement, id)).id;

class Computer extends EventEmitter implements ComputerTheme {
  themeSource: 'system' | 'light' | 'dark' = 'system';
  constructor(public shouldUseDarkColors: boolean) {
    super();
  }
}

const OWN = { id: 'own-abc123', name: 'Placeholder own', base: 'dark', accent: '#5aa2ff' };
/** A data folder as alpha.29 left it: this arrangement, this choice in it, and another remembered elsewhere. */
function folder(arrangement: ArrangementId, choice: string): string {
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
const opened = (dir: string, dark: boolean) => {
  const service = createConsoleAppearanceService({ userData: dir, say: () => undefined, cores: 8 });
  service.start(new Computer(dark));
  return service;
};

describe('the colours Main keeps of the twenty arrangements (alpha.31)', () => {
  it("holds the window colour of every set the catalogues had, and nothing else, with every arrangement's Black", () => {
    expect(Object.keys(kept.backgrounds)).toEqual([...ARRANGEMENT_IDS]);
    expect(ARRANGEMENT_IDS.flatMap(setsOf)).toHaveLength(2000);
    for (const arrangement of ARRANGEMENT_IDS) expect(setsOf(arrangement), arrangement).toContain('black');
    expect(sha256(JSON.stringify(kept))).toBe(
      '4920da7893d983476cf522fb9dc12b0a0cbd4608733ba8ba29219f7dbdf71845',
    );
  });

  it('clears exactly the roles the catalogues wrote, in their order', () => {
    expect(Object.keys(EARLIER_COLOURS.resetVars)).toHaveLength(156);
    expect(sha256(JSON.stringify(EARLIER_COLOURS.resetVars))).toBe(
      '14d090fb3a3de030ba975a55b118cda5f58309b5eb17a2cebcadbcebcdbd6396',
    );
  });

  it('gives every saved colour the approved one the catalogues gave it, and an id none of them had its Black’s', () => {
    const offered = new Set(APPROVED_COLOURS_30.map((colour) => colour.id));
    const pairs = ARRANGEMENT_IDS.flatMap((arrangement) =>
      [...setsOf(arrangement), 'never-a-set'].map((id) => {
        const opens = opensAs(arrangement, id);
        expect(offered.has(opens), `${arrangement}/${id}`).toBe(true);
        return `${arrangement}/${id}=${opens}`;
      }),
    );
    expect(pairs).toHaveLength(2020);
    expect(sha256(pairs.join('\n'))).toBe('8a298eb44222d986d6dddb617bfe5c533ed2696fca3fb8e460aab8a10a58ac29');
    for (const arrangement of ARRANGEMENT_IDS)
      for (const gone of ['constructor', 'own-gone99'])
        expect(EARLIER_COLOURS.background(arrangement, gone), `${arrangement}/${gone}`).toBe(
          kept.backgrounds[arrangement].black,
        );
  });

  it.each(ARRANGEMENT_IDS)(
    '%s: a data folder left in it opens on that colour, and is not written',
    (arrangement) => {
      const sets = setsOf(arrangement);
      const ids = [
        'follow',
        OWN.id,
        '01',
        'never-a-set',
        ...[0, 1, 2, Math.floor(sets.length / 2), sets.length - 1].map((at) => sets[at] ?? 'black'),
      ];
      for (const id of ids)
        for (const dark of [true, false]) {
          const dir = folder(arrangement, id);
          const before = readFileSync(join(dir, APPEARANCE_FILE), 'utf8');
          const now = opened(dir, dark);
          const said = `${id} ${String(dark)}`;
          const first = APPROVED_APPEARANCES_30.find((look) => look.base === (dark ? 'dark' : 'light'))?.id;
          const expected = id === 'follow' ? first : id === OWN.id ? OWN.id : opensAs(arrangement, id);
          expect(now.shown().id, said).toBe(expected);
          expect(now.choice, said).toBe(id === 'follow' ? 'follow' : expected);
          // It looks as that colour does chosen today.
          const today = opened(folder('console', 'follow'), dark);
          if (id !== 'follow') expect(today.choose(expected ?? ''), said).toBe(true);
          expect(JSON.stringify(now.now()), said).toBe(JSON.stringify(today.now()));
          expect(now.background(), said).toBe(today.background());
          // Opening it writes nothing: a step back to the version before still finds its own choice.
          expect(readFileSync(join(dir, APPEARANCE_FILE), 'utf8'), said).toBe(before);
        }
    },
  );
});
