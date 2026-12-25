// Immutable A-H reference proof; runtime20 source equivalence is checked separately.
import { describe, expect, it } from 'vitest';
import { A_H_ARRANGEMENT_IDS as ARRANGEMENT_IDS, type ArrangementId } from '../arrangements/arrangements';
import { CORE_COMBINATIONS, combinationManifest } from '../combinations/combination-manifest';
import {
  coreSurfaceBasis,
  CORE_SURFACE_BASIS_SOURCE,
  CORE_SURFACE_BASIS_VERSION,
  type CoreCombinationId,
} from './core-surface-basis';
import { generateTokenCatalogue } from '../arrangements/layout-token-generator';

describe('exact unpromoted section-8.8 surface basis', () => {
  it('records the exact consumed section without choosing promotion flags or a family', () => {
    expect(CORE_SURFACE_BASIS_VERSION).toBe(1);
    expect(CORE_SURFACE_BASIS_SOURCE).toMatchObject({ spec: 'BUILD-SPEC v2', section: '8.8' });
    expect(CORE_SURFACE_BASIS_SOURCE.sha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(CORE_SURFACE_BASIS_SOURCE.sectionSha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(coreSurfaceBasis('console', 'black')).not.toHaveProperty('default');
    expect(coreSurfaceBasis('console', 'black')).not.toHaveProperty('family');
  });

  it('preserves the exact ten identities and all supplied opaque role values in every arrangement', () => {
    for (const arrangement of ARRANGEMENT_IDS)
      for (const core of CORE_COMBINATIONS) {
        const basis = coreSurfaceBasis(arrangement, core.id);
        expect(basis.name).toBe(core.name);
        expect(Object.keys(basis.tokens).length).toBeGreaterThan(20);
        for (const [role, value] of Object.entries(basis.tokens)) {
          expect(combinationManifest(arrangement).roles, role).toContain(role);
          expect(value).toMatch(/^#[0-9a-fA-F]{6}$/u);
        }
      }
    expect(coreSurfaceBasis('console', 'black').tokens['--zone-top-surface']).toBe('#000000');
    expect(coreSurfaceBasis('console', 'white').tokens['--zone-left-surface']).toBe('#f8fbf9');
    expect(coreSurfaceBasis('console', 'rich-gold').tokens['--zone-top-text']).toBe('#e9c46a');
    expect(coreSurfaceBasis('console', 'rich-gold').tokens['--zone-left-selected-edge']).toBe('#d9ad45');
  });

  it('applies B/D LIVE and the approved C tint override while preserving published White divider values', () => {
    for (const arrangement of ARRANGEMENT_IDS) {
      const black = coreSurfaceBasis(arrangement, 'black').tokens;
      expect(black['--zone-right-surface']).toBe(
        arrangement === 'night' || arrangement === 'mirror'
          ? '#313332'
          : arrangement === 'daylight'
            ? '#000900'
            : '#000000',
      );
      expect(black['--zone-right-band']).toBe(
        arrangement === 'night' || arrangement === 'mirror' ? '#464948' : '#373737',
      );
      const white = coreSurfaceBasis(arrangement, 'white').tokens;
      expect(white['--zone-top-line']).toBe('#040404');
      expect(white['--zone-bar-line']).toBe('#040404');
    }
    expect(coreSurfaceBasis('night', 'teal').tokens['--zone-right-surface']).toBe('#114143');
    expect(coreSurfaceBasis('mirror', 'rich-gold').tokens['--zone-right-surface']).toBe('#322600');
    expect(coreSurfaceBasis('console', 'rich-gold').tokens['--zone-right-surface']).toBe('#15110f');
  });

  it('preserves six B stripe references and fills only the four sanctioned stripe role names', () => {
    const b = coreSurfaceBasis('night', 'white');
    expect(b.stripes).toEqual({
      library: '#005485',
      playlist: '#05433c',
      slides: '#14171c',
      live: '#ff5c5c',
      tool: '#17b6f4',
      desk: '#d095f6',
    });
    expect(b.tokens['--zone-left-stripe']).toBe('#005485');
    expect(b.tokens['--zone-middle-stripe']).toBe('#14171c');
    expect(b.tokens['--zone-right-stripe']).toBe('#ff5c5c');
    expect(b.tokens['--zone-desk-stripe']).toBe('#d095f6');
    expect(coreSurfaceBasis('console', 'white').tokens).not.toHaveProperty('--zone-left-stripe');
  });

  it('requires side values only for F/G and exposes every incomplete role instead of inventing hex', () => {
    for (const arrangement of ARRANGEMENT_IDS) {
      const basis = coreSurfaceBasis(arrangement, 'black');
      expect(basis.complete).toBe(false);
      expect(basis.missingRoles).toEqual(
        combinationManifest(arrangement).roles.filter((role) => !Object.hasOwn(basis.tokens, role)),
      );
      expect(basis.missingRoles.length).toBeGreaterThan(0);
      expect(Object.hasOwn(basis.tokens, '--zone-side-surface')).toBe(
        arrangement === 'studio' || arrangement === 'big-live',
      );
      expect(() => generateTokenCatalogue(combinationManifest(arrangement), [basis])).toThrow(
        /missing roles/u,
      );
    }
    const h = coreSurfaceBasis('cue-list', 'white');
    for (const role of ['--zone-middle-row-alt', '--zone-middle-live-row', '--zone-middle-next-row'])
      expect(h.missingRoles).toContain(role);
  });

  it('rejects invalid arrangement/core identities and returns independent immutable copies', () => {
    expect(() => coreSurfaceBasis('night-studio' as ArrangementId, 'black')).toThrow();
    expect(() => coreSurfaceBasis('console', 'gold' as CoreCombinationId)).toThrow();
    const first = coreSurfaceBasis('night', 'black');
    const second = coreSurfaceBasis('night', 'black');
    expect(first.tokens).not.toBe(second.tokens);
    expect(Object.isFrozen(first.tokens)).toBe(true);
    expect(Object.isFrozen(first)).toBe(true);
  });
});
