import { describe, expect, it } from 'vitest';
import { apartGaps, heldDrift, noRealGpu } from '../../tests/e2e/stream-sound-nochip';

/*
 * ui29-stream-sound-under-load's picture test on a runner with no real graphics chip (O50, the lead's ruling of 17 Dec
 * 2026, class 2): CI's Windows draws WebGL on Microsoft's Basic Render Driver, only with a performance caveat (GA29i
 * 153882085714 and 153882085972, gl-end's P_EVIDENCE lines), while Chromium's gpu_compositing (the warm-up's "a
 * graphics chip") says enabled. Its flashes' gaps that touch the load's change phase are said, not failed; every other
 * gap, and every machine with a real chip, stays strict.
 */

const LIMIT = 0.05 + 1 / 30;

/** The renderers as GA29i's runners and real computers name them (flash-29-gl-end.spec.ts RENDERERS). */
const WINDOWS_CI = {
  renderer: 'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  vendor: 'Google Inc. (Microsoft)',
  caveat: true,
};
const SWIFTSHADER = {
  renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
  vendor: 'Google Inc. (Google)',
  caveat: false,
};
const MAC_VM = {
  renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Unspecified Version)',
  vendor: 'Google Inc. (Apple)',
  caveat: false,
};
const APPLE_M1 = {
  renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)',
  vendor: 'Google Inc. (Apple)',
  caveat: false,
};
const NVIDIA = {
  renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  vendor: 'Google Inc. (NVIDIA)',
  caveat: false,
};

const INTEL_UHD = {
  renderer: 'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E9B) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  vendor: 'Google Inc. (Intel)',
  caveat: false,
};

/** Flash times from a first flash and the gaps after it (s). */
const flashesFrom = (first: number, gapsMs: readonly number[]): number[] =>
  gapsMs.reduce<number[]>((at, g) => [...at, (at.at(-1) ?? first) + g / 1000], [first]);

describe('a runner with no real graphics chip, by the product’s own rule', () => {
  it('reads CI’s Windows (Basic Render Driver) and SwiftShader as none, with why', () => {
    expect(noRealGpu('yes', WINDOWS_CI)).toEqual({
      renderer: WINDOWS_CI.renderer,
      reasons: ['webgl-caveat', 'software-webgl'],
    });
    expect(noRealGpu('yes', SWIFTSHADER)).toEqual({
      renderer: SWIFTSHADER.renderer,
      reasons: ['software-webgl'],
    });
    expect(noRealGpu('no', APPLE_M1)).toEqual({ renderer: APPLE_M1.renderer, reasons: ['no-chip'] });
  });

  it('reads a real chip as one: the Mac VM’s paravirtual GPU, Apple silicon, a discrete card, Intel’s own graphics', () => {
    // Intel's integrated graphics make a light computer, never a minimal one: a real chip, strict.
    for (const reading of [MAC_VM, APPLE_M1, NVIDIA, INTEL_UHD]) expect(noRealGpu('yes', reading)).toBeNull();
    expect(noRealGpu('yes', null)).toBeNull();
  });
});

describe('the flashes’ gaps off by more than the limit, inside the change phase or outside it', () => {
  it('puts GA29i’s held picture (2100 then 900 ms, as the hall opened) inside the change phase', () => {
    // GA29i 153882085714, its retry: phases 2.6 / 6.633 / 13.1; the first flash placed just after the steady mark.
    const flashes = flashesFrom(3.1, [1000, 1000, 1000, 2100, 900, 1000, 1000, 1000, 1000, 1000, 1000, 1000]);
    const gaps = apartGaps(flashes, { steady: 2.6, change: 6.633, settled: 13.1 }, LIMIT);
    expect(gaps.outside).toEqual([]);
    expect(gaps.inChange.map((g) => g.ms)).toEqual([2100, 900]);
    expect(gaps.inChange[0]?.from).toBeCloseTo(6.1, 6);
  });

  it('names the flash that ends each gap (O82): GA29p’s 1100 ms gap as the hall warmed up ends at the fifth flash', () => {
    // GA29p 154318112925, its first try: phases 2.567 / 6.567 / 12.733, flash gaps as its STREAMSOUND-NOGPU-CAP line.
    const flashes = flashesFrom(3.067, [1000, 1000, 1000, 1100, 933, 967, 1000, 1033, 967, 1000, 1000, 1000]);
    const gaps = apartGaps(flashes, { steady: 2.567, change: 6.567, settled: 12.733 }, LIMIT);
    expect(gaps.outside).toEqual([]);
    expect(gaps.inChange.map((g) => [g.ms, g.end])).toEqual([[1100, 4]]);
    expect(flashes[gaps.inChange[0]?.end ?? -1]).toBeCloseTo(7.167, 6);
  });

  it('keeps a gap wholly before the change phase, or wholly after it, outside: strict', () => {
    const phases = { steady: 2.6, change: 6.6, settled: 13 };
    const before = apartGaps(flashesFrom(3.1, [1000, 1100, 900, 1000]), phases, LIMIT);
    expect(before.outside.map((g) => g.ms)).toEqual([1100, 900]);
    expect(before.inChange).toEqual([]);
    const after = apartGaps(flashesFrom(13.2, [1000, 1150, 1000]), phases, LIMIT);
    expect(after.outside.map((g) => g.ms)).toEqual([1150]);
    expect(after.inChange).toEqual([]);
  });

  it('lets a gap within the limit pass anywhere, and says none when every gap is a second', () => {
    const gaps = apartGaps(
      flashesFrom(3, [1033, 967, 1000, 1083]),
      { steady: 2, change: 4.5, settled: 6 },
      LIMIT,
    );
    expect(gaps).toEqual({ inChange: [], outside: [] });
  });
});

