import { expect, it } from 'vitest';
import { beepAfterFlash, median } from '../../../../tests/e2e/video/av-sync';
import { measurementWindows, phaseTimes } from '../../../../tests/e2e/video/lip-sync-phases';

it('keeps the intentional delay out of the first half when capture starts two seconds after file open', () => {
  // The retained failure's exact flash/beep pattern, with an independent capture-time phase marker.
  const flashes = Array.from({ length: 26 }, (_, n) => n + 0.267);
  const beeps = flashes.map((t, n) => t + (n < 14 ? 0.048375 : 0.244041666666667));
  const phases = { steady: 4.334, change: 14.36, settled: 16.713 };
  const wall = { since: 0, steadyAt: 6334, changedAt: 16360, settledAt: 18713, soundStart: 0 };
  const { windows, wallWindows } = measurementWindows(phases, wall);
  const first = windows[0];
  if (!first) throw new Error('No first phase window');
  const offsets = beepAfterFlash(
    flashes.filter((t) => t > first.from && t < first.to),
    beeps,
  );
  expect(offsets).toHaveLength(8);
  const middle = median(offsets) ?? 9;
  expect(offsets.filter((o) => Math.abs(o - middle) > 0.05 + 1 / 30)).toEqual([]);
  // The old origin includes the control's first delayed beep; the recorded markers must stay independent of it.
  const second = windows[1];
  if (!second) throw new Error('No second phase window');
  const delayed = beepAfterFlash(
    flashes.filter((t) => t > second.from && t < second.to),
    beeps,
  );
  expect(delayed).toHaveLength(9);
  expect(delayed.every((o) => Math.abs(o - 0.2) <= 0.05 + 1 / 30)).toBe(true);
  const old = wallWindows[0];
  if (!old) throw new Error('No diagnostic wall-time window');
  expect(
    beepAfterFlash(
      flashes.filter((t) => t > old.from && t < old.to),
      beeps,
    ).at(-1),
  ).toBeCloseTo(0.244041666666667);
});

it('reads independent phase PTS despite compression noise and rejects missing or reordered markers', () => {
  const frames = [
    { t: 0, luma: 32 },
    { t: 4.334, luma: 94 },
    { t: 14.36, luma: 161 },
    { t: 16.713, luma: 222 },
  ];
  expect(phaseTimes(frames)).toEqual({ steady: 4.334, change: 14.36, settled: 16.713 });
  expect(() => phaseTimes(frames.slice(0, -1))).toThrow('no settled phase marker');
  expect(() =>
    phaseTimes([
      { t: 0, luma: 160 },
      { t: 1, luma: 96 },
      { t: 2, luma: 224 },
    ]),
  ).toThrow('out of order');
});
