import { describe, expect, it } from 'vitest';
import {
  UNFOLD_MARGIN,
  topBarRoom,
  topBarSoundHidden,
  wordsBesideDay,
  wordedWidth,
  type TopBarMeasure,
} from './top-bar-fold';

describe('topBarRoom: the order the top bar gives way in (the lead’s ruling of 16 Dec 2026)', () => {
  /** The group as icons, 200 px of states; a 120 px line shortens to a 90 px floor. */
  const bar = (over: Partial<TopBarMeasure>): TopBarMeasure => ({
    words: false,
    has: 200,
    full: 200,
    floor: 170,
    badgeGives: 0,
    badgeIcon: false,
    wordsRoom: 500,
    ...over,
  });

  it('1. the group’s words go first: shown only where the whole line fits beside them', () => {
    expect(topBarRoom(bar({ has: 700 + UNFOLD_MARGIN }))).toEqual({
      words: true,
      badgeIcon: false,
    });
    expect(topBarRoom(bar({ has: 700 + UNFOLD_MARGIN - 1 }))).toEqual({
      words: false,
      badgeIcon: false,
    });
    // Shown, they stay to the last pixel; one short, they go.
    expect(topBarRoom(bar({ words: true, has: 700 }))).toEqual({ words: true, badgeIcon: false });
    expect(topBarRoom(bar({ words: true, has: 699 }))).toEqual({ words: false, badgeIcon: false });
  });

  it('2. a long line shortens next, down to the floor', () => {
    expect(topBarRoom(bar({ has: 171, full: 400 }))).toEqual({ words: false, badgeIcon: false });
    expect(topBarRoom(bar({ has: 170, full: 400 }))).toEqual({ words: false, badgeIcon: false });
  });

  it('shows no words where the bar has none to show (below 1440 px)', () => {
    expect(topBarRoom(bar({ has: 5000, wordsRoom: 0 }))).toEqual({
      words: false,
      badgeIcon: false,
    });
  });

  it('3. the network’s badge gives up its words after the line, and has them back with the margin', () => {
    // Its words take 120 px of the 170 px floor; as its icon and count the floor is 50 px.
    const badge = (over: Partial<TopBarMeasure>) => bar({ floor: 170, badgeGives: 120, ...over });
    expect(topBarRoom(badge({ has: 170 }))).toEqual({ words: false, badgeIcon: false });
    expect(topBarRoom(badge({ has: 169 }))).toEqual({ words: false, badgeIcon: true });
    expect(topBarRoom(badge({ has: 50 }))).toEqual({ words: false, badgeIcon: true });
    expect(topBarRoom(badge({ has: 49 }))).toEqual({ words: false, badgeIcon: true });
    // Its icon, its words back only with UNFOLD_MARGIN to spare.
    expect(topBarRoom(badge({ badgeIcon: true, has: 170 + UNFOLD_MARGIN - 1 })).badgeIcon).toBe(true);
    expect(topBarRoom(badge({ badgeIcon: true, has: 170 + UNFOLD_MARGIN })).badgeIcon).toBe(false);
  });

  it('the group’s words only with the badge’s words too, and no badge, no icon', () => {
    expect(topBarRoom(bar({ badgeGives: 120, has: 700 + UNFOLD_MARGIN }))).toEqual({
      words: true,
      badgeIcon: false,
    });
    expect(topBarRoom(bar({ has: 10 })).badgeIcon).toBe(false);
  });
});

describe('the words’ room, with Picture in Picture in the group or beside it (alpha.31, the owner’s walk)', () => {
  /** The bar's worded parts, each as wide as it is with its words or without. */
  const bar = (inGroup: boolean, words: boolean) => {
    const group = { parentElement: null, getBoundingClientRect: () => ({ width: words ? 789 : 405 }) };
    const pip = {
      parentElement: { closest: (what: string) => (inGroup && what === '[data-top-group]' ? group : null) },
      getBoundingClientRect: () => ({ width: words ? 152 : 32 }),
    };
    return {
      querySelectorAll: () => [group, pip],
    } as unknown as Pick<HTMLElement, 'querySelectorAll'>;
  };
  const room = (inGroup: boolean) => wordedWidth(bar(inGroup, true)) - wordedWidth(bar(inGroup, false));

  it('counts Picture in Picture once: with the group’s own width where it stands in it', () => {
    expect(room(true)).toBe(384);
    expect(room(false)).toBe(384 + 120);
  });

  it('has the words back beside “Cleared: …” at 1440 px, as Simple Mode is left', () => {
    // As the built app has them.
    const left: TopBarMeasure = {
      words: false,
      has: 808,
      full: 354,
      floor: 145,
      badgeGives: 0,
      badgeIcon: false,
      wordsRoom: room(true),
    };
    expect(topBarRoom(left)).toEqual({ words: true, badgeIcon: false });
  });
});

