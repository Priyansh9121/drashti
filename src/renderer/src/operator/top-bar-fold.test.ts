import { describe, expect, it } from 'vitest';
import { TOP_BAR_CHIP, UNFOLD_MARGIN, topBarFolds } from './top-bar-fold';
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
