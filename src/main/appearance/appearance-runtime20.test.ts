import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APPROVED_ARRANGEMENT_IDS } from '../../shared/appearance/arrangements/arrangement-registration';
import { ARRANGEMENT_IDS } from '../../shared/appearance/arrangements/arrangements';
import { APPEARANCE_FILE, readAppearance, writeAppearance } from './appearance-file';
import { type ComputerTheme, createConsoleAppearanceService } from './appearance-service';

const folder = () => mkdtempSync(join(tmpdir(), 'drashti-runtime20-'));
const fixture = (arrangement: string) => ({
  version: 1,
  arrangement,
  choice: 'white',
  motion: 'off',
  layout: 'rekha',
  moving: false,
  own: [{ id: 'own-abc123', name: 'પરીક્ષણ નામ', base: 'dark', accent: '#5aa2ff' }],
  seconds: { 'own-abc123': '#e0a040' },
  favourites: ['white', 'own-abc123'],
  colourState: {
    version: 1,
    selections: Object.fromEntries(
      APPROVED_ARRANGEMENT_IDS.map((id, index) => [
        id,
        { mode: 'chosen', id: index % 2 === 0 ? 'black' : 'white' },
      ]),
    ),
  },
});
const store = (dir: string, data: unknown) => writeFileSync(join(dir, APPEARANCE_FILE), JSON.stringify(data));
const preserved = {
  layout: 'rekha',
  motion: 'off',
  moving: false,
  favourites: ['white', 'own-abc123'],
  own: [{ id: 'own-abc123', name: 'પરીક્ષણ નામ', base: 'dark', accent: '#5aa2ff', second: '#e0a040' }],
};
class Computer extends EventEmitter implements ComputerTheme {
  themeSource: 'system' | 'light' | 'dark' = 'system';
  constructor(public shouldUseDarkColors: boolean) {
    super();
  }
}

describe('approved twenty-ID existing Main selection and settings boundary', () => {
  it('exposes exactly the approved ordered twenty IDs without a competing ID list', () => {
    expect(ARRANGEMENT_IDS).toEqual(APPROVED_ARRANGEMENT_IDS);
  });

  it.each(APPROVED_ARRANGEMENT_IDS)(
    'round-trips %s and all twenty memories in the existing version1 file',
    (id) => {
      const dir = folder();
      const input = fixture(id);
      store(dir, input);
      const loaded = readAppearance(dir, () => {
        throw new Error('Valid twenty-ID data must not be set aside.');
      });
      expect(loaded.arrangement).toBe(id);
      expect(loaded).toMatchObject(preserved);
      expect(loaded.colourState).toEqual(input.colourState);
      writeAppearance(dir, loaded);
      expect(readAppearance(dir, () => undefined)).toEqual(loaded);
      const disk = JSON.parse(readFileSync(join(dir, APPEARANCE_FILE), 'utf8')) as Record<string, unknown>;
      expect(disk).toMatchObject({
        version: 1,
        arrangement: id,
        colourState: input.colourState,
        seconds: input.seconds,
      });
      expect(Object.keys(disk).sort()).toEqual(Object.keys(input).sort());
      expect(readdirSync(dir)).toEqual([APPEARANCE_FILE]);
    },
  );

  it.each(APPROVED_ARRANGEMENT_IDS)(
    'a file left in %s opens in the Console, keeps every other setting, and remembers a choice over a restart',
    (id) => {
      for (const dark of [false, true]) {
        const dir = folder();
        store(dir, fixture(id));
        const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
        service.start(new Computer(dark));
        // White, starred before, is no longer there to be shown starred; the file keeps it.
        const kept = { ...preserved, favourites: ['own-abc123'], layout: 'saral', arrangement: 'console' };
        expect(service.view()).toMatchObject(kept);
        expect(service.choose(`arrangement:${id}`)).toBe(id === 'console');
        expect(service.choose('s55')).toBe(true);
        expect(service.view()).toMatchObject({ ...kept, choice: 's55' });
        expect(service.now().arrangement).toBe('console');
        expect(readAppearance(dir, () => undefined).favourites).toEqual(preserved.favourites);
        const restart = createConsoleAppearanceService({ userData: dir, say: () => undefined });
        restart.start(new Computer(!dark));
        expect(restart.view()).toMatchObject({ ...kept, choice: 's55' });
        expect(restart.shown().id).toBe('s55');
      }
    },
  );

  it('filters raw-JSON prototype, foreign and bad-type memories without dropping valid twenty-ID selections', () => {
    const dir = folder();
    const input = fixture('cross-desk');
    const raw = JSON.stringify(input).replace(
      '"selections":{',
      '"selections":{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"../cross-desk":{"mode":"chosen","id":"black"},',
    );
    writeFileSync(join(dir, APPEARANCE_FILE), raw);
    const loaded = readAppearance(dir, () => {
      throw new Error('Unknown memories must not discard valid settings.');
    });
    expect(loaded.arrangement).toBe('cross-desk');
    expect(loaded.colourState).toEqual(input.colourState);
    expect(loaded).toMatchObject(preserved);
    expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
    const invalid = JSON.parse(raw) as typeof input;
    Object.assign(invalid.colourState.selections, {
      'reading-desk': { mode: 'chosen', id: 42 },
      'media-workbench': { mode: 'system', extra: true },
      'laptop-deck': 'black',
    });
    store(dir, invalid);
    const filtered = readAppearance(dir, () => undefined);
    expect(filtered.arrangement).toBe('cross-desk');
    expect(filtered.colourState.selections).not.toHaveProperty('reading-desk');
    expect(filtered.colourState.selections).not.toHaveProperty('media-workbench');
    expect(filtered.colourState.selections).not.toHaveProperty('laptop-deck');
    expect(Object.keys(filtered.colourState.selections)).toHaveLength(17);
    expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
  });

  it('contains forged arrangement writes in the same file and preserves every valid memory', () => {
    const dir = folder();
    store(dir, fixture('inner-spine'));
    const settings = readAppearance(dir, () => undefined);
    for (const bad of ['__proto__', '../paired-bays', 'paired-bays ', {}, [], 42, null]) {
      Reflect.apply(writeAppearance, undefined, [dir, { ...settings, arrangement: bad }]);
      const result = readAppearance(dir, () => undefined);
      expect(result.arrangement).toBe('console');
      expect(result.colourState).toEqual(fixture('console').colourState);
      expect(result).toMatchObject(preserved);
      expect(readdirSync(dir)).toEqual([APPEARANCE_FILE]);
      expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
    }
  });

  it.each([
    'arrangement:__proto__',
    'arrangement:constructor',
    'arrangement:../cross-desk',
    'arrangement:paired-bays ',
    'arrangement:Paired-bays',
    'arrangement:cross-desk\u0000',
    'arrangement:saral',
    'arrangement:black',
    'arrangement:future-layout',
    'arrangement:' + 'x'.repeat(81),
    {},
    [],
    42,
    null,
  ])('refuses malformed or forged choose input %j without writing or changing settings', (input) => {
    const dir = folder();
    store(dir, fixture('console'));
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(false));
    const before = readFileSync(join(dir, APPEARANCE_FILE), 'utf8');
    const view = service.view();
    expect(Reflect.apply(service.choose.bind(service), undefined, [input])).toBe(false);
    expect(service.view()).toEqual(view);
    expect(readFileSync(join(dir, APPEARANCE_FILE), 'utf8')).toBe(before);
  });
});
