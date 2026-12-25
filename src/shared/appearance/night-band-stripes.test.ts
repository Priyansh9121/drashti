// Immutable A-H reference proof; runtime20 source equivalence is checked separately.
import { describe, expect, it } from 'vitest';
import { A_H_ARRANGEMENT_IDS as ARRANGEMENT_IDS } from './arrangements/arrangements';
import {
  COMBINATION_TOOL_IDS,
  NIGHT_BAND_STRIPE_TOKENS,
  colourVar,
} from './combinations/combination-contract';
import {
  COMBINATION_MANIFEST_REVISION,
  CORE_COMBINATIONS,
  combinationManifest,
  serializeCombinationManifests,
} from './combinations/combination-manifest';
import { coreSurfaceBasis } from './colours/core-surface-basis';
import previous from './combinations/combination-manifest.v3.json';
import snapshot from './combinations/combination-manifest.v3-r11.json';
import stripeSnapshot from './combinations/combination-manifest.v3-r2.json';

const bindings = [
  { id: 'library', foreground: '--zone-left-library-stripe', background: '--zone-left-band' },
  { id: 'playlist', foreground: '--zone-left-playlist-stripe', background: '--zone-left-band' },
  { id: 'slides', foreground: '--zone-middle-stripe', background: '--zone-middle-band' },
  { id: 'live', foreground: '--zone-right-stripe', background: '--zone-right-band' },
  { id: 'open-tool', foreground: '--tool-messages-live', background: '--zone-right-band' },
  { id: 'sound', foreground: '--zone-desk-stripe', background: '--zone-desk-band' },
];

describe('Night six-stripe contract revision', () => {
  it('names Library and Playlist separately and preserves the other exact role families', () => {
    expect(NIGHT_BAND_STRIPE_TOKENS).toEqual({
      library: '--zone-left-library-stripe',
      playlist: '--zone-left-playlist-stripe',
      slides: '--zone-middle-stripe',
      live: '--zone-right-stripe',
      openTool: '--tool-messages-live',
      sound: '--zone-desk-stripe',
    });
    expect(new Set(Object.values(NIGHT_BAND_STRIPE_TOKENS)).size).toBe(6);
    expect(colourVar(NIGHT_BAND_STRIPE_TOKENS.library)).toBe('var(--zone-left-library-stripe)');
    expect(colourVar(NIGHT_BAND_STRIPE_TOKENS.playlist)).toBe('var(--zone-left-playlist-stripe)');
  });

  it('declares six one-to-one actual-band bindings with the same unrounded mark floor', () => {
    const m = combinationManifest('night');
    expect(m.bandStripes).toEqual(bindings);
    expect(m.roles).toHaveLength(144);
    expect(m.aaPairs).toHaveLength(141);
    for (const binding of bindings)
      expect(
        m.aaPairs.find(
          (pair) => pair.foreground === binding.foreground && pair.background === binding.background,
        ),
        binding.id,
      ).toMatchObject({ floor: 3, rule: 'R1' });
    expect(m.aaPairs.find((pair) => pair.id === 'left-stripe')).toMatchObject({
      foreground: '--zone-left-stripe',
      background: '--zone-left-band',
      floor: 3,
    });
  });

  it('keeps all dynamic open-tool hues checked on right.band and Sound on desk.band', () => {
    const m = combinationManifest('night');
    for (const id of COMBINATION_TOOL_IDS)
      expect(m.aaPairs.find((pair) => pair.id === `${id}-open-band`)).toMatchObject({
        foreground: `--tool-${id}-live`,
        background: '--zone-right-band',
        floor: 3,
      });
    expect(m.bandStripes.find((binding) => binding.id === 'sound')?.background).toBe('--zone-desk-band');
    for (const arrangement of ARRANGEMENT_IDS.filter((id) => id !== 'night')) {
      expect(combinationManifest(arrangement).bandStripes).toEqual([]);
      expect(combinationManifest(arrangement).roles).not.toContain('--zone-left-playlist-stripe');
    }
  });

  it('maps all ten published six-value rows exactly without reusing Library for Playlist', () => {
    for (const core of CORE_COMBINATIONS) {
      const basis = coreSurfaceBasis('night', core.id);
      const fields = {
        library: 'library',
        playlist: 'playlist',
        slides: 'slides',
        live: 'live',
        'open-tool': 'tool',
        sound: 'desk',
      };
      for (const binding of bindings)
        expect(basis.tokens[binding.foreground], `${core.id}:${binding.id}`).toBe(
          basis.stripes[fields[binding.id as keyof typeof fields]],
        );
      expect(basis.tokens['--zone-left-library-stripe']).not.toBe(
        basis.tokens['--zone-left-playlist-stripe'],
      );
    }
    expect(coreSurfaceBasis('night', 'white').tokens['--zone-left-library-stripe']).toBe('#005485');
    expect(coreSurfaceBasis('night', 'white').tokens['--zone-left-playlist-stripe']).toBe('#05433c');
    expect(coreSurfaceBasis('night', 'white').tokens['--tool-messages-live']).toBe('#17b6f4');
  });

  it('versions the additive role inventory without changing catalogue v3 or the old snapshot', () => {
    expect(COMBINATION_MANIFEST_REVISION).toBe(11);
    expect(stripeSnapshot.version).toBe(3);
    expect(stripeSnapshot.revision).toBe(2);
    expect(stripeSnapshot.arrangements.night.roles).toHaveLength(141);
    const data = JSON.parse(serializeCombinationManifests()) as typeof previous & { revision: number };
    expect(data.version).toBe(3);
    expect(data.revision).toBe(11);
    expect(data.metadata.catalogueVersion).toBe(3);
    expect(previous.arrangements.night.roles).toHaveLength(139);
    expect(serializeCombinationManifests()).toBe(`${JSON.stringify(snapshot, null, 2)}\n`);
  });
});
