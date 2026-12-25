import { expected as approvedReference } from '../fixtures/core-consumer-corrections.fixture';
import { describe, expect, it } from 'vitest';
import previous from '../combinations/combination-manifest.v3-r8.json';
import before from '../fixtures/core-basis-r8-before-row-fills.json';
import { coreSurfaceBasis, type CoreCombinationId } from './core-surface-basis';
import {
  combinationManifest,
  serializeCombinationManifests,
  type DraftArrangement,
} from '../combinations/combination-manifest';
import { contrastRatio } from '../../words/contrast';

// Exact five NEW unsupplied O fields from producer DATA SHA db40e8cb8e0332ad...;
// original18 protected contacts are resolved independently by the existing r8 policies.
const rows = [
  ['black', '#ff5c5c', '#ff7f79'],
  ['white', '#d42a31', '#cf242e'],
  ['teal', '#ff5c5c', '#fd7671'],
  ['plum', '#ff5c5c', '#ff706c'],
  ['rich-gold', '#ff5c5c', '#fd7671'],
] as const;
const role = '--zone-middle-live-row';
const approved: Readonly<Partial<Record<CoreCombinationId, string>>> = Object.fromEntries(
  rows.map(([id, _old, next]) => [id, next]),
);

describe('conditionally authorised O row fills: needed by the unchanged row-mark floor', () => {
  it.each(rows)(
    '%s: original row fails3:1 and exact proposed fill passes the actual declared pair',
    (id, original, fill) => {
      const basis = coreSurfaceBasis('stage-cues', id);
      const pair = combinationManifest('stage-cues').aaPairs.find((entry) => entry.id === 'live-row-mark');
      expect(pair).toMatchObject({ foreground: role, background: '--zone-middle-surface', floor: 3 });
      const ground = basis.tokens['--zone-middle-surface'];
      if (!ground) throw new Error('The actual O row ground must be supplied.');
      expect(contrastRatio(original, ground)).toBeLessThan(3);
      expect(basis.tokens[role]).toBe(fill);
      expect(contrastRatio(fill, ground)).toBeGreaterThanOrEqual(3);
    },
  );

  it('keeps the five O row fields exact across200 references alongside authorised later corrections', () => {
    let changed = 0;
    expect(before).toHaveLength(200);
    for (const old of before) {
      const id = old.id as CoreCombinationId;
      const actual = coreSurfaceBasis(old.layout as DraftArrangement, id);
      const fill = old.layout === 'stage-cues' ? approved[id] : undefined;
      if (fill !== undefined) {
        expect(Object.hasOwn(old.tokens, role)).toBe(false);
        expect(old.missingRoles).toContain(role);
        expect(actual).toEqual({
          ...old,
          tokens: { ...old.tokens, [role]: fill },
          missingRoles: old.missingRoles.filter((name) => name !== role),
        });
        changed++;
      } else
        expect(actual, `${old.layout}/${id}`).toEqual(approvedReference(old.layout as DraftArrangement, id));
    }
    expect(changed).toBe(5);
  });

  it('versions the additive field policy without changing twenty inventories, rule floors or the combined r8 policies', () => {
    const current = JSON.parse(serializeCombinationManifests()) as typeof previous & {
      metadata: { coreRowFills: unknown; coreStConsumerBindings: unknown; coreQrConsumerBindings: unknown };
      source: {
        coreRowFillRuling: unknown;
        coreStConsumerBindingRuling: unknown;
        coreQrConsumerBindingRuling: unknown;
      };
    };
    expect(current.revision).toBe(11);
    expect(current.metadata.coreRowFills).toMatchObject({ revision: 1 });
    const {
      coreRowFills: _addedPolicy,
      coreStConsumerBindings: _stPolicy,
      coreQrConsumerBindings: _qrPolicy,
      ...metadata
    } = current.metadata;
    const {
      coreRowFillRuling: _newRuling,
      coreStConsumerBindingRuling: _stRuling,
      coreQrConsumerBindingRuling: _qrRuling,
      ...source
    } = current.source;
    expect(metadata).toEqual(previous.metadata);
    expect(source).toEqual(previous.source);
    expect(current.sharedPalette).toEqual(previous.sharedPalette);
    expect(Object.keys(current.arrangements)).toEqual(Object.keys(previous.arrangements));
    for (const id of Object.keys(previous.arrangements) as DraftArrangement[]) {
      const { revision: _old, ...old } = previous.arrangements[id];
      const { revision: _now, ...now } = current.arrangements[id];
      expect(now, id).toEqual(old);
    }
  });
});
