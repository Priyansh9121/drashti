import { describe, expect, it } from 'vitest';
import snapshot from './combination-manifest.v3-r11.json';
import {
  combinationManifest,
  DRAFT_ARRANGEMENTS,
  COLOUR_RULES,
  serializeCombinationManifests,
  type DraftArrangement,
} from './combination-manifest';
import { SHARED_TOOL_PALETTE, SHARED_GROUP_PALETTE } from '../colours/shared-colour-palette';
import { parseDraftCandidateCatalogue, parseDraftCombination } from './draft-combination-schema';

const arrangements = [
  'console',
  'night',
  'daylight',
  'mirror',
  'slides-first',
  'studio',
  'big-live',
  'cue-list',
] as const;
const manifestFor = (id: string) => combinationManifest(id as DraftArrangement);
const mainPairs = {
  console: ['left-middle', 'middle-right', 'right-desk'],
  night: ['left-middle', 'middle-right', 'right-desk', 'right-top', 'desk-top'],
  daylight: ['left-middle', 'middle-right', 'right-desk'],
  mirror: ['right-middle', 'middle-left', 'right-desk'],
  'slides-first': ['left-middle', 'middle-right', 'right-desk'],
  studio: [
    'left-right',
    'left-middle',
    'right-middle',
    'right-side',
    'middle-side',
    'side-desk',
    'side-top',
    'desk-top',
  ],
  'big-live': ['left-right', 'left-middle', 'right-middle', 'right-side', 'middle-side', 'side-desk'],
  'cue-list': ['left-middle', 'middle-right', 'right-desk'],
};

