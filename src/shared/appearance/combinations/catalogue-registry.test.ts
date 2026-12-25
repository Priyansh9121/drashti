import { describe, expect, it } from 'vitest';
import { ARRANGEMENT_IDS, type ArrangementId } from '../arrangements/arrangements';
import {
  CORE_COMBINATIONS,
  DRAFT_ARRANGEMENTS,
  combinationManifest,
  type DraftArrangement,
} from './combination-manifest';
import {
  parseColourChoice,
  migrateLegacyColourChoice,
  resolveColourChoice,
  arrangementChoiceCommand,
  parseArrangementChoiceCommand,
} from './combination-selection';
import { createCatalogueRegistry, loadCatalogueRegistry } from './catalogue-registry';

// Deliberately invalid numeric colours; these only probe structure/selection, never AA or catalogue approval.
function catalogue(arrangement: DraftArrangement = 'console') {
  return {
    version: 3,
    status: 'draft',
    arrangement,
    defaultIds: { dark: 'black', light: 'white' },
    combinations: Array.from({ length: 50 }, (_, i) => {
      const core = CORE_COMBINATIONS[i];
      return {
        id: core?.id ?? `probe-${i}`,
        name: core?.name ?? `Probe ${i}`,
        family: `Family ${i % 8}`,
        arrangement,
        base: i === 1 || i === 4 || i === 5 || i === 7 || i >= 26 ? 'light' : 'dark',
        default: i < 2,
        tokens: Object.fromEntries(combinationManifest(arrangement).roles.map((role) => [role, '#123456'])),
      };
    }),
  };
}
function analysis(arrangement: DraftArrangement = 'console') {
  const { defaultIds: intendedDefaultIds, ...rest } = catalogue(arrangement);
  return {
    ...rest,
    intendedDefaultIds,
    combinations: rest.combinations.map((entry) => ({ ...entry, default: false })),
  };
}
function all() {
  return Object.fromEntries(DRAFT_ARRANGEMENTS.map((id) => [id, catalogue(id)]));
}

describe('colour choice and existing choose-string arrangement commands', () => {
  it('uses the system choice and preserves explicit Black/White irrespective of the system', () => {
    const valid = new Set(['black', 'white', 'teal']);
    expect(resolveColourChoice({ mode: 'system' }, true, valid)).toBe('black');
    expect(resolveColourChoice({ mode: 'system' }, false, valid)).toBe('white');
    expect(resolveColourChoice({ mode: 'chosen', id: 'black' }, false, valid)).toBe('black');
    expect(resolveColourChoice({ mode: 'chosen', id: 'white' }, true, valid)).toBe('white');
    expect(resolveColourChoice({ mode: 'chosen', id: 'unknown' }, false, valid)).toBe('white');
    expect(() => resolveColourChoice({ mode: 'system' }, false, new Set(['black']))).toThrow();
  });
  it('migrates only old Black/White explicitly and every other old choice to system mode', () => {
    expect(migrateLegacyColourChoice('black')).toEqual({ mode: 'chosen', id: 'black' });
    expect(migrateLegacyColourChoice('white')).toEqual({ mode: 'chosen', id: 'white' });
    for (const value of [
      'follow',
      'diwali',
      'saffron',
      'sandalwood',
      'own-deadbeef',
      'saral',
      'ek',
      'rekha',
      'unknown',
      null,
      {},
    ])
      expect(migrateLegacyColourChoice(value)).toEqual({ mode: 'system' });
  });
  it('strictly reads choices and rejects malformed/overlong colour IDs', () => {
    expect(parseColourChoice({ mode: 'chosen', id: 'teal' })).toEqual({ mode: 'chosen', id: 'teal' });
    for (const input of [
      { mode: 'chosen', id: 'x'.repeat(81) },
      { mode: 'chosen', id: '../black' },
      { mode: 'system', id: 'black' },
      { mode: 'other' },
      null,
    ])
      expect(() => parseColourChoice(input)).toThrow();
  });
  it('round-trips all twenty strict arrangement IDs through the existing string route', () => {
    for (const id of ARRANGEMENT_IDS) {
      const command = arrangementChoiceCommand(id);
      expect(command.length).toBeLessThanOrEqual(80);
      expect(parseArrangementChoiceCommand(command)).toBe(id);
    }
    for (const bad of [
      'arrangement:saral',
      'arrangement:night-studio',
      'arrangement:console ',
      'arrangement:../console',
      'black',
      {},
      null,
    ])
      expect(parseArrangementChoiceCommand(bad)).toBeNull();
    expect(() => arrangementChoiceCommand('unknown' as ArrangementId)).toThrow();
  });
});

describe('complete own-catalogue structural registry', () => {
  it('loads all twenty own catalogues and uses their own system choices without borrowing', () => {
    const r = createCatalogueRegistry(all());
    expect(r.arrangements).toEqual(DRAFT_ARRANGEMENTS);
    for (const id of DRAFT_ARRANGEMENTS) {
      expect(r.catalogue(id)).toMatchObject({
        arrangement: id,
        version: 3,
        defaultIds: { dark: 'black', light: 'white' },
      });
      expect(r.resolve(id, { mode: 'system' }, false)).toMatchObject({ arrangement: id, id: 'white' });
      expect(r.resolve(id, { mode: 'chosen', id: 'unknown' }, true)).toMatchObject({
        arrangement: id,
        id: 'black',
      });
    }
  });
  it('rejects missing/foreign/extra catalogues and candidate-only data', () => {
    const input = all();
    const { studio: _missing, ...rest } = input;
    expect(() => createCatalogueRegistry(rest)).toThrow();
    expect(() => createCatalogueRegistry({ ...input, night: catalogue('console') })).toThrow();
    expect(() => createCatalogueRegistry({ ...input, other: catalogue() })).toThrow();
    expect(() => createCatalogueRegistry({ ...input, console: analysis() })).toThrow();
  });
  it('reads only the twenty fixed app-data filenames and returns independent immutable records', () => {
    const names: string[] = [];
    const input = all();
    const r = loadCatalogueRegistry((name) => {
      names.push(name);
      return input[name.slice(0, -5)];
    });
    expect(names).toEqual(DRAFT_ARRANGEMENTS.map((id) => `${id}.json`));
    expect(r.get('night', 'black')).toMatchObject({ arrangement: 'night', id: 'black' });
    expect(Object.isFrozen(r.catalogue('night'))).toBe(true);
    expect(() => r.catalogue('saral' as ArrangementId)).toThrow();
  });
});
