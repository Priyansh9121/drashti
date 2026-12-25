import { describe, expect, it } from 'vitest';
import {
  TOP_BAR_CHIP,
  LINE_GIVES,
  topBarDayRound,
  UNFOLD_MARGIN,
  widestCounts,
  topBarFolds,
  topBarRoom,
  topBarSoundHidden,
  wordedWidth,
  type TopBarMeasure,
} from './top-bar-fold';
import { toolRailPartition } from './tool-rail-layout';
import type { ToolId } from './tool-dock-state';

/*
 * The top bar folds its tools into More as the live status beside them needs the room (the lead's ruling of 16 Dec
 * 2026): the fewest that leave the status whole, from the last tool, never one alone (More would take its chip's place
 * and free nothing), and a folded tool back only with UNFOLD_MARGIN to spare.
 */

const TEN: readonly ToolId[] = [
  'audio',
  'stage',
  'messages',
  'chat',
  'timers',
  'lower-thirds',
  'video-inputs',
  'qr-code',
  'midi',
  'osc',
];
const chip = TOP_BAR_CHIP;

describe('topBarFolds: how many of the top bar’s tools fold into More', () => {
  it('folds none while the states fit', () => {
    expect(topBarFolds(10, 0, 0)).toBe(0);
    expect(topBarFolds(10, 0, -200)).toBe(0);
  });

  it('never folds one alone: one pixel short folds two, which frees a chip', () => {
    expect(topBarFolds(10, 0, 1)).toBe(2);
    expect(topBarFolds(10, 0, chip)).toBe(2);
    expect(topBarFolds(10, 0, chip + 1)).toBe(3);
    expect(topBarFolds(10, 0, 4 * chip)).toBe(5);
  });

  it('folds more from where it is, as the states need more', () => {
    expect(topBarFolds(10, 3, 1)).toBe(4);
    expect(topBarFolds(10, 3, chip + 1)).toBe(5);
    expect(topBarFolds(10, 3, 0)).toBe(3);
  });

  it('brings tools back only with a chip and the margin to spare', () => {
    expect(topBarFolds(10, 4, -chip)).toBe(4);
    expect(topBarFolds(10, 4, -(chip + UNFOLD_MARGIN - 1))).toBe(4);
    expect(topBarFolds(10, 4, -(chip + UNFOLD_MARGIN))).toBe(3);
    expect(topBarFolds(10, 4, -(2 * chip + UNFOLD_MARGIN))).toBe(2);
    // From two, back to none: More goes too, so a chip and the margin bring both back.
    expect(topBarFolds(10, 2, -(chip + UNFOLD_MARGIN - 1))).toBe(2);
    expect(topBarFolds(10, 2, -(chip + UNFOLD_MARGIN))).toBe(0);
    expect(topBarFolds(10, 4, -1000)).toBe(0);
  });

  it('folds every tool where even that leaves the states short, More alone in the toolbar', () => {
    expect(topBarFolds(10, 0, 9 * chip)).toBe(10);
    expect(topBarFolds(10, 0, 20 * chip)).toBe(10);
    expect(topBarFolds(0, 0, 100)).toBe(0);
  });

  it('measures by the chip it is given', () => {
    expect(topBarFolds(10, 0, 50, 48)).toBe(3);
    expect(topBarFolds(10, 0, 48, 48)).toBe(2);
  });
});

describe('toolRailPartition with a measured fold', () => {
  it('folds the last tools in the top bar, keeping the order', () => {
    expect(toolRailPartition(TEN, 'topbar', false, 4)).toEqual({
      visible: TEN.slice(0, 6),
      overflow: ['video-inputs', 'qr-code', 'midi', 'osc'],
    });
    expect(toolRailPartition(TEN, 'topbar', true, 0)).toEqual({ visible: TEN, overflow: [] });
    expect(toolRailPartition(TEN, 'topbar', false, 99)).toEqual({ visible: [], overflow: TEN });
  });

  it('keeps the fixed fold until measured, and outside the top bar', () => {
    expect(toolRailPartition(TEN, 'topbar', true).overflow).toEqual(['qr-code', 'midi', 'osc']);
    expect(toolRailPartition(TEN, 'grid', true, 4)).toEqual({ visible: TEN, overflow: [] });
  });
});

