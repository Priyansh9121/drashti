import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PipLayer, PipPlace } from '../../../../shared/engine/state';
import { holdClock, pauseClock, setClockOffset } from '../timer/clock';
import { pipRunAt } from './pip';
import { pipHolder } from './PipLayerView';

/*
 * pip10 (alpha.27, the owner's review item 3): a screen's hold of a swap for its new pictures, as the box and the main
 * picture's dissolve read it (render/pip-box/PipLayerView.tsx pipHolder over render/pip-box/pip.ts pipHoldNext).
 */

const HD = { width: 1920, height: 1080 };
const PLACE: PipPlace = {
  corner: 'bottom-right',
  x: 0,
  y: 0,
  size: 'medium',
  border: true,
  rounded: true,
  motion: 'fade',
};
// Swapped at 30 000 (Calm: 500 ms, its middle at 30 250), a video in the box.
const layer: PipLayer = {
  source: { kind: 'media', mediaId: 'm1', media: 'video' },
  place: PLACE,
  swapped: true,
  shownAt: 10_000,
  changed: { at: 30_000, place: PLACE, swapped: false },
};

describe('a screen’s hold of a swap for its new pictures (pip10)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    holdClock(null);
    pauseClock(null);
    setClockOffset(0);
    vi.useRealTimers();
  });

  /** A frame of the box at the engine's time `t`, its new pictures drawn or not. */
  const frameAt = (holder: ReturnType<typeof pipHolder>, t: number, ready: boolean) => {
    vi.setSystemTime(t);
    holder.frame(pipRunAt(layer, null, 'calm', holder.now(layer), HD), () => ready);
  };

  it('holds the box and the main picture together just before the middle, until its pictures are drawn', () => {
    const holder = pipHolder();
    frameAt(holder, 30_260, false);
    frameAt(holder, 30_600, false);
    expect(holder.now(layer)).toBe(30_249.5);
    expect(holder.timeOf(pipRunAt(layer, null, 'calm', 30_249.5, HD))).toBe(30_249.5);
    // The box going out (taken off meanwhile) goes by the engine's time.
    expect(holder.timeOf({ phase: 'out', layer })).toBe(30_600);
    expect(holder.timeOf(null)).toBe(30_600);
    frameAt(holder, 30_700, true);
    vi.setSystemTime(30_800);
    expect(holder.now(layer)).toBe(30_349.5);
  });

  it('never holds while the clock is held (a test’s moment) or paused (the warm-up)', () => {
    const holder = pipHolder();
    holdClock(30_300);
    holder.frame(pipRunAt(layer, null, 'calm', 30_300, HD), () => false);
    expect(holder.now(layer)).toBe(30_300);
    holdClock(null);
    pauseClock(30_400);
    holder.frame(pipRunAt(layer, null, 'calm', 30_400, HD), () => false);
    expect(holder.now(layer)).toBe(30_400);
  });

  it('a jump of the clock ends a hold: drawn where the time puts it, held no more for that swap', () => {
    const holder = pipHolder();
    frameAt(holder, 30_260, false);
    frameAt(holder, 30_600, false);
    expect(holder.now(layer)).toBe(30_249.5);
    setClockOffset(50);
    expect(holder.now(layer)).toBe(30_650);
    frameAt(holder, 30_700, false);
    expect(holder.now(layer)).toBe(30_750);
  });

  it('a node’s clock set again by a few ms (every 5 s) is no jump: the hold stands, and ends when its pictures come', () => {
    const holder = pipHolder();
    frameAt(holder, 30_260, false);
    for (const ms of [3, -2, 4, 15, 1]) {
      setClockOffset(ms);
      frameAt(holder, 30_400, false);
      expect(holder.now(layer), `the clock set again to ${String(ms)} ms`).toBe(30_249.5);
    }
    frameAt(holder, 30_700, true);
    vi.setSystemTime(30_800);
    // Let go at 30 701 (its offset 1 ms then), 451.5 ms late: the swap's second half runs whole from where it waited.
    expect(holder.now(layer)).toBe(30_349.5);
  });
});
