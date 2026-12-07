import { describe, expect, it } from 'vitest';
import { NOT_USED, usageLines } from './media-removal';

describe('where deleted media is used, as the question says it', () => {
  it('says nothing for media nothing uses', () => {
    expect(usageLines(NOT_USED)).toEqual([]);
  });

  it('names what uses it, a few at most, for one item or several', () => {
    const usage = {
      ...NOT_USED,
      presentations: { names: ['Placeholder Katha'], count: 1 },
      playlists: { names: ['Sunday', 'Youth', 'Evening', 'Shibir', 'Bal'], count: 7 },
      music: { names: ['Before sabha'], count: 1 },
      themes: { names: ['Placeholder theme', 'Other theme'], count: 2 },
    };
    // Themes are gone from the window (Session 55): their backgrounds are said as the looks presentations are drawn
    // in; props and the idle rotation are no longer said at all.
    expect(usageLines(usage)).toEqual([
      'The slides of “Placeholder Katha”: nothing will show in its place.',
      'The playlists “Sunday”, “Youth”, “Evening”, “Shibir”, “Bal” and 2 more: taken out of them.',
      'The music “Before sabha”: taken out of it.',
      'The backgrounds of the looks “Placeholder theme” and “Other theme”: nothing will show there.',
    ]);
    expect(usageLines(usage, 3)[0]).toBe(
      'The slides of “Placeholder Katha”: nothing will show in their place.',
    );
  });

  it('names the wallpapers it is in (Session 55, Part 6): left out of them', () => {
    expect(usageLines({ ...NOT_USED, wallpapers: { names: ['Placeholder evening'], count: 1 } })).toEqual([
      'The wallpaper “Placeholder evening”: left out of it.',
    ]);
    expect(
      usageLines({ ...NOT_USED, wallpapers: { names: ['Placeholder one', 'Placeholder two'], count: 2 } }),
    ).toEqual(['The wallpapers “Placeholder one” and “Placeholder two”: left out of them.']);
  });

  it('names affected stage layouts and their safe background-colour fallback', () => {
    expect(usageLines({ ...NOT_USED, stageLayouts: { names: ['Placeholder stage'], count: 1 } })).toEqual([
      'The stage layout “Placeholder stage”: the background colour shows when the layout is next chosen.',
    ]);
  });
});
