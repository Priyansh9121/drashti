// Immutable A-H reference proof; runtime20 source equivalence is checked separately.
import { describe, expect, it } from 'vitest';
import { A_H_ARRANGEMENT_IDS as ARRANGEMENT_IDS } from '../arrangements/arrangements';
import { CORE_COMBINATIONS, combinationManifest } from '../combinations/combination-manifest';
import { coreSurfaceBasis } from './core-surface-basis';
import { SHARED_TOOL_PALETTE, selectSharedShade } from './shared-colour-palette';
import { contrastRatio } from '../../words/contrast';
import original from './core-surface-basis.v1.json';

function value(tokens: Readonly<Record<string, string>>, role: string, fallback?: string): string {
  const hex = tokens[role] ?? fallback;
  if (hex === undefined) throw new Error('Missing test input: ' + role);
  return hex;
}

describe('8.8 r2 derived-role fixes without a floor waiver', () => {
  it('preserves every approved table value outside the explicitly corrected roles and C-only surface tints', () => {
    for (const arrangement of ARRANGEMENT_IDS)
      for (const entry of original.sets) {
        const core = CORE_COMBINATIONS.find((item) => item.id === entry.id);
        if (!core) throw new Error('Unknown core reference.');
        const actual = coreSurfaceBasis(arrangement, core.id).tokens;
        const expected = {
          ...entry.tokens,
          ...(['night', 'mirror'].includes(arrangement) ? entry.bdLive : {}),
        };
        for (const [role, value] of Object.entries(expected)) {
          if (role.startsWith('--zone-side-') && !['studio', 'big-live'].includes(arrangement)) continue;
          if (
            (entry.id === 'ash' && role === '--zone-left-selected') ||
            (entry.id === 'plum' && role === '--zone-left-muted') ||
            (arrangement === 'daylight' &&
              ['--zone-left-surface', '--zone-middle-surface', '--zone-right-surface'].includes(role))
          )
            continue;
          expect(actual[role], `${arrangement}:${entry.id}:${role}`).toBe(value);
        }
      }
  });
  it('makes Ash selected rows support every actual unchanged shared tool shade at 3:1', () => {
    for (const arrangement of ARRANGEMENT_IDS) {
      const tokens = coreSurfaceBasis(arrangement, 'ash').tokens;
      for (const pair of Object.values(SHARED_TOOL_PALETTE)) {
        const shade = selectSharedShade(pair, value(tokens, '--zone-left-surface'));
        expect(contrastRatio(pair[shade], value(tokens, '--zone-left-selected'))).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it('keeps Plum muted words at 4.5 on the actual selected background', () => {
    for (const arrangement of ARRANGEMENT_IDS) {
      const tokens = coreSurfaceBasis(arrangement, 'plum').tokens;
      expect(
        contrastRatio(value(tokens, '--zone-left-muted'), value(tokens, '--zone-left-selected')),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('separates Wallpaper identity edges from the bottom-strip edge and checks both actual grounds', () => {
    for (const arrangement of ARRANGEMENT_IDS) {
      const manifest = combinationManifest(arrangement);
      expect(manifest.roles).toContain('--wallpaper-edge');
      expect(manifest.aaPairs.find((pair) => pair.id === 'wallpaper-edge')).toMatchObject({
        foreground: '--wallpaper-edge',
        floor: 3,
      });
      for (const core of CORE_COMBINATIONS) {
        const tokens = coreSurfaceBasis(arrangement, core.id).tokens;
        const ground = value(
          tokens,
          arrangement === 'mirror' ? '--zone-right-surface' : '--zone-left-surface',
        );
        expect(contrastRatio(value(tokens, '--wallpaper-edge'), ground)).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it('checks the derived LIVE fill and its words on the real preview and Wallpaper surfaces', () => {
    for (const arrangement of ARRANGEMENT_IDS)
      for (const core of CORE_COMBINATIONS) {
        const tokens = coreSurfaceBasis(arrangement, core.id).tokens;
        // The common constructor currently supplies these exact defaults when the approved table omits them.
        const fill = value(tokens, '--zone-right-live-label', '#d42a31');
        const words = value(tokens, '--zone-right-on-live-label', '#ffffff');
        expect(contrastRatio(fill, value(tokens, '--zone-right-surface'))).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(words, fill)).toBeGreaterThanOrEqual(4.5);
        const wallpaperFill = value(tokens, '--wallpaper-toggle-fill', '#d42a31');
        const wallpaperWords = value(tokens, '--wallpaper-on-toggle', '#ffffff');
        const wallpaperGround = value(
          tokens,
          arrangement === 'mirror' ? '--zone-right-surface' : '--zone-left-surface',
        );
        expect(contrastRatio(wallpaperFill, wallpaperGround)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(wallpaperWords, wallpaperFill)).toBeGreaterThanOrEqual(4.5);
      }
  });
});
