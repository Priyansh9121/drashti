import { describe, expect, it } from 'vitest';
import previous from '../combinations/combination-manifest.v3-r7.json';
import {
  CORE_COMBINATIONS,
  DRAFT_ARRANGEMENTS,
  serializeCombinationManifests,
} from '../combinations/combination-manifest';
import { coreSurfaceBasis } from './core-surface-basis';
import { affected, bindings, tints, baseline, expected } from '../fixtures/core-consumer-corrections.fixture';

describe('authorised r8 canonical same-core consumer corrections', () => {
  it.each(affected)(
    '%s: applies only approved grounds, preserving every unrelated supplied value and identity',
    (arrangement) => {
      for (const core of CORE_COMBINATIONS) {
        const actual = coreSurfaceBasis(arrangement, core.id);
        expect(actual, `${arrangement}/${core.id}`).toEqual(expected(arrangement, core.id));
        expect(Object.isFrozen(actual)).toBe(true);
        expect(Object.isFrozen(actual.tokens)).toBe(true);
      }
    },
  );

  it('retains all140 other approved references including authorised later corrections', () => {
    const untouched = DRAFT_ARRANGEMENTS.filter((id) => !affected.some((entry) => entry === id));
    expect(untouched).toHaveLength(14);
    for (const arrangement of untouched)
      for (const core of CORE_COMBINATIONS)
        expect(coreSurfaceBasis(arrangement, core.id), `${arrangement}/${core.id}`).toEqual(
          expected(arrangement, core.id),
        );
  });

  it('resolves all three P Gold donors against the original map without chaining', () => {
    const old = baseline('room-to-read', 'rich-gold').tokens;
    const now = coreSurfaceBasis('room-to-read', 'rich-gold').tokens;
    expect(now['--zone-desk-surface']).toBe(old['--zone-middle-surface']);
    expect(now['--zone-middle-surface']).toBe(old['--zone-right-surface']);
    expect(now['--zone-right-surface']).toBe(old['--zone-left-surface']);
  });

  it('freezes eleven already-completed JKL same-zone line paints instead of deriving them from new grounds', () => {
    let count = 0;
    for (const arrangement of affected.slice(0, 3))
      for (const core of CORE_COMBINATIONS) {
        const targets = { ...bindings[arrangement]?.[core.id], ...tints[arrangement]?.[core.id] };
        const original: Readonly<Record<string, string>> = baseline(arrangement, core.id).tokens;
        for (const target of Object.keys(targets)) {
          expect(coreSurfaceBasis(arrangement, core.id).tokens[target.replace(/surface$/u, 'line')]).toBe(
            original[target],
          );
          count++;
        }
      }
    expect(count).toBe(11);
  });

  it('publishes the current revision with all20 roles, actual grounds, rules, defaults and core identities unchanged', () => {
    const data = JSON.parse(serializeCombinationManifests()) as typeof previous & {
      metadata: {
        coreConsumerBindings: unknown;
        coreRowFills: unknown;
        coreStConsumerBindings: unknown;
        coreQrConsumerBindings: unknown;
      };
      source: {
        coreConsumerBindingRuling: unknown;
        coreRowFillRuling: unknown;
        coreStConsumerBindingRuling: unknown;
        coreQrConsumerBindingRuling: unknown;
      };
    };
    expect(data.revision).toBe(11);
    expect(data.metadata.coreConsumerBindings).toMatchObject({ revision: 1 });
    const {
      coreConsumerBindings: _policies,
      coreRowFills: _rowFills,
      coreStConsumerBindings: _st,
      coreQrConsumerBindings: _qr,
      ...metadata
    } = data.metadata;
    expect(metadata).toEqual(previous.metadata);
    const {
      coreConsumerBindingRuling: _ruling,
      coreRowFillRuling: _rowRuling,
      coreStConsumerBindingRuling: _stRuling,
      coreQrConsumerBindingRuling: _qrRuling,
      ...source
    } = data.source;
    expect(source).toEqual(previous.source);
    expect(data.sharedPalette).toEqual(previous.sharedPalette);
    expect(Object.keys(data.arrangements)).toEqual(Object.keys(previous.arrangements));
    for (const id of DRAFT_ARRANGEMENTS) {
      const { revision: _now, ...current } = data.arrangements[id];
      const { revision: _then, ...old } = previous.arrangements[id];
      expect(current, id).toEqual(old);
    }
  });
});
