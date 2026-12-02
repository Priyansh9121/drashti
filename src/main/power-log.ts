import type { PowerMonitor } from 'electron';

/*
 * The computer's power source, the processor's speed limit and (macOS) its thermal state, in the log at start and as
 * they change (alpha.27 powerlog, after n-streamdiag §7 and §9). Beside the stream's Stall watch lines, a stall on
 * battery or on a slowed processor (cause C: the stream not given the CPU) can then be told from one that is not; the
 * stream worker, a utility process, cannot read any of these itself.
 * - Fixed words and a number only: a thermal state is one of Electron's five words or "unknown", a limit a whole %.
 * - At start and on a change only, never on a timer: a state told again (macOS may tell the same thermal state again)
 *   is not a change, and nothing is said while nothing changes.
 * - A signal that flaps (a loose charger, a processor at the edge of its thermal limit) is coalesced: its first
 *   change is said at once; after that, at most one line per signal each COALESCE_MS, said at the end of that time
 *   with where it then stood and how often it changed. The only timer is that one, set by a change; it holds nothing
 *   open (unref). The start reading opens no window: the first real change is said at once (ui1's N).
 * - The window is timed by a monotonic clock (performance.now, as StopList's): a wall clock set back (the network's
 *   time, or by hand after a sleep) never holds a change longer than COALESCE_MS (ui1's S).
 */

/** Electron's powerMonitor, as far as the power log reads it (injected, so its units need no Electron). */
export type PowerSignals = Pick<
  PowerMonitor,
  'isOnBatteryPower' | 'getCurrentThermalState' | 'on' | 'removeListener'
>;

/** At most one line per signal in this time. */
export const COALESCE_MS = 30_000;

const THERMAL_STATES = ['unknown', 'nominal', 'fair', 'serious', 'critical'] as const;
const thermalWord = (state: unknown): string => THERMAL_STATES.find((s) => s === state) ?? 'unknown';

/** One signal's line: said at once when it has been quiet for COALESCE_MS, else at the end of that time. */
class Signal {
  private seen: string | null = null;
  private changes = 0;
  private lastAt = Number.NEGATIVE_INFINITY;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly say: (line: string) => void,
    /** A monotonic clock in ms. */
    private readonly clock: () => number,
  ) {}

  /** Its first reading, at start: said. It opens no coalescing window, so the first real change is said at once. */
  first(line: string): void {
    this.seen = line;
    this.say(line);
  }

  /** What it says now; nothing when that is what it said last (not a change). */
  tell(line: string): void {
    if (line === this.seen) return;
    this.seen = line;
    this.changes += 1;
    if (this.timer) return;
    const wait = this.lastAt + COALESCE_MS - this.clock();
    if (wait <= 0) {
      this.changes = 0;
      this.lastAt = this.clock();
      this.say(line);
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.held();
    }, wait);
    this.timer.unref();
  }

  /** A change held for the end of the coalescing time: where it stands, and how often it changed. */
  held(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.changes === 0 || this.seen === null) return;
    const n = this.changes;
    this.changes = 0;
    this.lastAt = this.clock();
    this.say(`${this.seen} (it changed ${String(n)} ${n === 1 ? 'time' : 'times'} since its last line)`);
  }
}

const read = <T>(f: () => T): T | null => {
  try {
    return f();
  } catch {
    return null;
  }
};

/**
 * Logs the power source (and, on a Mac, the thermal state) now, and each change of those and of the processor's
 * speed limit (macOS, Windows) as it comes. Returns its stop: a held change is said, and every listener removed.
 */
export function logPower(
  monitor: PowerSignals,
  say: (line: string) => void,
  platform: NodeJS.Platform,
  /** A monotonic clock in ms (Drashti's own, as StopList's). */
  now: () => number = () => performance.now(),
): () => void {
  const power = new Signal(say, now);
  const limit = new Signal(say, now);
  const thermal = new Signal(say, now);
  const powerWords = (battery: boolean) => `Power: ${battery ? 'on battery' : 'on mains power'}`;
  const thermalWords = (state: unknown) => `Thermal state: ${thermalWord(state)}`;

  const battery = read(() => monitor.isOnBatteryPower());
  if (battery !== null) power.first(powerWords(battery));
  const onBattery = () => {
    power.tell(powerWords(true));
  };
  const onMains = () => {
    power.tell(powerWords(false));
  };
  monitor.on('on-battery', onBattery);
  monitor.on('on-ac', onMains);
  const stops = [
    () => monitor.removeListener('on-battery', onBattery),
    () => monitor.removeListener('on-ac', onMains),
  ];

  // The processor's speed limit is only told as it changes (Electron has no reading of it); macOS and Windows tell it.
  if (platform === 'darwin' || platform === 'win32') {
    const onLimit = (details: { limit?: unknown }) => {
      const percent = details.limit;
      if (typeof percent !== 'number' || !Number.isFinite(percent)) return;
      limit.tell(`Processor speed limit: ${String(Math.round(percent))}%`);
    };
    monitor.on('speed-limit-change', onLimit);
    stops.push(() => monitor.removeListener('speed-limit-change', onLimit));
  }

  // A thermal state is macOS's alone: Windows is never asked for one, nor listened to.
  if (platform === 'darwin') {
    const state = read(() => monitor.getCurrentThermalState());
    if (state !== null) thermal.first(thermalWords(state));
    const onThermal = (details: { state?: unknown }) => {
      thermal.tell(thermalWords(details.state));
    };
    monitor.on('thermal-state-change', onThermal);
    stops.push(() => monitor.removeListener('thermal-state-change', onThermal));
  }

  return () => {
    for (const signal of [power, limit, thermal]) signal.held();
    for (const stop of stops.splice(0)) stop();
  };
}
