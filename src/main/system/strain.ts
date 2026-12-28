/*
 * Whether this computer is held back now (alpha.32; the owner's iMac of 2019, 27 Dec 2026: macOS held its processor at
 * 76 to 80 % while videos were being prepared, and everything lagged). The computer says so itself: its processor's speed
 * limit, and on a Mac its heat (Electron's powerMonitor; logs/power-log.ts writes the same words in the log).
 *
 * While it is, and for RELIEF_MS after the last sign of it, Drashti's own background work goes on one core, and the
 * window's larger movements are short ones.
 */

/** Below this (%) the processor is held back: the few points it swings by at any start are none. */
export const HELD_BACK_PERCENT = 90;
/** So long after the last sign it counts as over: a limit that comes and goes many times a minute is one. */
export const RELIEF_MS = 5 * 60_000;

/** The parts of Electron's powerMonitor this listens to. */
export interface StrainSignals {
  on(event: string, listener: (details: { limit?: unknown; state?: unknown }) => void): unknown;
  removeListener(event: string, listener: (details: { limit?: unknown; state?: unknown }) => void): unknown;
}

export interface Strain {
  /** Held back now, or a moment ago. */
  held(): boolean;
  stop(): void;
}

/** `changed` is told as it begins and as it is over. */
export function watchStrain(
  signals: StrainSignals,
  changed: () => void,
  now: () => number = () => performance.now(),
): Strain {
  let until = -Infinity;
  let slow = false;
  let hot = false;
  let told = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const held = (): boolean => slow || hot || now() < until;
  const tell = (): void => {
    clearTimeout(timer);
    if (!slow && !hot && now() < until) {
      timer = setTimeout(tell, until - now() + 1);
      timer.unref();
    }
    if (held() === told) return;
    told = held();
    changed();
  };
  const hear = (was: boolean, is: boolean): void => {
    if (was || is) until = now() + RELIEF_MS;
    tell();
  };
  const onLimit = ({ limit }: { limit?: unknown }): void => {
    if (typeof limit !== 'number' || !Number.isFinite(limit)) return;
    const was = slow;
    slow = limit < HELD_BACK_PERCENT;
    hear(was, slow);
  };
  const onHeat = ({ state }: { state?: unknown }): void => {
    const was = hot;
    hot = state === 'serious' || state === 'critical';
    hear(was, hot);
  };
  signals.on('speed-limit-change', onLimit);
  signals.on('thermal-state-change', onHeat);
  return {
    held,
    stop: () => {
      clearTimeout(timer);
      signals.removeListener('speed-limit-change', onLimit);
      signals.removeListener('thermal-state-change', onHeat);
    },
  };
}
