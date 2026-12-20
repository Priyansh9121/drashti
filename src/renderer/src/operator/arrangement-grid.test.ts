import { describe, expect, it } from 'vitest';
import { arrangementChoices, arrangementGrid } from './arrangement-grid';

const approved = [
  {
    id: 'console',
    narrow: [232, '1fr', 304, 72],
    wide: [280, '1fr', 372, 84],
    tools: 'rail',
    slides: 'cards',
    areas: ['top top top top', 'left middle right rail', 'wall middle right rail', 'bar bar bar bar'],
  },
  {
    id: 'night',
    narrow: [224, '1fr', 300, 58],
    wide: [258, '1fr', 340, 58],
    tools: 'rail',
    slides: 'cards',
    areas: ['top top top top', 'left middle right rail', 'wall middle right rail', 'bar bar bar bar'],
  },
  {
    id: 'daylight',
    narrow: [224, '1fr', 300],
    wide: [258, '1fr', 340],
    tools: 'grid',
    slides: 'cards',
    areas: ['top top top', 'left middle right', 'wall middle right', 'bar bar bar'],
  },
  {
    id: 'mirror',
    narrow: [300, '1fr', 224],
    wide: [340, '1fr', 258],
    tools: 'topbar',
    slides: 'cards',
    areas: ['top top top', 'right middle left', 'wall middle left', 'bar bar bar'],
  },
  {
    id: 'slides-first',
    narrow: [190, '1fr', 258],
    wide: [226, '1fr', 270],
    tools: 'topbar',
    slides: 'cards',
    areas: ['top top top', 'left middle right', 'wall middle right', 'bar bar bar'],
  },
  {
    id: 'studio',
    narrow: [206, '1fr', 250, 58],
    wide: [236, '1fr', 290, 58],
    // The main lead confirms section2/tokens/approved photo: Studio keeps the far-right rail, with PiP on top.
    tools: 'rail',
    slides: 'cards',
    areas: [
      'top top top top',
      'left studio side rail',
      'left middle side rail',
      'wall middle side rail',
      'bar bar bar bar',
    ],
  },
  {
    id: 'big-live',
    narrow: [206, '1fr', 260],
    wide: [236, '1fr', 300],
    tools: 'topbar',
    slides: 'filmstrip',
    areas: ['top top top', 'left big side', 'left middle side', 'wall middle side', 'bar bar bar'],
  },
  {
    id: 'cue-list',
    narrow: [236, '1fr', 300],
    wide: [270, '1fr', 340],
    tools: 'topbar',
    slides: 'cues',
    areas: ['top top top', 'left middle right', 'wall middle right', 'bar bar bar'],
  },
] as const;