describe('topBarRoom: the order the top bar gives way in (the lead’s ruling of 16 Dec 2026)', () => {
  /** Ten tools, none folded, the group as icons, 200 px of states; a 120 px line shortens to a 90 px floor. */
  const bar = (over: Partial<TopBarMeasure>): TopBarMeasure => ({
    count: 10,
    folded: 0,
    words: false,
    chip: TOP_BAR_CHIP,
    has: 200,
    full: 200,
    floor: 170,
    badgeGives: 0,
    badgeIcon: false,
    wordsRoom: 500,
    ...over,
  });

  it('1. the group’s words go first: shown only where every tool and the whole line fit beside them', () => {
    expect(topBarRoom(bar({ has: 700 + UNFOLD_MARGIN }))).toEqual({
      folds: 0,
      words: true,
      badgeIcon: false,
    });
    expect(topBarRoom(bar({ has: 700 + UNFOLD_MARGIN - 1 }))).toEqual({
      folds: 0,
      words: false,
      badgeIcon: false,
    });
    // Shown, they stay to the last pixel; one short, they go, and no tool folds for them.
    expect(topBarRoom(bar({ words: true, has: 700 }))).toEqual({ folds: 0, words: true, badgeIcon: false });
    expect(topBarRoom(bar({ words: true, has: 699 }))).toEqual({ folds: 0, words: false, badgeIcon: false });
  });

  it('1b. with the tools at the side a long line gives a little of its end first, and nothing but its own room', () => {
    const side = (over: Partial<TopBarMeasure>) => topBarRoom(bar({ count: 0, full: 400, ...over })).words;
    expect(side({ words: true, has: 900 - LINE_GIVES })).toBe(true);
    expect(side({ words: true, has: 899 - LINE_GIVES })).toBe(false);
    expect(side({ has: 900 - LINE_GIVES + UNFOLD_MARGIN })).toBe(true);
    expect(side({ has: 899 - LINE_GIVES + UNFOLD_MARGIN })).toBe(false);
    // Never below the floor, and nothing where nothing long is up.
    expect(side({ words: true, has: 899, floor: 400 })).toBe(false);
    expect(side({ words: true, has: 889, floor: 390 })).toBe(false);
  });

  it('1c. with nothing live the line gives all it can before the words, down to the floor', () => {
    const past = (over: Partial<TopBarMeasure>) =>
      topBarRoom(bar({ count: 0, full: 400, past: true, words: true, ...over })).words;
    expect(past({ has: 670 })).toBe(true);
    expect(past({ has: 669 })).toBe(false);
  });

  it('2. a long line shortens next, down to the floor, before any tool folds', () => {
    expect(topBarRoom(bar({ has: 171, full: 400 }))).toEqual({ folds: 0, words: false, badgeIcon: false });
    expect(topBarRoom(bar({ has: 170, full: 400 }))).toEqual({ folds: 0, words: false, badgeIcon: false });
  });

  it('3. only then do tools fold, by the floor alone, never by the line’s whole length', () => {
    expect(topBarRoom(bar({ has: 169, full: 400 }))).toEqual({ folds: 2, words: false, badgeIcon: false });
    expect(topBarRoom(bar({ has: 169, full: 9999 }))).toEqual({ folds: 2, words: false, badgeIcon: false });
    // With tools folded the words stay icons, however wide the folded room would be.
    expect(topBarRoom(bar({ folded: 2, has: 100 }))).toEqual({ folds: 4, words: false, badgeIcon: false });
    expect(topBarRoom(bar({ folded: 4, has: 100 + 3 * TOP_BAR_CHIP, floor: 400 })).words).toBe(false);
  });

  it('shows no words where the bar has none to show (below 1440 px, or the rail and grid)', () => {
    expect(topBarRoom(bar({ has: 5000, wordsRoom: 0 }))).toEqual({
      folds: 0,
      words: false,
      badgeIcon: false,
    });
  });

  it('the line going live or off moves no chip while the floor fits', () => {
    for (const full of [120, 400, 2000]) expect(topBarRoom(bar({ has: 180, full })).folds).toBe(0);
  });

  it('3. the network’s badge gives up its words after the line, before any tool folds, and has them back with the margin', () => {
    // Its words take 120 px of the 170 px floor; as its icon and count the floor is 50 px.
    const badge = (over: Partial<TopBarMeasure>) => bar({ floor: 170, badgeGives: 120, ...over });
    expect(topBarRoom(badge({ has: 170 }))).toEqual({ folds: 0, words: false, badgeIcon: false });
    expect(topBarRoom(badge({ has: 169 }))).toEqual({ folds: 0, words: false, badgeIcon: true });
    expect(topBarRoom(badge({ has: 50 }))).toEqual({ folds: 0, words: false, badgeIcon: true });
    // Only below its icon's floor do tools fold, and then it stays its icon.
    expect(topBarRoom(badge({ has: 49 }))).toEqual({ folds: 2, words: false, badgeIcon: true });
    // Its icon, its words back only with UNFOLD_MARGIN to spare.
    expect(topBarRoom(badge({ badgeIcon: true, has: 170 + UNFOLD_MARGIN - 1 })).badgeIcon).toBe(true);
    expect(topBarRoom(badge({ badgeIcon: true, has: 170 + UNFOLD_MARGIN })).badgeIcon).toBe(false);
    // Folded tools come back for the room its words give before its words do.
    expect(topBarRoom(badge({ folded: 2, badgeIcon: true, has: 50 - 60 + 120 + UNFOLD_MARGIN }))).toEqual({
      folds: 0,
      words: false,
      badgeIcon: true,
    });
  });

  it('the group’s words only with the badge’s words too, and no badge, no icon', () => {
    expect(topBarRoom(bar({ badgeGives: 120, has: 700 + UNFOLD_MARGIN }))).toEqual({
      folds: 0,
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
    // As the built app has them, the tools on their rail: none to fold here.
    const left: TopBarMeasure = {
      count: 0,
      folded: 0,
      words: false,
      chip,
      has: 808,
      full: 354,
      floor: 145,
      badgeGives: 0,
      badgeIcon: false,
      wordsRoom: room(true),
    };
    expect(topBarRoom(left)).toEqual({ folds: 0, words: true, badgeIcon: false });
  });
});

describe('the sound’s part beside the line gives way wholly before any tool folds (the lead’s ruling of 16 Dec 2026)', () => {
  /** Ten tools, none folded, the group as icons; the floor 170 px with the sound’s part, which gives 90 of it. */
  const bar = (over: Partial<TopBarMeasure>): TopBarMeasure => ({
    count: 10,
    folded: 0,
    words: false,
    chip: TOP_BAR_CHIP,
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
    soundHidden: topBarSoundHidden(m, topBarRoom(m).folds),
  });

  it('is drawn as before where it fits beside the floor, and gives way, no tool folding, where it does not', () => {
    expect(room(bar({ has: 170 }))).toEqual({ folds: 0, words: false, badgeIcon: false, soundHidden: false });
    expect(room(bar({ has: 169 }))).toEqual({ folds: 0, words: false, badgeIcon: false, soundHidden: true });
    expect(room(bar({ has: 80 }))).toEqual({ folds: 0, words: false, badgeIcon: false, soundHidden: true });
    // Only below the floor without it do tools fold, and then it stays given way.
    expect(room(bar({ has: 79 }))).toEqual({ folds: 2, words: false, badgeIcon: false, soundHidden: true });
  });

  it('the audio going live moves no chip: four folded at CI’s 1024 px stay four, the sound’s part given way', () => {
    // At rest: the floor 138 px in 174 px of states, four tools folded; the audio up adds 87 px of floor.
    const atRest = bar({ folded: 4, has: 174, full: 174, floor: 138, soundGives: 0 });
    expect(room(atRest)).toEqual({ folds: 4, words: false, badgeIcon: false, soundHidden: false });
    const audioUp = bar({ folded: 4, has: 174, full: 300, floor: 138 + 87, soundGives: 87 });
    expect(room(audioUp)).toEqual({ folds: 4, words: false, badgeIcon: false, soundHidden: true });
    // Without its giving way, the same floor folds a tool more (as top-bar-still:60 found at 1024 px).
    expect(topBarRoom({ ...audioUp, soundGives: 0 }).folds).toBeGreaterThan(4);
  });

  it('is never drawn with a tool folded, however much room the folded tools leave', () => {
    expect(topBarSoundHidden(bar({ folded: 2, has: 5000 }), 2)).toBe(true);
    expect(topBarSoundHidden(bar({ has: 5000 }), 0)).toBe(false);
  });

  it('comes back only with UNFOLD_MARGIN to spare', () => {
    expect(room(bar({ soundHidden: true, has: 170 + UNFOLD_MARGIN - 1 })).soundHidden).toBe(true);
    expect(room(bar({ soundHidden: true, has: 170 + UNFOLD_MARGIN })).soundHidden).toBe(false);
  });

  it('gives way after the network badge’s words: the badge its icon first, the sound’s part next', () => {
    // The floor 170 px with the badge’s 40 px of words and the sound’s 50.
    const both = (over: Partial<TopBarMeasure>) => bar({ badgeGives: 40, soundGives: 50, ...over });
    expect(room(both({ has: 170 }))).toEqual({
      folds: 0,
      words: false,
      badgeIcon: false,
      soundHidden: false,
    });
    expect(room(both({ has: 169 }))).toEqual({ folds: 0, words: false, badgeIcon: true, soundHidden: false });
    expect(room(both({ has: 130 }))).toEqual({ folds: 0, words: false, badgeIcon: true, soundHidden: false });
    expect(room(both({ has: 129 }))).toEqual({ folds: 0, words: false, badgeIcon: true, soundHidden: true });
    expect(room(both({ has: 79 }))).toEqual({ folds: 2, words: false, badgeIcon: true, soundHidden: true });
  });

  it('the group’s words never show with it given way', () => {
    // Shown words keep to the last pixel, but not past the sound’s part held back by its margin.
    expect(room(bar({ words: true, soundHidden: true, has: 175, full: 170, wordsRoom: 1 }))).toEqual({
      folds: 0,
      words: false,
      badgeIcon: false,
      soundHidden: true,
    });
  });

  it('with no sound up, nothing changes', () => {
    expect(topBarSoundHidden(bar({ soundGives: 0, has: 10 }), 3)).toBe(false);
    // The floor as before: a pixel short of it folds two, as topBarRoom always has.
    expect(topBarRoom(bar({ soundGives: 0, has: 169 }))).toEqual({
      folds: 2,
      words: false,
      badgeIcon: false,
    });
    expect(topBarRoom(bar({ soundGives: 0, has: 170 }))).toEqual({
      folds: 0,
      words: false,
      badgeIcon: false,
    });
  });
});

describe('topBarDayRound: the time of day gives way first (the lead, 25 Dec 2026)', () => {
  /** 310 px of states beside the pill and the words, as at 1440 px. */
  const at = (full: number) => ({ has: 810, wordsRoom: 500, full });

  it('is a round key where what is live does not fit whole beside the pill and the words', () => {
    expect(topBarDayRound(at(310), true, false)).toBe(false);
    expect(topBarDayRound(at(311), true, false)).toBe(true);
  });

  it('having given way stays so for whatever is live next, and is the pill again with nothing live', () => {
    expect(topBarDayRound(at(200), true, true)).toBe(true);
    expect(topBarDayRound(at(200), false, true)).toBe(false);
    expect(topBarDayRound(at(900), false, false)).toBe(false);
  });

  it('takes a line’s counts at their widest, so no slide tips it', () => {
    expect(widestCounts('Specimen_Demo_Paper 2 · slide 9 of 12')).toBe(
      'Specimen_Demo_Paper 2 · slide 00 of 12',
    );
    expect(widestCounts('Specimen_Demo_Paper 2 · slide 10 of 12')).toBe(
      'Specimen_Demo_Paper 2 · slide 00 of 12',
    );
    expect(widestCounts('Nothing live')).toBe('Nothing live');
  });
});
