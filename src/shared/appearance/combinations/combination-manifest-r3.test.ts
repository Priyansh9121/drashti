// Immutable A-H reference proof; runtime20 source equivalence is checked separately.
import { describe, expect, it } from 'vitest';
import { A_H_ARRANGEMENT_IDS as ARRANGEMENT_IDS } from '../arrangements/arrangements';
import { combinationManifest, serializeCombinationManifests } from './combination-manifest';
import snapshot from './combination-manifest.v3-r11.json';
import previous from './combination-manifest.v3-r2.json';

describe('version-3 final paired promotion policy and actual wallpaper text grounds', () => {
  it('exports two exact Black/White flags and requires both full passes', () => {
    const data = JSON.parse(serializeCombinationManifests()) as typeof snapshot;
    expect(snapshot).toEqual(data);
    expect(data).toMatchObject({
      version: 3,
      revision: 11,
      metadata: {
        catalogueVersion: 3,
        roleInventoryRevision: 5,
        promotion: {
          defaultIds: { dark: 'black', light: 'white' },
          markedEntries: 2,
          requireBothDefaultsPassing: true,
          fullRulesAfterPromotion: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8'],
        },
      },
    });
    expect(data.metadata.promotion).not.toHaveProperty('defaultId');
    expect(data.metadata.candidateFields).toContain('intendedDefaultIds');
    expect(data.metadata.promotedFields).toContain('defaultIds');
  });
  it('adds actual picker grounds while retaining every prior R1 pair and only the three explicit surface-specific Wallpaper roles', () => {
    for (const id of ARRANGEMENT_IDS) {
      const current = combinationManifest(id);
      const old = previous.arrangements[id];
      expect(
        current.roles.filter(
          (role) => !['--wallpaper-edge', '--wallpaper-toggle-fill', '--wallpaper-on-toggle'].includes(role),
        ),
      ).toEqual(old.roles);
      for (const pair of old.aaPairs) {
        const bindings: Record<string, string> = {
          '--clear-background-edge': '--wallpaper-edge',
          '--zone-right-live-label': '--wallpaper-toggle-fill',
          '--zone-right-on-live-label': '--wallpaper-on-toggle',
        };
        const wallpaper = ['wallpaper-edge', 'wallpaper-on-toggle', 'wallpaper-on-toggle-words'].includes(
          pair.id,
        );
        expect(current.aaPairs).toContainEqual(
          wallpaper
            ? {
                ...pair,
                foreground: bindings[pair.foreground] ?? pair.foreground,
                background: bindings[pair.background] ?? pair.background,
              }
            : pair,
        );
      }
      const zone = id === 'mirror' ? 'right' : 'left';
      expect(current.aaPairs).toContainEqual({
        id: 'wallpaper-picker-count',
        rule: 'R1',
        foreground: `--zone-${zone}-muted`,
        background: `--zone-${zone}-band`,
        floor: 4.5,
      });
      for (const use of ['name', 'hint', 'f12'])
        expect(current.aaPairs).toContainEqual({
          id: `wallpaper-${use}`,
          rule: 'R1',
          foreground: `--zone-${zone}-${use === 'name' ? 'text' : 'muted'}`,
          background: `--zone-${zone}-surface`,
          floor: 4.5,
        });
      expect(current.aaPairs.some((pair) => pair.id === 'wallpaper-picker-open-words')).toBe(id === 'mirror');
    }
    expect(combinationManifest('mirror').aaPairs).toContainEqual({
      id: 'wallpaper-picker-open-words',
      rule: 'R1',
      foreground: '--zone-right-text',
      background: '--zone-right-band',
      floor: 4.5,
    });
  });
  it('makes reference chromatic/neutral memberships explicit without lowering a numerical floor', () => {
    for (const id of ARRANGEMENT_IDS) {
      const current = combinationManifest(id);
      expect(current.tools.reservedIdentities).toEqual([
        'audio',
        'stage',
        'messages',
        'chat',
        'timers',
        'lower-thirds',
        'video-inputs',
        'picture-in-picture',
      ]);
      expect(current.tools.order).toContain('slate');
      expect(current.groupPairwiseSlugs).toHaveLength(7);
      expect(current.groupPairwiseSlugs).not.toContain('blank');
      expect(current.rules).toEqual(previous.arrangements[id].rules);
    }
    expect(combinationManifest('daylight').tintChroma).toEqual({
      roles: ['--zone-left-surface', '--zone-middle-surface', '--zone-right-surface'],
      min: 4,
    });
  });
});
