import { beforeAll, describe, expect, it } from 'vitest';
import mirror from '../catalogues/mirror.json';
import slidesFirst from '../catalogues/slides-first.json';
import bigLive from '../catalogues/big-live.json';
import cueList from '../catalogues/cue-list.json';
import {
  CORE_COMBINATIONS,
  DRAFT_ARRANGEMENTS,
  combinationManifest,
  type DraftArrangement,
} from './combination-manifest';
import { createCombinationProvider, type CombinationProvider } from './combination-provider.fixture';
import { drawAppearance, type AppearanceRoot } from '../colours/draw';
import type { AppearanceNow } from '../colours/appearances';

// Each arrangement's roles, made once for the file: combinationManifest makes the whole manifest afresh at every call,
// and the fixtures below were making it for each of their 100 entries, in every catalogue, every time (40,000 times in
// the hundred-entry row, which reached the 20 s timeout under load). The roles are the same at every call.
const rolesMade = new Map<DraftArrangement, readonly string[]>();
function rolesOf(arrangement: DraftArrangement): readonly string[] {
  const kept = rolesMade.get(arrangement);
  if (kept) return kept;
  const { roles } = combinationManifest(arrangement);
  rolesMade.set(arrangement, roles);
  return roles;
}

// The sixteen other catalogues below are NUMERICALLY INVALID structural fixtures, never approved/runtime data.
function structuralCatalogue(arrangement: DraftArrangement) {
  const index = DRAFT_ARRANGEMENTS.indexOf(arrangement);
  return {
    version: 3,
    status: 'draft',
    arrangement,
    defaultIds: { dark: 'black', light: 'white' },
    combinations: Array.from({ length: 100 }, (_, entry) => {
      const core = CORE_COMBINATIONS[entry];
      return {
        id: core?.id ?? `probe-${arrangement}-${entry}`,
        name: core?.name ?? `Structural ${arrangement} ${entry}`,
        family: `Structural family ${entry % 10}`,
        arrangement,
        base: core?.base ?? (entry % 2 === 0 ? 'dark' : 'light'),
        default: entry < 2,
        tokens: Object.fromEntries(
          rolesOf(arrangement).map((role) => [role, `#${(0x100000 + index * 100 + entry).toString(16)}`]),
        ),
      };
    }),
  };
}
const structural = () => Object.fromEntries(DRAFT_ARRANGEMENTS.map((id) => [id, structuralCatalogue(id)]));
const actualOwn = { mirror, 'slides-first': slidesFirst, 'big-live': bigLive, 'cue-list': cueList };
let provider: CombinationProvider;
beforeAll(() => {
  provider = createCombinationProvider({ ...structural(), ...actualOwn });
});

