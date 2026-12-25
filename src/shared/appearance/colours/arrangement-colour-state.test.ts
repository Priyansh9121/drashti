import { describe, expect, it } from 'vitest';
import { ARRANGEMENT_IDS, type ArrangementId } from '../arrangements/arrangements';
import {
  CORE_COMBINATIONS,
  DRAFT_ARRANGEMENTS,
  combinationManifest,
} from '../combinations/combination-manifest';
import { createCatalogueRegistry } from '../combinations/catalogue-registry';
import {
  readArrangementColourState,
  rememberArrangementColour,
  selectArrangementColour,
} from './arrangement-colour-state';

// Structural grey probes only. They are deliberately not numerical palette fixtures or promotion evidence.
function registry() {
  return createCatalogueRegistry(
    Object.fromEntries(
      DRAFT_ARRANGEMENTS.map((arrangement) => [
        arrangement,
        {
          version: 3,
          status: 'draft',
          arrangement,
          defaultIds: { dark: 'black', light: 'white' },
          combinations: Array.from({ length: 50 }, (_, i) => ({
            id: CORE_COMBINATIONS[i]?.id ?? `${arrangement}-only-${i}`,
            name: CORE_COMBINATIONS[i]?.name ?? `Probe ${i}`,
            family: `Family ${i % 8}`,
            arrangement,
            base: CORE_COMBINATIONS[i]?.base ?? (i >= 26 ? 'light' : 'dark'),
            default: i < 2,
            tokens: Object.fromEntries(
              combinationManifest(arrangement).roles.map((role) => [role, '#123456']),
            ),
          })),
        },
      ]),
    ),
  );
}

describe('versioned per-arrangement choice memory', () => {
  it('remembers every own valid choice through all eight switches and a JSON restart', () => {
    const r = registry();
    let state = readArrangementColourState(undefined, 'white', 'console');
    const original = JSON.stringify(state);
    for (const id of ARRANGEMENT_IDS)
      state = rememberArrangementColour(state, id, { mode: 'chosen', id: `${id}-only-10` }, r);
    const restarted = readArrangementColourState(JSON.parse(JSON.stringify(state)), 'follow', 'console');
    for (const id of ARRANGEMENT_IDS) {
      expect(selectArrangementColour(restarted, id, false, r).combination).toMatchObject({
        arrangement: id,
        id: `${id}-only-10`,
      });
      expect(selectArrangementColour(restarted, id, true, r).choice).toEqual({
        mode: 'chosen',
        id: `${id}-only-10`,
      });
    }
    expect(original).toBe(
      JSON.stringify({ version: 1, selections: { console: { mode: 'chosen', id: 'white' } } }),
    );
  });
  it('uses own system defaults for absent, stale or foreign memories and follows later OS changes', () => {
    const r = registry();
    const state = readArrangementColourState(
      {
        version: 1,
        selections: {
          night: { mode: 'chosen', id: 'console-only-10' },
          mirror: { mode: 'chosen', id: 'retired' },
        },
      },
      'black',
      'console',
    );
    for (const id of ARRANGEMENT_IDS) {
      const light = selectArrangementColour(state, id, false, r);
      expect(light.choice).toEqual({ mode: 'system' });
      expect(light.combination).toMatchObject({ arrangement: id, id: 'white' });
      expect(selectArrangementColour(light.state, id, true, r).combination).toMatchObject({
        arrangement: id,
        id: 'black',
      });
    }
    expect(() =>
      rememberArrangementColour(state, 'night', { mode: 'chosen', id: 'console-only-10' }, r),
    ).toThrow();
    expect(() => rememberArrangementColour(state, 'saral' as ArrangementId, { mode: 'system' }, r)).toThrow();
  });
  it('preserves explicit Black and White independently of OS and keeps mode rather than a computed default ID', () => {
    const r = registry();
    let state = readArrangementColourState(undefined, 'follow', 'console');
    state = rememberArrangementColour(state, 'console', { mode: 'chosen', id: 'black' }, r);
    state = rememberArrangementColour(state, 'night', { mode: 'chosen', id: 'white' }, r);
    state = rememberArrangementColour(state, 'studio', { mode: 'system' }, r);
    expect(selectArrangementColour(state, 'console', false, r).combination.id).toBe('black');
    expect(selectArrangementColour(state, 'night', true, r).combination.id).toBe('white');
    expect(selectArrangementColour(state, 'studio', false, r).state.selections.studio).toEqual({
      mode: 'system',
    });
  });
  it('uses the model marker to distinguish new same-ID choices and rejects malformed data without losing other memories', () => {
    expect(readArrangementColourState(undefined, 'saffron', 'console').selections.console).toEqual({
      mode: 'system',
    });
    expect(
      readArrangementColourState(
        {
          version: 1,
          selections: {
            console: { mode: 'chosen', id: 'saffron' },
            night: { mode: 'chosen', id: '../black' },
            saral: { mode: 'chosen', id: 'white' },
          },
        },
        'white',
        'console',
      ),
    ).toEqual({ version: 1, selections: { console: { mode: 'chosen', id: 'saffron' } } });
    expect(() => readArrangementColourState(undefined, 'black', 'ek' as ArrangementId)).toThrow();
  });
});