describe('approved eight operator arrangements, separate from type/density', () => {
  for (const fixture of approved) {
    it(`${fixture.id}: reproduces both approved width endpoints and the grid topology`, () => {
      const narrow = arrangementGrid(fixture.id, 1024);
      const wide = arrangementGrid(fixture.id, 1280);
      expect(narrow.columns).toEqual(fixture.narrow);
      expect(wide.columns).toEqual(fixture.wide);
      expect(narrow.areas).toEqual(fixture.areas);
      expect(wide.areas).toEqual(fixture.areas);
      expect(narrow.tools).toBe(fixture.tools);
      expect(narrow.slides).toBe(fixture.slides);
      // Latest main-lead Header-fit ruling supersedes the earlier 44/54/58px spec variation.
      expect(narrow.topHeight).toBe(fixture.id === 'console' ? 56 : 54);
      expect(wide.topHeight).toBe(fixture.id === 'console' ? 56 : 54);
      expect(narrow.wallHeight).toBe(fixture.id === 'console' ? 48 : 36);
      expect(narrow.barHeight).toBe(fixture.id === 'console' ? 54 : 42);
    });

    it(`${fixture.id}: interpolates halfway without moving Wallpaper out of the first column`, () => {
      const middle = arrangementGrid(fixture.id, 1152);
      const expected = fixture.narrow.map((v, at) => {
        const end = fixture.wide[at];
        return typeof v === 'number' && typeof end === 'number' ? (v + end) / 2 : '1fr';
      });
      expect(middle.columns).toEqual(expected);
      expect(middle.firstColumn).toBe(expected[0]);
      expect(middle.wallZone).toBe(fixture.id === 'mirror' ? 'right' : 'left');
      // There is positive slide room at the required fit width; no fixed columns consume the whole window.
      const fixed = fixture.narrow.reduce<number>((sum, v) => sum + (typeof v === 'number' ? v : 0), 0);
      expect(1024 - fixed).toBeGreaterThan(0);
    });
  }

  it('keeps the mirrored Library/Sabha list width distinct from the physical first-column width', () => {
    const grid = arrangementGrid('mirror', 1024);
    expect(grid.firstColumn).toBe(300);
    expect(grid.listColumn).toBe(224);
    expect(grid.liveArea).toBe('right');
  });

  it('uses separate central LIVE and side tool/desk hosts only in Studio and Big LIVE', () => {
    expect(arrangementGrid('studio', 1024).liveArea).toBe('studio');
    expect(arrangementGrid('big-live', 1024).liveArea).toBe('big');
    for (const id of ['console', 'night', 'daylight', 'mirror', 'slides-first', 'cue-list'] as const)
      expect(arrangementGrid(id, 1024).liveArea).toBe('right');
  });

  it('keeps the approved endpoints outside the interpolation range and never emits nonfinite lengths', () => {
    for (const fixture of approved) {
      expect(arrangementGrid(fixture.id, 960).columns).toEqual(fixture.narrow);
      expect(arrangementGrid(fixture.id, 1600).columns).toEqual(fixture.wide);
      expect(arrangementGrid(fixture.id, Number.NaN).columns).toEqual(fixture.narrow);
    }
  });

  it('leaves at least the required whole-column Sabha flow room at the smallest approved viewport', () => {
    for (const fixture of approved) {
      const grid = arrangementGrid(fixture.id, 1024);
      const room =
        (fixture.id === 'console' ? 700 : 645) -
        grid.topHeight -
        grid.barHeight -
        (fixture.id === 'mirror' ? 0 : grid.wallHeight);
      expect(grid.topHeight).toBe(fixture.id === 'console' ? 56 : 54);
      expect(grid.wallHeight).toBe(fixture.id === 'console' ? 48 : 36);
      expect(grid.barHeight).toBe(fixture.id === 'console' ? 54 : 42);
      expect(room, fixture.id).toBeGreaterThanOrEqual(513);
    }
  });

  it('publishes all twenty choices in approved order, retaining A–H without colour or density choices', () => {
    const choices = arrangementChoices();
    expect(choices.map((choice) => choice.id)).toEqual([
      ...approved.map((fixture) => fixture.id),
      'companion-desk',
      'reading-desk',
      'media-workbench',
      'laptop-deck',
      'lyrics-desk',
      'video-watch',
      'stage-cues',
      'room-to-read',
      'cross-desk',
      'inner-spine',
      'broadcast-bridge',
      'paired-bays',
    ]);
    expect(choices.map((choice) => choice.name)).toEqual([
      'Console',
      'Night studio',
      'Daylight bands',
      'Mirror',
      'Slides first',
      'Studio',
      'Big LIVE',
      'Cue list',
      'Companion desk',
      'Reading desk',
      'Media workbench',
      'Laptop deck',
      'Lyrics desk',
      'Video watch',
      'Stage cues',
      'Room to read',
      'Cross desk',
      'Inner spine',
      'Broadcast bridge',
      'Paired bays',
    ]);
    expect(new Set(choices.map((choice) => choice.letter)).size).toBe(20);
  });

  it('publishes the approved compact and large program maxima independently of palette values', () => {
    expect(arrangementGrid('slides-first', 1024).previewMax).toBe(238);
    expect(arrangementGrid('slides-first', 1280).previewMax).toBe(250);
    expect(arrangementGrid('big-live', 1024).previewMax).toBe(470);
    expect(arrangementGrid('big-live', 1280).previewMax).toBe(600);
  });
});
