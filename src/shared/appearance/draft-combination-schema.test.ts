import { describe, expect, it } from 'vitest';
import { combinationManifest, type DraftArrangement } from './combination-manifest';
import {
  parseDraftCandidateCatalogue,
  parseDraftCatalogue,
  parseDraftCombination,
  systemDefaultId,
} from './draft-combination-schema';

const core = [
  ['black', 'Black'],
  ['white', 'White'],
  ['graphite', 'Graphite'],
  ['slate', 'Slate'],
  ['ash', 'Ash'],
  ['saffron', 'Saffron'],
  ['teal', 'Teal'],
  ['indigo', 'Indigo'],
  ['plum', 'Plum'],
  ['rich-gold', 'Rich gold'],
] as const;
const defaults = { dark: 'black', light: 'white' };

/** Deliberately identical grey structural probes, never real core colours or a numeric PASS. */
function probe(index = 0, arrangement: DraftArrangement = 'console') {
  const named = core[index];
  return {
    id: named?.[0] ?? `probe-${index}`,
    name: named?.[1] ?? `Transport probe ${index}`,
    family: `Family ${index % 8}`,
    arrangement,
    base: [1, 4, 5, 7].includes(index) || index >= 26 ? 'light' : 'dark',
    default: index < 2,
    tokens: Object.fromEntries(combinationManifest(arrangement).roles.map((role) => [role, '#123456'])),
  };
}
const catalogue = () => ({
  version: 3,
  status: 'draft',
  arrangement: 'console',
  defaultIds: defaults,
  combinations: Array.from({ length: 50 }, (_, i) => probe(i)),
});
function candidate() {
  const { defaultIds: intendedDefaultIds, ...data } = catalogue();
  return {
    ...data,
    intendedDefaultIds,
    combinations: data.combinations.map((entry) => ({ ...entry, default: false })),
  };
}

