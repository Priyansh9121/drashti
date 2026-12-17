import {
  readCapability,
  type CapabilityInputs,
  type WebGlReading,
} from '../../src/shared/capability-profile';
import type { PhaseTimes } from './lip-sync-phases';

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
 * No real graphics chip, by the product's own rule (shared/capability-profile.ts readCapability, as flash-29-gl-end's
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
