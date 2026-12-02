import type { PowerMonitor } from 'electron';

/** Electron's powerMonitor, as far as the power log reads it (injected, so its units need no Electron). */
export type PowerSignals = Pick<
  PowerMonitor,
  'isOnBatteryPower' | 'getCurrentThermalState' | 'on' | 'removeListener'
>;

/** At most one line per signal in this time. */
export const COALESCE_MS = 30_000;

/** Red (alpha.27 powerlog): not written yet, so it says nothing. */
export function logPower(
  _monitor: PowerSignals,
  _say: (line: string) => void,
  _platform: NodeJS.Platform,
): () => void {
  return () => undefined;
}