describe('version-3 draft structure with explicit dark and light system defaults', () => {
  it('never counts the Default display group as a family or a substitute for eight genuine families', () => {
    const input = catalogue();
    // This superficially has eight labels: ten display-group entries plus seven genuine families.
    const falseEight = {
      ...input,
      combinations: input.combinations.map((entry, i) => ({
        ...entry,
        family: i < 10 ? 'Default' : `Real family ${i % 7}`,
      })),
    };
    expect(() => parseDraftCatalogue(falseEight)).toThrow();
    for (const family of ['Default', 'default', ' DEFAULT '])
      expect(() => parseDraftCombination({ ...probe(), family })).toThrow();
  });
  it('preserves exact role values and metadata without certifying synthetic colours', () => {
    expect(parseDraftCombination(probe())).toEqual(probe());
    expect(parseDraftCatalogue(catalogue())).toEqual(catalogue());
  });

  it('analyses an unpromoted two-entry diagnostic pool without suppressing numeric or spread failures', () => {
    const input = { ...candidate(), combinations: candidate().combinations.slice(0, 2) };
    expect(parseDraftCandidateCatalogue(input)).toEqual(input);
    expect(() => parseDraftCatalogue(input)).toThrow();
  });

  it('requires exactly the Black/dark and White/light pair and rejects every missing or extra default', () => {
    const input = catalogue();
    for (const index of [0, 1])
      expect(() =>
        parseDraftCatalogue({
          ...input,
          combinations: input.combinations.map((entry, i) =>
            i === index ? { ...entry, default: false } : entry,
          ),
        }),
      ).toThrow();
    expect(() =>
      parseDraftCatalogue({
        ...input,
        combinations: input.combinations.map((entry, i) => (i === 2 ? { ...entry, default: true } : entry)),
      }),
    ).toThrow();
    expect(() =>
      parseDraftCatalogue({
        ...input,
        combinations: input.combinations.map((entry, i) => ({ ...entry, default: i < 10 })),
      }),
    ).toThrow();
    for (const mapping of [
      { dark: 'black' },
      { light: 'white' },
      { dark: 'white', light: 'black' },
      { dark: 'black', light: 'black' },
      { dark: 'unknown', light: 'white' },
      { ...defaults, extra: 'graphite' },
    ])
      expect(() => parseDraftCatalogue({ ...input, defaultIds: mapping })).toThrow();
  });

  it('rejects wrong base, wrong exact core name, duplicate identity and unknown system choices', () => {
    for (const index of [0, 1]) {
      const input = catalogue();
      expect(() =>
        parseDraftCatalogue({
          ...input,
          combinations: input.combinations.map((entry, i) =>
            i === index ? { ...entry, base: index === 0 ? 'light' : 'dark' } : entry,
          ),
        }),
      ).toThrow();
      expect(() => parseDraftCombination({ ...probe(index), name: 'Wrong core name' })).toThrow();
    }
    expect(() => parseDraftCombination({ ...probe(9), base: 'light' })).toThrow();
    const input = catalogue();
    expect(() =>
      parseDraftCatalogue({
        ...input,
        combinations: input.combinations.map((entry, i) =>
          i === 2 ? { ...entry, id: 'black', name: 'Black' } : entry,
        ),
      }),
    ).toThrow();
    expect(() => parseDraftCatalogue({ ...input, combinations: input.combinations.slice(1) })).toThrow();
  });

  it('forbids promoted flags in diagnostic pools and fails missing/unknown intended defaults without fallback', () => {
    expect(() => parseDraftCandidateCatalogue(catalogue())).toThrow();
    const input = candidate();
    expect(() =>
      parseDraftCandidateCatalogue({
        ...input,
        combinations: input.combinations.map((entry, i) => (i === 1 ? { ...entry, default: true } : entry)),
      }),
    ).toThrow();
    expect(() =>
      parseDraftCandidateCatalogue({ ...input, intendedDefaultIds: { dark: 'unknown', light: 'white' } }),
    ).toThrow();
    expect(() =>
      parseDraftCandidateCatalogue({ ...input, combinations: input.combinations.slice(1) }),
    ).toThrow();
  });

  it('requires all ten core identities in exact first-group order for promoted structure', () => {
    const input = catalogue();
    expect(() =>
      parseDraftCatalogue({
        ...input,
        combinations: [...input.combinations.slice(1), input.combinations[0]],
      }),
    ).toThrow();
    expect(() =>
      parseDraftCatalogue({
        ...input,
        combinations: input.combinations.map((entry, i) =>
          i === 9 ? { ...entry, id: 'other-gold', name: 'Other gold' } : entry,
        ),
      }),
    ).toThrow();
    const tail = input.combinations.slice(10).reverse();
    expect(
      parseDraftCatalogue({ ...input, combinations: [...input.combinations.slice(0, 10), ...tail] })
        .defaultIds,
    ).toEqual(defaults);
  });

  it('rejects the superseded singular v2 default workflow explicitly', () => {
    const old = {
      version: 2,
      status: 'draft',
      arrangement: 'console',
      defaultId: 'console',
      combinations: Array.from({ length: 50 }, (_, i) => ({
        ...probe(i),
        id: i === 0 ? 'console' : `old-probe-${i}`,
        name: i === 0 ? 'Console' : `Old probe ${i}`,
        default: i === 0,
      })),
    };
    expect(() => parseDraftCatalogue(old)).toThrow();
    const { defaultId: intendedDefaultId, ...rest } = old;
    expect(() =>
      parseDraftCandidateCatalogue({
        ...rest,
        intendedDefaultId,
        combinations: old.combinations.map((entry) => ({ ...entry, default: false })),
      }),
    ).toThrow();
  });

  it('requires full canonical roles and rejects old aliases, alpha hex and overlong ids', () => {
    const entry = probe();
    const { ['--zone-top-text']: _missing, ...rest } = entry.tokens;
    expect(() => parseDraftCombination({ ...entry, tokens: rest })).toThrow();
    expect(() =>
      parseDraftCombination({ ...entry, tokens: { ...entry.tokens, '--zone-top-fg': '#123456' } }),
    ).toThrow();
    expect(() =>
      parseDraftCombination({ ...entry, tokens: { ...entry.tokens, '--zone-top-text': '#12345680' } }),
    ).toThrow();
    expect(() => parseDraftCombination({ ...entry, id: 'x'.repeat(81) })).toThrow();
    expect(() => parseDraftCombination({ ...entry, base: 'system' })).toThrow();
  });

  it('rejects density ids, borrowed arrangement entries and installed/final claims', () => {
    for (const arrangement of ['saral', 'ek', 'rekha', 'night-studio', 'daylight-bands'])
      expect(() => parseDraftCombination({ ...probe(), arrangement })).toThrow();
    expect(() => parseDraftCatalogue({ ...catalogue(), arrangement: 'night' })).toThrow();
    expect(() => parseDraftCatalogue({ ...catalogue(), status: 'final' })).toThrow();
  });

  it('retains every R8 structural floor across core and additional entries together', () => {
    const input = catalogue();
    expect(() => parseDraftCatalogue({ ...input, combinations: input.combinations.slice(0, 49) })).toThrow();
    expect(() =>
      parseDraftCatalogue({
        ...input,
        combinations: input.combinations.map((entry, i) => ({ ...entry, family: `Family ${i % 7}` })),
      }),
    ).toThrow();
    expect(() =>
      parseDraftCatalogue({
        ...input,
        combinations: input.combinations.map((entry, i) =>
          i < 11 ? { ...entry, family: 'Same family' } : entry,
        ),
      }),
    ).toThrow();
    for (const base of ['dark', 'light'])
      expect(() =>
        parseDraftCatalogue({
          ...input,
          combinations: input.combinations.map((entry, i) => (i < 2 ? entry : { ...entry, base })),
        }),
      ).toThrow();
  });

  it('selects only the explicit Black or White identity from the supplied system preference', () => {
    expect(systemDefaultId(true)).toBe('black');
    expect(systemDefaultId(false)).toBe('white');
  });
});
