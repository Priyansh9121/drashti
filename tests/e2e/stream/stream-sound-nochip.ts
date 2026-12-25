import {
  readCapability,
  type CapabilityInputs,
  type WebGlReading,
} from '../../../src/shared/screens/capability-profile';
import type { PhaseTimes } from '../video/lip-sync-phases';

/*
 * ui29-stream-sound-under-load's picture test on a runner with no real graphics chip (O50, the lead's ruling of 17 Dec
 * 2026, class 2, on the owner's list). CI's Windows draws in software: WebGL on Microsoft's Basic Render Driver, only
 * with a performance caveat (GA29i 153882085714 and 153882085972, gl-end's P_EVIDENCE lines), though Chromium's
 * gpu_compositing says enabled, so Drashti's warm-up line calls it "a graphics chip" (bh-outputs). There, as the hall
 * screen opened and warmed up, the stream's recorded picture held or hurried a flash (gaps of 0.9-2.1 s), its sound
 * whole and every beep with its flash. Those gaps, where they touch the load's change phase, are said; every other gap,
 * and every machine with a real chip, stays strict.
 */

/**
 * No real graphics chip, by the product's own rule (shared/screens/capability-profile.ts readCapability, as flash-29-gl-end's
 * packagedDrawsNoGl reads it): its minimal profile, for no chip, WebGL only with a performance caveat, or WebGL in
 * software (SwiftShader, llvmpipe, Microsoft's Basic Render Driver...). Its renderer and why, or null where there is one
 * (CI's Mac VM's paravirtual GPU among them: covered by its own allowance, ci-virtual-mac.ts).
 */
export function noRealGpu(
  chip: CapabilityInputs['chip'],
  reading: WebGlReading | null,
): { renderer: string; reasons: readonly string[] } | null {
  const { profile, reasons } = readCapability({ chip, webgl: reading });
  return profile === 'minimal' ? { renderer: reading?.renderer ?? 'no WebGL context', reasons } : null;
}

/**
 * A gap between two flashes off a second by more than the limit: where it starts (s), how long it is (ms), and which
 * flash ends it (its index among the flashes, O82).
 */
export interface Gap {
  from: number;
  ms: number;
  end: number;
}

/**
 * The flashes' gaps off a second by more than `limit` (s): those that touch the load's change phase (begin before it is
 * settled and end after it began: a picture held as the hall opens can start just before the mark), and the rest.
 */
export function apartGaps(
  flashes: readonly number[],
  phases: PhaseTimes,
  limit: number,
): { inChange: Gap[]; outside: Gap[] } {
  const inChange: Gap[] = [];
  const outside: Gap[] = [];
  for (let i = 1; i < flashes.length; i++) {
    const from = flashes[i - 1] ?? 0;
    const to = flashes[i] ?? 0;
    if (Math.abs(to - from - 1) <= limit) continue;
    const gap = { from, ms: Math.round((to - from) * 1000), end: i };
    (from < phases.settled && to > phases.change ? inChange : outside).push(gap);
  }
  return { inChange, outside };
}

/**
 * How far each flash from the change phase's first held or hurried flash to its last may be from its beep (s; O106, the
 * lead's ruling of 18 Dec 2026, class 2): the picture's delay its gaps built up since the first such gap and have not
 * yet made back, at least that flash's own gap's excess (O82). GA29u's Windows part 3 (job 154815619822): a gap of
 * 1133 ms as the hall screen warmed up, the next two 967 and 1000, then 900: the picture 100, 67 and 67 ms behind its
 * beeps, which kept their second, then back in step; O82 excused the two flashes ending those gaps, not the two between.
 * Flashes outside that stretch get nothing; the beeps' own timing is never read here.
 */
export function heldDrift(flashes: readonly number[], inChange: readonly Gap[]): Map<number, number> {
  const drift = new Map<number, number>();
  if (inChange.length === 0) return drift;
  const first = Math.min(...inChange.map((g) => g.end));
  const last = Math.max(...inChange.map((g) => g.end));
  let behind = 0;
  for (let i = first; i <= last; i++) {
    behind += (flashes[i] ?? 0) - (flashes[i - 1] ?? 0) - 1;
    drift.set(i, Math.abs(behind));
  }
  for (const g of inChange) drift.set(g.end, Math.max(drift.get(g.end) ?? 0, Math.abs(g.ms / 1000 - 1)));
  return drift;
}
