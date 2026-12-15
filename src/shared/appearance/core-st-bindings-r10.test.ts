import { describe, expect, it } from 'vitest';
import approved from './fixtures/st-authorised-r10.fixture.json';
import qrApproved from './fixtures/qr-authorised-r11.fixture.json';
import oldR8 from './fixtures/core-basis-r8-before-row-fills.json';
import previous from './combination-manifest.v3-r9.json';
import { coreSurfaceBasis, type CoreCombinationId } from './core-surface-basis';
import {
  combinationManifest,
  serializeCombinationManifests,
  type DraftArrangement,
} from './combination-manifest';
import { contrastRatio } from '../contrast';

describe('authorised S/T revision10 source adoption, independent proposed-DATA oracle', () => {
  it.each(['broadcast-bridge', 'paired-bays'] as const)(
    '%s matches every approved supplied value and identity exactly',
    (arrangement) => {
      const rows = approved.filter((entry) => entry.layout === arrangement);
      expect(rows).toHaveLength(10);
      for (const row of rows)
        expect(
          coreSurfaceBasis(arrangement, row.id as CoreCombinationId),
          `${arrangement}/${row.id}`,
        ).toEqual(row);
    },
  );

  it('keeps all180 other references exact, including the previously authorised five O rows', () => {
    const rows: Readonly<Record<string, string>> = {
      black: '#ff7f79',
      white: '#cf242e',
      teal: '#fd7671',
      plum: '#ff706c',
      'rich-gold': '#fd7671',
    };
    let count = 0;
    for (const old of oldR8) {
      if (old.layout === 'broadcast-bridge' || old.layout === 'paired-bays') continue;
      const row = old.layout === 'stage-cues' ? rows[old.id] : undefined;
      // Q/R cores take their later authorised r11 corrections (fixtures/qr-authorised-r11.fixture.json).
      const qr = qrApproved.find((entry) => entry.layout === old.layout && entry.id === old.id);
      const expected =
        qr !== undefined
          ? qr
          : row === undefined
            ? old
            : {
                ...old,
                tokens: { ...old.tokens, '--zone-middle-live-row': row },
                missingRoles: old.missingRoles.filter((role) => role !== '--zone-middle-live-row'),
              };
      expect(coreSurfaceBasis(old.layout as DraftArrangement, old.id as CoreCombinationId)).toEqual(expected);
      count++;
    }
    expect(count).toBe(180);
  });

  it('keeps T Teal top bound to its original middle even while middle binds to the original card', () => {
    const original = oldR8.find((entry) => entry.layout === 'paired-bays' && entry.id === 'teal');
    if (!original) throw new Error('The original T Teal reference must exist.');
    const current = coreSurfaceBasis('paired-bays', 'teal');
    expect(current.tokens['--zone-top-surface']).toBe(original.tokens['--zone-middle-surface']);
    expect(current.tokens['--zone-middle-surface']).toBe(original.tokens['--zone-middle-card']);
  });

  it.each(['black', 'teal', 'plum'] as const)(
    '%s adds only its omitted T count word using its own original glyph anchor',
    (id) => {
      const old = oldR8.find((entry) => entry.layout === 'paired-bays' && entry.id === id);
      if (!old) throw new Error('The original T reference must exist.');
      expect(Object.hasOwn(old.tokens, '--zone-middle-muted')).toBe(false);
      const current = coreSurfaceBasis('paired-bays', id);
      expect(current.tokens['--zone-middle-muted']).toBe(old.tokens['--zone-right-text']);
      const pair = combinationManifest('paired-bays').aaPairs.find(
        (entry) => entry.id === 'wallpaper-picker-count',
      );
      expect(pair).toMatchObject({
        foreground: '--zone-middle-muted',
        background: '--zone-middle-band',
        floor: 4.5,
      });
      expect(
        contrastRatio(
          current.tokens['--zone-middle-muted'] ?? '#000000',
          current.tokens['--zone-middle-band'] ?? '#000000',
        ),
      ).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('publishes the current revision while preserving every prior rule, role, context, default and JKL/MOP/O policy', () => {
    const data = JSON.parse(serializeCombinationManifests()) as typeof previous & {
      source: { coreStConsumerBindingRuling: unknown; coreQrConsumerBindingRuling: unknown };
      metadata: { coreStConsumerBindings: unknown; coreQrConsumerBindings: unknown };
    };
    expect(data.revision).toBe(11);
    expect(data.metadata.coreStConsumerBindings).toMatchObject({
      revision: 1,
      producerCommit: 'a75a9271191c3a04f70c17420893639a65ab1999',
    });
    const { coreStConsumerBindings: _added, coreQrConsumerBindings: _qr, ...metadata } = data.metadata;
    const {
      coreStConsumerBindingRuling: _ruling,
      coreQrConsumerBindingRuling: _qrRuling,
      ...source
    } = data.source;
    expect(metadata).toEqual(previous.metadata);
    expect(source).toEqual(previous.source);
    expect(data.sharedPalette).toEqual(previous.sharedPalette);
    for (const id of Object.keys(previous.arrangements) as DraftArrangement[]) {
      const { revision: _old, ...old } = previous.arrangements[id];
      const { revision: _new, ...now } = data.arrangements[id];
      expect(now, id).toEqual(old);
    }
  });
});