describe('the sound’s part beside the line gives way wholly (the lead’s ruling of 16 Dec 2026)', () => {
  /** The group as icons; the floor 170 px with the sound’s part, which gives 90 of it. */
  const bar = (over: Partial<TopBarMeasure>): TopBarMeasure => ({
    words: false,
    has: 200,
    full: 200,
    floor: 170,
    badgeGives: 0,
    badgeIcon: false,
    wordsRoom: 500,
    soundGives: 90,
    soundHidden: false,
    ...over,
  });
  const room = (m: TopBarMeasure) => ({
    ...topBarRoom(m),
    soundHidden: topBarSoundHidden(m),
  });

  it('is drawn as before where it fits beside the floor, and gives way where it does not', () => {
    expect(room(bar({ has: 170 }))).toEqual({ words: false, badgeIcon: false, soundHidden: false });
    expect(room(bar({ has: 169 }))).toEqual({ words: false, badgeIcon: false, soundHidden: true });
    expect(room(bar({ has: 80 }))).toEqual({ words: false, badgeIcon: false, soundHidden: true });
    expect(room(bar({ has: 79 }))).toEqual({ words: false, badgeIcon: false, soundHidden: true });
  });

  it('comes back only with UNFOLD_MARGIN to spare', () => {
    expect(room(bar({ soundHidden: true, has: 170 + UNFOLD_MARGIN - 1 })).soundHidden).toBe(true);
    expect(room(bar({ soundHidden: true, has: 170 + UNFOLD_MARGIN })).soundHidden).toBe(false);
  });

  it('gives way after the network badge’s words: the badge its icon first, the sound’s part next', () => {
    // The floor 170 px with the badge’s 40 px of words and the sound’s 50.
    const both = (over: Partial<TopBarMeasure>) => bar({ badgeGives: 40, soundGives: 50, ...over });
    expect(room(both({ has: 170 }))).toEqual({
      words: false,
      badgeIcon: false,
      soundHidden: false,
    });
    expect(room(both({ has: 169 }))).toEqual({ words: false, badgeIcon: true, soundHidden: false });
    expect(room(both({ has: 130 }))).toEqual({ words: false, badgeIcon: true, soundHidden: false });
    expect(room(both({ has: 129 }))).toEqual({ words: false, badgeIcon: true, soundHidden: true });
  });

  it('the group’s words never show with it given way', () => {
    // Shown words keep to the last pixel, but not past the sound’s part held back by its margin.
    expect(room(bar({ words: true, soundHidden: true, has: 175, full: 170, wordsRoom: 1 }))).toEqual({
      words: false,
      badgeIcon: false,
      soundHidden: true,
    });
  });

  it('with no sound up, nothing changes', () => {
    expect(topBarSoundHidden(bar({ soundGives: 0, has: 10 }))).toBe(false);
    expect(topBarRoom(bar({ soundGives: 0, has: 170 }))).toEqual({ words: false, badgeIcon: false });
  });
});

describe('wordsBesideDay: beside the open sun switch only what is live gives way first (the owner, 25 Dec 2026)', () => {
  it('keeps the words while what is live fits, whole or cut to its room', () => {
    // A short name whole; a long one down to its line's room; and not a point less.
    expect(wordsBesideDay(260, { full: 260, floor: 150, line: 300 })).toBe(true);
    expect(wordsBesideDay(259, { full: 260, floor: 150, line: 300 })).toBe(false);
    expect(wordsBesideDay(260, { full: 420, floor: 150, line: 260 })).toBe(true);
    expect(wordsBesideDay(259, { full: 420, floor: 150, line: 260 })).toBe(false);
  });

  it('with nothing live lets the line give all it can', () => {
    expect(wordsBesideDay(150, { full: 420, floor: 150, line: 0 })).toBe(true);
    expect(wordsBesideDay(149, { full: 420, floor: 150, line: 0 })).toBe(false);
  });
});