describe('unmounted combination provider source contract, not numeric or real-app acceptance', () => {
  // Its own timeout: each of its twenty checks puts a whole set through the provider's gate, all twenty catalogues and
  // their 2,000 entries parsed with every role before the short one is refused, as the provider is meant to; that work
  // took 13.7 to 22.4 s beside the lint tests on a loaded Mac (load average 30 on 10 cores), even with its fixtures
  // made once (rolesOf, above). Nothing in it waits on a clock.
  it('requires at least one hundred entries in every own catalogue before presenting any', () => {
    for (const id of DRAFT_ARRANGEMENTS) {
      const short = structural();
      const own = short[id];
      if (!own) throw new Error('Structural fixture is missing.');
      own.combinations.pop();
      expect(() => createCombinationProvider(short), id).toThrow(/100/u);
    }
  }, 60_000);

  it('requires all twenty own catalogues and rejects a foreign or missing final catalogue', () => {
    const { 'paired-bays': _missing, ...missing } = structural();
    expect(() => createCombinationProvider(missing)).toThrow();
    expect(() =>
      createCombinationProvider({ ...structural(), 'paired-bays': structuralCatalogue('console') }),
    ).toThrow();
  });

  it('lists the exact own data without rewriting core order, actual families or metadata', () => {
    expect(provider.arrangements).toEqual(DRAFT_ARRANGEMENTS);
    for (const [id, data] of Object.entries(actualOwn)) {
      const entries = provider.list(id as DraftArrangement);
      expect(entries).toEqual(data.combinations);
      expect(entries.slice(0, 10).map((entry) => entry.id)).toEqual(
        CORE_COMBINATIONS.map((entry) => entry.id),
      );
      expect(Object.isFrozen(entries)).toBe(true);
      expect(entries.every((entry) => Object.isFrozen(entry) && Object.isFrozen(entry.tokens))).toBe(true);
    }
  });

  it('preserves every supplied role in all four actual hundred-entry catalogues exactly', () => {
    for (const [id, data] of Object.entries(actualOwn)) {
      for (const entry of data.combinations) {
        const snapshot = provider.preview(id as DraftArrangement, entry.id);
        expect(snapshot.arrangement).toBe(id);
        expect(snapshot.combination).toEqual(entry);
        for (const [role, value] of Object.entries(entry.tokens))
          expect(snapshot.vars[role], role).toBe(value);
        expect(Object.isFrozen(snapshot)).toBe(true);
        expect(Object.isFrozen(snapshot.vars)).toBe(true);
      }
    }
  });

  it('clears stale extension roles using the complete literal twenty-layout role union', () => {
    const union = [...new Set(DRAFT_ARRANGEMENTS.flatMap((id) => combinationManifest(id).roles))].sort();
    for (const id of DRAFT_ARRANGEMENTS) {
      const snapshot = provider.preview(id, 'black');
      expect(Object.keys(snapshot.vars).sort(), id).toEqual(union);
      for (const role of union) {
        const supplied = Object.hasOwn(snapshot.combination.tokens, role);
        expect(snapshot.vars[role], `${id}/${role}`).toBe(
          supplied ? snapshot.combination.tokens[role] : 'initial',
        );
      }
    }
    expect(provider.preview('studio', 'black').vars['--zone-right-next-edge']).not.toBe('initial');
    expect(provider.preview('console', 'black').vars['--zone-right-next-edge']).toBe('initial');
    expect(provider.preview('console', 'black').vars['--zone-right-next-edge']).not.toBe(
      provider.preview('studio', 'black').vars['--zone-right-next-edge'],
    );
  });

  it('resolves both system defaults and explicit Black/White only inside every target arrangement', () => {
    for (const id of DRAFT_ARRANGEMENTS) {
      for (const dark of [false, true]) {
        const current = provider.resolve(id, { mode: 'system' }, dark);
        expect(current.combination).toEqual(provider.preview(id, dark ? 'black' : 'white').combination);
        for (const explicit of ['black', 'white']) {
          const chosen = provider.resolve(id, { mode: 'chosen', id: explicit }, dark);
          expect(chosen.combination).toEqual(provider.preview(id, explicit).combination);
        }
      }
    }
  });

  it('clears combination overrides before drawing an existing custom appearance without touching other variables', () => {
    const paints = new Map([['--unrelated-feature', '#445566']]);
    const root: AppearanceRoot = {
      style: {
        setProperty: (name, value) => {
          paints.set(name, value);
        },
      },
      dataset: {},
    };
    const now: AppearanceNow = {
      id: 'black',
      base: 'dark',
      motion: 'calm',
      moving: false,
      look: [],
      slow: false,
      chip: 'unknown',
      depth: true,
      layout: 'rekha',
      arrangement: 'studio',
      vars: provider.preview('studio', 'black').vars,
    };
    drawAppearance(root, now);
    expect(paints.get('--zone-right-next-edge')).not.toBe('initial');
    const customVars = { '--color-ink': '#23242a', '--zone-left-panel': '#393941' };
    drawAppearance(root, { ...now, id: 'own-abc123', vars: { ...provider.resetVars, ...customVars } });
    for (const role of new Set(DRAFT_ARRANGEMENTS.flatMap((id) => combinationManifest(id).roles)))
      expect(paints.get(role), role).toBe('initial');
    for (const [name, value] of Object.entries(customVars)) expect(paints.get(name)).toBe(value);
    expect(paints.get('--unrelated-feature')).toBe('#445566');
    expect(root.dataset).toMatchObject({
      appearance: 'own-abc123',
      arrangement: 'studio',
      layout: 'rekha',
      interfaceMotion: 'calm',
      moving: 'off',
    });
    expect(Object.isFrozen(provider.resetVars)).toBe(true);
  });

  it('resolves a stale remembered ID to its own system default but refuses a foreign preview', () => {
    const foreign = 'probe-paired-bays-99';
    expect(provider.preview('paired-bays', foreign).combination.arrangement).toBe('paired-bays');
    expect(() => provider.preview('console', foreign)).toThrow();
    expect(provider.resolve('console', { mode: 'chosen', id: foreign }, false).combination).toEqual(
      provider.preview('console', 'white').combination,
    );
  });

  it('rejects malformed runtime choices, foreign arrangements and forged system preference types', () => {
    for (const bad of [{ mode: 'system', id: 'black' }, { mode: 'chosen', id: '../black' }, {}, null])
      expect(() => {
        Reflect.apply(provider.resolve.bind(provider), undefined, ['console', bad, true]);
      }).toThrow();
    for (const bad of ['__proto__', '../console', 'Console', 'console ', 'custom-layout', {}, [], 42, null]) {
      expect(() => {
        Reflect.apply(provider.list.bind(provider), undefined, [bad]);
      }).toThrow();
      expect(() => {
        Reflect.apply(provider.preview.bind(provider), undefined, [bad, 'black']);
      }).toThrow();
      expect(() => {
        Reflect.apply(provider.resolve.bind(provider), undefined, [bad, { mode: 'system' }, true]);
      }).toThrow();
    }
    for (const bad of ['false', 'true', 0, 1, {}, [], null, undefined])
      expect(() => {
        Reflect.apply(provider.resolve.bind(provider), undefined, ['console', { mode: 'system' }, bad]);
      }).toThrow();
  });
});
