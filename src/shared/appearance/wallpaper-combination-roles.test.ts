// Immutable A-H reference proof; runtime20 source equivalence is checked separately.
import { describe, expect, it } from 'vitest';
import { A_H_ARRANGEMENT_IDS as ARRANGEMENT_IDS } from './arrangements/arrangements';
import { WALLPAPER_COLOUR_TOKENS, colourVar } from './combinations/combination-contract';
import { combinationManifest } from './combinations/combination-manifest';

describe('approved section-1b Wallpaper picker actual-ground contract', () => {
  it('adds both exact inherited names without a fallback colour', () => {
    expect(WALLPAPER_COLOUR_TOKENS).toEqual({
      edge: '--wallpaper-edge',
      toggleFill: '--wallpaper-toggle-fill',
      onToggle: '--wallpaper-on-toggle',
      chosenEdge: '--wallpaper-chosen-edge',
      onChosen: '--wallpaper-on-chosen',
    });
    expect(colourVar(WALLPAPER_COLOUR_TOKENS.chosenEdge)).toBe('var(--wallpaper-chosen-edge)');
    expect(colourVar(WALLPAPER_COLOUR_TOKENS.onChosen)).toBe('var(--wallpaper-on-chosen)');
  });

  it('requires both picker roles and measures chosen frame/fill on its actual column', () => {
    for (const id of ARRANGEMENT_IDS) {
      const manifest = combinationManifest(id);
      expect(manifest.roles, id).toContain('--wallpaper-chosen-edge');
      expect(manifest.roles, id).toContain('--wallpaper-on-chosen');
      expect(
        manifest.aaPairs.find((pair) => pair.id === 'wallpaper-chosen-frame'),
        id,
      ).toMatchObject({
        foreground: '--wallpaper-chosen-edge',
        background: id === 'mirror' ? '--zone-right-surface' : '--zone-left-surface',
        floor: 3,
      });
      expect(
        manifest.aaPairs.find((pair) => pair.id === 'wallpaper-chosen-words'),
        id,
      ).toMatchObject({
        foreground: '--wallpaper-on-chosen',
        background: '--wallpaper-chosen-edge',
        floor: 4.5,
      });
    }
  });

  it('also measures the red F12 on-state against that column rather than assuming LIVE ground', () => {
    for (const id of ARRANGEMENT_IDS) {
      const pairs = combinationManifest(id).aaPairs;
      expect(
        pairs.find((pair) => pair.id === 'wallpaper-on-toggle'),
        id,
      ).toMatchObject({
        foreground: '--wallpaper-toggle-fill',
        background: id === 'mirror' ? '--zone-right-surface' : '--zone-left-surface',
        floor: 3,
      });
      expect(
        pairs.find((pair) => pair.id === 'wallpaper-on-toggle-words'),
        id,
      ).toMatchObject({
        foreground: '--wallpaper-on-toggle',
        background: '--wallpaper-toggle-fill',
        floor: 4.5,
      });
    }
  });
});
