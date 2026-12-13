import { describe, expect, it } from 'vitest';
import { combinationManifest } from './combination-manifest';
import {
  parseDraftCandidateCatalogue,
  parseDraftCatalogue,
  parseDraftCombination,
} from './draft-combination-schema';

/** Synthetic structural probes. Identical role colours deliberately are not an R1–R8-passing palette. */
function probe(index = 0) {
  return {
    id: index === 0 ? 'console' : `console-probe-${index}`,
    name: index === 0 ? 'Console' : `Transport probe ${index}`,
    family: `Family ${index % 8}`,
    arrangement: 'console',
    base: index < 25 ? 'dark' : 'light',
    default: index === 0,
    tokens: Object.fromEntries(combinationManifest('console').roles.map((role) => [role, '#123456'])),
  };
}

function catalogue() {
  return {
    version: 2,
    status: 'draft',
    arrangement: 'console',
    defaultId: 'console',
    combinations: Array.from({ length: 50 }, (_, index) => probe(index)),
  };
}

describe('draft-only colour-combination schema', () => {
  it('preserves complete candidate metadata and exact supplied role values', () => {
    const candidate = probe();
    expect(parseDraftCombination(candidate)).toEqual(candidate);
  });

  it('requires a draft marker and explicit default id without relying on array position', () => {
    const candidates = Array.from({ length: 50 }, (_, index) => probe(index));
    const candidate = {
      version: 2,
      status: 'draft',
      arrangement: 'console',
      defaultId: 'console',
      combinations: [...candidates.slice(1), candidates[0]],
    };
    expect(parseDraftCatalogue(candidate)).toEqual(candidate);
  });

  it('rejects a missing canonical role and extra old aliases', () => {
    const candidate = probe();
    const { ['--zone-top-text']: _missing, ...rest } = candidate.tokens;
    expect(() => parseDraftCombination({ ...candidate, tokens: rest })).toThrow();
    expect(() =>
      parseDraftCombination({ ...candidate, tokens: { ...candidate.tokens, '--zone-top-fg': '#123456' } }),
    ).toThrow();
  });

  it('rejects density ids as arrangements and preserves the separate density setting contract', () => {
    for (const arrangement of ['saral', 'ek', 'rekha'])
      expect(() => parseDraftCombination({ ...probe(), arrangement })).toThrow();
  });

  it('rejects invalid base, overlong selection id, and alpha values', () => {
    const candidate = probe();
    expect(() => parseDraftCombination({ ...candidate, base: 'system' })).toThrow();
    expect(() => parseDraftCombination({ ...candidate, id: 'x'.repeat(81) })).toThrow();
    expect(() =>
      parseDraftCombination({
        ...candidate,
        tokens: { ...candidate.tokens, '--zone-top-text': '#12345680' },
      }),
    ).toThrow();
  });

  it('rejects an installed/final claim and entries from a different arrangement', () => {
    expect(() => parseDraftCatalogue({ ...catalogue(), status: 'final' })).toThrow();
    expect(() => parseDraftCatalogue({ ...catalogue(), arrangement: 'night' })).toThrow();
  });

  it('rejects duplicate ids and an undeclared, mismatched or multiply marked default', () => {
    const candidate = catalogue();
    expect(() => parseDraftCatalogue({ ...candidate, defaultId: 'unknown' })).toThrow();
    expect(() =>
      parseDraftCatalogue({
        ...candidate,
        combinations: candidate.combinations.map((entry, index) =>
          index === 1 ? { ...entry, id: 'console' } : entry,
        ),
      }),
    ).toThrow();
    expect(() =>
      parseDraftCatalogue({
        ...candidate,
        combinations: candidate.combinations.map((entry, index) =>
          index === 1 ? { ...entry, default: true } : entry,
        ),
      }),
    ).toThrow();
  });

  it('rejects fewer than fifty entries, fewer than eight families and more than ten in one family', () => {
    const candidate = catalogue();
    expect(() =>
      parseDraftCatalogue({ ...candidate, combinations: candidate.combinations.slice(1) }),
    ).toThrow();
    expect(() =>
      parseDraftCatalogue({
        ...candidate,
        combinations: candidate.combinations.map((entry, index) => ({
          ...entry,
          family: `Family ${index % 7}`,
        })),
      }),
    ).toThrow();
    expect(() =>
      parseDraftCatalogue({
        ...candidate,
        combinations: candidate.combinations.map((entry, index) =>
          index < 11 ? { ...entry, family: 'Family 0' } : entry,
        ),
      }),
    ).toThrow();
  });

  it('rejects a catalogue with fewer than fifteen dark or light combinations', () => {
    const candidate = catalogue();
    for (const base of ['dark', 'light'])
      expect(() =>
        parseDraftCatalogue({
          ...candidate,
          combinations: candidate.combinations.map((entry) => ({ ...entry, base })),
        }),
      ).toThrow();
  });

  it('allows an unpromoted diagnostic pool while leaving count/spread failures for the common checker', () => {
    const { defaultId: intendedDefaultId, ...unpromoted } = catalogue();
    const candidate = {
      ...unpromoted,
      intendedDefaultId,
      combinations: [{ ...probe(), default: false }],
    };
    expect(parseDraftCandidateCatalogue(candidate)).toEqual(candidate);
    expect(() => parseDraftCatalogue(candidate)).toThrow();
  });

  it('never treats an entry in a diagnostic pool as the promoted default', () => {
    expect(() => parseDraftCandidateCatalogue(catalogue())).toThrow();
  });

  it('rejects an unknown intended default without selecting a fallback', () => {
    const { defaultId: _defaultId, ...unpromoted } = catalogue();
    expect(() =>
      parseDraftCandidateCatalogue({
        ...unpromoted,
        intendedDefaultId: 'unknown',
        combinations: unpromoted.combinations.map((entry) => ({ ...entry, default: false })),
      }),
    ).toThrow();
  });
});
