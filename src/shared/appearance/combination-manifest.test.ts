import { describe, expect, it } from 'vitest';
import manifestSnapshot from './combination-manifest.v2.json';
import { COLOUR_RULES, combinationManifest, serializeCombinationManifests } from './combination-manifest';

describe('BUILD-SPEC v2 colour-combination role coverage', () => {
  it('requires canonical text/surface roles and distinct card frames for Console', () => {
    const manifest = combinationManifest('console');
    expect(manifest.roles).toContain('--zone-top-surface');
    expect(manifest.roles).toContain('--zone-top-text');
    expect(manifest.roles).toContain('--zone-middle-card');
    expect(manifest.roles).toContain('--zone-right-live-edge');
    expect(manifest.roles).toContain('--frame-live-on-card');
    expect(manifest.roles).toContain('--frame-next-on-card');
    expect(manifest.roles).toHaveLength(138);
    expect(new Set(manifest.roles).size).toBe(138);
    expect(manifest.roles).not.toContain('--zone-top-fg');
    expect(manifest.roles).not.toContain('--zone-top-panel');
  });

  it('requires Night studio’s band stripes and distinct Library/Playlist roles', () => {
    const manifest = combinationManifest('night');
    expect(manifest.roles).toHaveLength(144);
    for (const zone of ['left', 'middle', 'right', 'desk'])
      expect(manifest.roles).toContain(`--zone-${zone}-stripe`);
  });

  it('requires the same complete base roles for Daylight, without restoring an old White ground', () => {
    const manifest = combinationManifest('daylight');
    expect(manifest.roles).toHaveLength(138);
    expect(manifest.roles).toContain('--tool-audio-on-chrome');
    expect(manifest.roles).toContain('--clear-background-edge');
    expect(manifest.roles).toContain('--zone-desk-meter-hot');
  });

  it('enumerates every declared AA pair with canonical roles and exact word/mark floors', () => {
    for (const arrangement of ['console', 'night', 'daylight'] as const) {
      const manifest = combinationManifest(arrangement);
      const roles = new Set(manifest.roles);
      expect(manifest.aaPairs).toHaveLength(arrangement === 'night' ? 141 : 135);
      expect(new Set(manifest.aaPairs.map((pair) => pair.id)).size).toBe(manifest.aaPairs.length);
      for (const pair of manifest.aaPairs) {
        expect(roles.has(pair.foreground), pair.id).toBe(true);
        expect(roles.has(pair.background), pair.id).toBe(true);
        expect([3, 4.5]).toContain(pair.floor);
        expect(pair.rule).toBe('R1');
      }
      expect(manifest.aaPairs.find((pair) => pair.id === 'selected-muted')?.floor).toBe(4.5);
      expect(manifest.aaPairs.find((pair) => pair.id === 'audio-glyph')?.floor).toBe(4.5);
      expect(manifest.aaPairs.find((pair) => pair.id === 'audio-chip')?.background).toBe(
        arrangement === 'daylight' ? '--zone-right-surface' : '--zone-top-surface',
      );
      expect(manifest.aaPairs.find((pair) => pair.id === 'audio-open-band')?.background).toBe(
        '--zone-right-band',
      );
    }
  });

  it('keeps B’s rail pairs strict even when a divider would pass', () => {
    const manifest = combinationManifest('night');
    expect(manifest.zonePairs.filter((pair) => pair.kind === 'main')).toHaveLength(5);
    for (const id of ['right-top', 'desk-top']) {
      const pair = manifest.zonePairs.find((entry) => entry.id === id);
      expect(pair).toMatchObject({
        kind: 'main',
        right: '--zone-top-surface',
        ratioMin: 1.6,
        deltaEMin: 15,
        divider: null,
      });
    }
    expect(
      manifest.zonePairs.filter((pair) => pair.kind === 'main').every((pair) => pair.divider === null),
    ).toBe(true);
  });

  it('allows a two-sided 2px divider only on the literal top and bottom adjacency sets', () => {
    const manifest = combinationManifest('console');
    const bars = manifest.zonePairs.filter((pair) => pair.kind === 'bar');
    expect(bars.map((pair) => [pair.left, pair.right])).toEqual([
      ['--zone-top-surface', '--zone-left-band'],
      ['--zone-top-surface', '--zone-middle-band'],
      ['--zone-top-surface', '--zone-right-band'],
      ['--zone-bar-surface', '--zone-left-surface'],
      ['--zone-bar-surface', '--zone-middle-surface'],
      ['--zone-bar-surface', '--zone-desk-surface'],
    ]);
    for (const pair of bars) expect(pair.divider).toMatchObject({ widthPx: 2, contrastMin: 3 });
    expect(bars.some((pair) => pair.right === '--zone-desk-band')).toBe(false);
  });

  it('uses the confirmed amber anchor and every red/saffron role in all actual hue contexts', () => {
    const { tools, signalAnchors } = combinationManifest('console');
    expect(signalAnchors).toEqual({ warning: '--zone-desk-meter-hot', success: '--zone-desk-meter' });
    expect(Object.keys(tools.contexts)).toEqual(['chrome', 'list', 'live', 'desk']);
    expect(tools.reserved).toEqual({
      red: [
        '--zone-right-live-label',
        '--zone-right-live-edge',
        '--frame-live-on-card',
        '--wallpaper-toggle-fill',
      ],
      saffron: ['--zone-right-next-text', '--frame-next-on-card'],
      amber: ['--zone-desk-meter-hot'],
    });
    expect(tools.order).toEqual([
      'audio',
      'stage',
      'messages',
      'chat',
      'timers',
      'lower-thirds',
      'video-inputs',
      'picture-in-picture',
      'slate',
    ]);
    expect(tools.requiredVisibleCues).toEqual(['icon', 'name']);
    expect(COLOUR_RULES.R4).toMatchObject({
      normalDeltaE: 15,
      cvdAdjacentDeltaE: 8,
      cvdAnyDeltaE: 3,
      reservedDeltaE: 15,
    });
  });

  it('requires card-frame separation everywhere without synthesizing a non-studio NEXT box', () => {
    for (const arrangement of ['console', 'night', 'daylight'] as const) {
      const manifest = combinationManifest(arrangement);
      expect(manifest.roles).not.toContain('--zone-right-next-edge');
      expect(manifest.roles).not.toContain('--zone-right-on-next-label');
      expect(manifest.framePairs).toEqual([
        {
          id: 'card-live-next',
          rule: 'R6',
          live: '--frame-live-on-card',
          next: '--frame-next-on-card',
          deltaEMin: 20,
          cvdDeltaEMin: 8,
          liveStyle: 'solid',
          nextStyle: 'dashed',
          widthPx: 2,
        },
      ]);
    }
    expect(COLOUR_RULES.R6.previewPairArrangements).toEqual(['studio']);
  });

  it('publishes one deterministic JSON manifest with explicit defaults and complete post-promotion rules', () => {
    const serialized = serializeCombinationManifests();
    expect(serializeCombinationManifests()).toBe(serialized);
    expect(serialized.endsWith('\n')).toBe(true);
    expect(serialized).toContain('"intendedDefaultIds"');
    expect(serialized).toContain('"night-studio"');
    expect(serialized).toContain('"daylight-bands"');
    expect(serialized).not.toContain('--zone-top-fg');
    expect(serialized).toContain('"R8"');
    expect(serialized).toContain('"fallbackDefault": false');
  });

  it('retains the immutable former v2 input as historical provenance', () => {
    expect(manifestSnapshot.version).toBe(2);
    expect(Object.keys(manifestSnapshot.arrangements)).toEqual(['console', 'night', 'daylight']);
    expect(manifestSnapshot.arrangements.console.roles).toHaveLength(133);
  });
});