describe('all-eight shared manifest revision 3', () => {
  it('requires every arrangement’s own complete inventory, with no invented roles', () => {
    expect(DRAFT_ARRANGEMENTS.slice(0, 8)).toEqual(arrangements);
    const counts = {
      console: { roles: 138, aa: 135 },
      night: { roles: 144, aa: 141 },
      daylight: { roles: 138, aa: 135 },
      mirror: { roles: 138, aa: 136 },
      'slides-first': { roles: 138, aa: 135 },
      studio: { roles: 147, aa: 141 },
      'big-live': { roles: 145, aa: 139 },
      'cue-list': { roles: 141, aa: 139 },
    } as const;
    for (const id of arrangements) {
      const manifest = manifestFor(id);
      expect(manifest.roles, id).toHaveLength(counts[id].roles);
      expect(new Set(manifest.roles).size, id).toBe(counts[id].roles);
      expect(manifest.aaPairs, id).toHaveLength(counts[id].aa);
      expect(new Set(manifest.aaPairs.map((pair) => pair.id)).size).toBe(counts[id].aa);
      for (const pair of manifest.aaPairs) {
        expect(manifest.roles, `${id}:${pair.id}:foreground`).toContain(pair.foreground);
        expect(manifest.roles, `${id}:${pair.id}:background`).toContain(pair.background);
        expect([3, 4.5]).toContain(pair.floor);
      }
      expect(manifest.roles.includes('--zone-side-surface'), id).toBe(id === 'studio' || id === 'big-live');
      expect(manifest.roles.includes('--zone-right-next-edge'), id).toBe(id === 'studio');
      expect(manifest.roles.includes('--zone-middle-row-alt'), id).toBe(id === 'cue-list');
    }
  });

  it('expands every literal main and top/bottom adjacency without a rail or band loophole', () => {
    for (const id of arrangements) {
      const manifest = manifestFor(id);
      const main = manifest.zonePairs.filter((pair) => pair.kind === 'main');
      expect(
        main.map((pair) => pair.id),
        id,
      ).toEqual(mainPairs[id]);
      for (const pair of main) {
        expect(pair.divider, `${id}:${pair.id}`).toBeNull();
        expect(pair).toMatchObject({ ratioMin: 1.6, deltaEMin: 15 });
        expect(pair.left).toMatch(/-surface$/u);
        expect(pair.right).toMatch(/-surface$/u);
      }
      const top =
        id === 'studio' || id === 'big-live' ? ['left', 'right', 'side'] : ['left', 'middle', 'right'];
      const bottom = id === 'mirror' ? ['right', 'middle', 'left'] : ['left', 'middle', 'desk'];
      expect(
        manifest.zonePairs.filter((pair) => pair.kind === 'bar').map((pair) => [pair.left, pair.right]),
        id,
      ).toEqual([
        ...top.map((zone) => ['--zone-top-surface', `--zone-${zone}-band`]),
        ...bottom.map((zone) => ['--zone-bar-surface', `--zone-${zone}-surface`]),
      ]);
      for (const pair of manifest.zonePairs.filter((item) => item.kind === 'bar'))
        expect(pair.divider).toMatchObject({ widthPx: 2, contrastMin: 3 });
    }
  });

  it('checks F/G tool edges and all side words/marks on their actual side grounds', () => {
    for (const id of ['studio', 'big-live']) {
      const manifest = manifestFor(id);
      expect(manifest.aaPairs.find((pair) => pair.id === 'audio-open-band')).toMatchObject({
        background: '--zone-side-band',
        floor: 3,
      });
      expect(manifest.aaPairs.find((pair) => pair.id === 'side-text')).toMatchObject({
        background: '--zone-side-surface',
        floor: 4.5,
      });
      expect(manifest.aaPairs.find((pair) => pair.id === 'side-muted')).toMatchObject({
        background: '--zone-side-surface',
        floor: 4.5,
      });
      expect(manifest.aaPairs.find((pair) => pair.id === 'side-band-words')).toMatchObject({
        background: '--zone-side-band',
        floor: 4.5,
      });
      expect(manifest.aaPairs.find((pair) => pair.id === 'side-control-edges')).toMatchObject({
        background: '--zone-side-surface',
        floor: 3,
      });
      expect(manifest.bandPairs.find((pair) => pair.id === 'side-band')).toMatchObject({
        surface: '--zone-side-surface',
        band: '--zone-side-band',
        ratioMin: 1.12,
        deltaEMin: 5,
      });
      expect(manifest.mainSurfaces).toEqual(
        ['top', 'left', 'middle', 'right', 'desk'].map((zone) => `--zone-${zone}-surface`),
      );
    }
    expect(manifestFor('mirror').aaPairs.find((pair) => pair.id === 'wallpaper-edge')?.background).toBe(
      '--zone-right-surface',
    );
  });

  it('keeps the F preview box separate and checks its label plus every reserved saffron role', () => {
    const f = manifestFor('studio');
    expect(f.framePairs.map((pair) => pair.id)).toEqual(['card-live-next', 'preview-live-next']);
    expect(f.framePairs[1]).toMatchObject({
      live: '--zone-right-live-edge',
      next: '--zone-right-next-edge',
      deltaEMin: 20,
      cvdDeltaEMin: 8,
      liveStyle: 'solid',
      nextStyle: 'dashed',
      widthPx: 2,
    });
    expect(f.aaPairs.find((pair) => pair.id === 'preview-next-edge')).toMatchObject({
      foreground: '--zone-right-next-edge',
      background: '--zone-right-surface',
      floor: 3,
    });
    expect(f.aaPairs.find((pair) => pair.id === 'preview-next-label')).toMatchObject({
      foreground: '--zone-right-on-next-label',
      background: '--zone-right-next-edge',
      floor: 4.5,
    });
    expect(f.tools.reserved.saffron).toEqual([
      '--zone-right-next-text',
      '--frame-next-on-card',
      '--zone-right-next-edge',
    ]);
    for (const id of arrangements.filter((value) => value !== 'studio'))
      expect(manifestFor(id).framePairs.map((pair) => pair.id)).toEqual(['card-live-next']);
  });

  it('checks H alternate-row words on the alternate fill and LIVE/NEXT row marks on middle', () => {
    const manifest = manifestFor('cue-list');
    for (const word of ['text', 'muted'])
      expect(manifest.aaPairs.find((pair) => pair.id === `alternate-row-${word}`)).toMatchObject({
        foreground: `--zone-middle-${word}`,
        background: '--zone-middle-row-alt',
        floor: 4.5,
      });
    for (const state of ['live', 'next'])
      expect(manifest.aaPairs.find((pair) => pair.id === `${state}-row-mark`)).toMatchObject({
        foreground: `--zone-middle-${state}-row`,
        background: '--zone-middle-surface',
        floor: 3,
      });
  });

  it('uses actual light/deep variant floors without changing any other R4 acceptance floor', () => {
    expect(COLOUR_RULES.R4).toMatchObject({
      chromaMinByShade: { light: 30, deep: 20 },
      normalDeltaE: 15,
      cvdAdjacentDeltaE: 8,
      cvdAnyDeltaE: 3,
      reservedDeltaE: 15,
      hueTolerance: 12,
      slateChromaMax: 10,
    });
    expect(COLOUR_RULES.R4).not.toHaveProperty('chromaMin');
    const data = JSON.parse(serializeCombinationManifests()) as typeof snapshot;
    expect(data.sharedPalette.tools).toEqual(SHARED_TOOL_PALETTE);
    expect(data.sharedPalette.groups).toEqual(SHARED_GROUP_PALETTE);
    expect(data.sharedPalette.selection).toBe('higher-contrast-on-every-actual-ground');
  });

  it('publishes deterministic twenty-ID input while preserving the original ordered eight and old v2 input', () => {
    const data = JSON.parse(serializeCombinationManifests()) as typeof snapshot;
    expect(data.version).toBe(3);
    expect(Object.keys(data.arrangements).slice(0, 8)).toEqual(arrangements);
    expect(Object.keys(data.arrangements)).toEqual(DRAFT_ARRANGEMENTS);
    expect(data.metadata.catalogueVersion).toBe(3);
    expect(data.metadata.promotion.fallbackDefault).toBe(false);
    expect(data.metadata.promotion.fullRulesAfterPromotion).toEqual([
      'R1',
      'R2',
      'R3',
      'R4',
      'R5',
      'R6',
      'R7',
      'R8',
    ]);
    expect(serializeCombinationManifests()).toBe(`${JSON.stringify(snapshot, null, 2)}\n`);
  });

  it('strictly parses all-eight own candidate envelopes but never borrows A roles or defaults', () => {
    for (const id of arrangements) {
      const entries = ['black', 'white'].map((key) => ({
        id: key,
        name: key === 'black' ? 'Black' : 'White',
        family: 'Synthetic structural probe',
        arrangement: id,
        base: key === 'black' ? 'dark' : 'light',
        default: false,
        tokens: Object.fromEntries(manifestFor(id).roles.map((role) => [role, '#123456'])),
      }));
      expect(parseDraftCombination(entries[0])).toEqual(entries[0]);
      const pool = {
        version: 3,
        status: 'draft',
        arrangement: id,
        intendedDefaultIds: { dark: 'black', light: 'white' },
        combinations: entries,
      };
      expect(parseDraftCandidateCatalogue(pool)).toEqual(pool);
      expect(() =>
        parseDraftCandidateCatalogue({ ...pool, intendedDefaultIds: { dark: 'unknown', light: 'white' } }),
      ).toThrow();
      const entry = entries[0];
      if (id === 'studio' || id === 'big-live' || id === 'cue-list')
        expect(() =>
          parseDraftCombination({
            ...entry,
            tokens: Object.fromEntries(manifestFor('console').roles.map((role) => [role, '#123456'])),
          }),
        ).toThrow();
    }
    expect(() => manifestFor('night-studio')).toThrow();
    expect(() => manifestFor('daylight-bands')).toThrow();
  });
});