describe('how far each flash in the change phase’s held stretch may be from its beep (O106)', () => {
  // GA29u's Windows part 3 (job 154815619822): phases 2.567 / 6.567 / 12.933, its flashes' gaps as it said them.
  const GAPS = [967, 1033, 967, 1133, 967, 1000, 900, 1000, 1033, 1000, 967, 1000, 1000];
  const PHASES = { steady: 2.567, change: 6.567, settled: 12.933 };
  const flashes = flashesFrom(3.1, GAPS);
  // Its beeps' offsets from their flashes (ms) and their median: the picture 100, 67 and 67 ms behind, then in step
  // (said rounded, -45: just over the limit from the median, as its failure had them).
  const OFFSETS = [22, 55, 22, 55, -78.5, -45.5, -45.5, 55, 55, 22, 22, 55, 55, 55];
  const MEDIAN = 38;
  const off = (offsets: readonly number[], drift: Map<number, number>) =>
    offsets.flatMap((o, i) => (Math.abs(o - MEDIAN) / 1000 > (drift.get(i) ?? 0) + LIMIT ? [o] : []));

  it('gives the flashes between GA29u’s 1133 and 900 ms gaps the delay built up, and no flash outside them any', () => {
    const { inChange } = apartGaps(flashes, PHASES, LIMIT);
    expect(inChange.map((g) => [g.end, g.ms])).toEqual([
      [4, 1133],
      [7, 900],
    ]);
    const drift = heldDrift(flashes, inChange);
    expect([...drift.keys()]).toEqual([4, 5, 6, 7]);
    expect(drift.get(4)).toBeCloseTo(0.133, 6);
    expect(drift.get(5)).toBeCloseTo(0.1, 6);
    expect(drift.get(6)).toBeCloseTo(0.1, 6);
    // Back in step by its flash, but O82 keeps the gap's own excess for the flash that ends it.
    expect(drift.get(7)).toBeCloseTo(0.1, 6);
    expect(off(OFFSETS, drift)).toEqual([]);
    // O82's rule alone (each gap's own end): the two between failed GA29u.
    const ends = new Map(inChange.map((g) => [g.end, Math.abs(g.ms / 1000 - 1)]));
    expect(off(OFFSETS, ends)).toEqual([-45.5, -45.5]);
  });

  it('stays strict: a beep further off than that delay, and one outside the stretch, still fail', () => {
    const drift = heldDrift(flashes, apartGaps(flashes, PHASES, LIMIT).inChange);
    // 188 ms from the median where the picture was 100 ms behind: more than its delay and the limit.
    const further = OFFSETS.map((o, i) => (i === 5 ? -150 : o));
    expect(off(further, drift)).toEqual([-150]);
    // The same 83 ms where no gap held the picture (before the stretch and after it).
    for (const at of [2, 9])
      expect(
        off(
          OFFSETS.map((o, i) => (i === at ? -46 : o)),
          drift,
        ),
      ).toEqual([-46]);
  });

  it('gives nothing where no gap touched the change phase', () => {
    expect(
      heldDrift(
        flashesFrom(
          3.1,
          GAPS.map(() => 1000),
        ),
        [],
      ).size,
    ).toBe(0);
  });
});
