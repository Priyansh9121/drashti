import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COALESCE_MS, logPower, type PowerSignals } from './power-log';

/*
 * The power source, the processor's speed limit and (macOS) its thermal state in the log (alpha.27 powerlog, after
 * n-streamdiag §7 and §9): at start and as they change, never on a timer, a signal that flaps coalesced. A stand-in
 * powerMonitor on a made-up clock: nothing of the computer's own is read.
 */

/** Electron's powerMonitor, as far as the log reads it. */
class StandIn extends EventEmitter {
  battery = false;
  thermal = 'nominal';
  thermalReads = 0;
  isOnBatteryPower(): boolean {
    return this.battery;
  }
  getCurrentThermalState(): string {
    this.thermalReads += 1;
    return this.thermal;
  }
}

const watched = ['on-battery', 'on-ac', 'speed-limit-change', 'thermal-state-change'] as const;
let stop: (() => unknown) | null = null;

afterEach(() => {
  stop?.();
  stop = null;
  vi.useRealTimers();
});

function start(platform: NodeJS.Platform, setUp: (s: StandIn) => void = () => undefined) {
  // The wall clock (Date) and the monotonic one (performance) are both made up; setSystemTime moves only the wall clock.
  vi.useFakeTimers({
    toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });
  vi.setSystemTime(new Date(2026, 11, 3, 4, 0, 0));
  const monitor = new StandIn();
  setUp(monitor);
  const lines: string[] = [];
  stop = logPower(monitor as unknown as PowerSignals, (line) => lines.push(line), platform);
  return { monitor, lines };
}

const wait = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
};

describe('the power source, the processor’s speed limit and its thermal state, in the log', () => {
  it('says the power source and, on a Mac, the thermal state at start', () => {
    const { lines } = start('darwin', (s) => {
      s.battery = true;
      s.thermal = 'fair';
    });
    expect(lines).toEqual(['Power: on battery', 'Thermal state: fair']);
  });

  it('never asks Windows for a thermal state, nor listens for one', () => {
    const { monitor, lines } = start('win32');
    expect(lines).toEqual(['Power: on mains power']);
    expect(monitor.thermalReads).toBe(0);
    expect(monitor.listenerCount('thermal-state-change')).toBe(0);
    expect(monitor.listenerCount('speed-limit-change')).toBe(1);
    expect(monitor.listenerCount('on-battery')).toBe(1);
    expect(monitor.listenerCount('on-ac')).toBe(1);
  });

  it('says each change as it comes, once a signal has been quiet for the coalescing time', async () => {
    const { monitor, lines } = start('darwin');
    await wait(COALESCE_MS);
    monitor.emit('on-battery');
    monitor.emit('speed-limit-change', { limit: 63.4 });
    monitor.emit('thermal-state-change', { state: 'serious' });
    expect(lines.slice(2)).toEqual([
      'Power: on battery',
      'Processor speed limit: 63%',
      'Thermal state: serious',
    ]);
    await wait(COALESCE_MS);
    monitor.emit('on-ac');
    monitor.emit('speed-limit-change', { limit: 100 });
    expect(lines.slice(5)).toEqual(['Power: on mains power', 'Processor speed limit: 100%']);
  });

  it('says nothing for a state it is told again, as macOS may tell the same thermal state again', async () => {
    const { monitor, lines } = start('darwin');
    await wait(COALESCE_MS);
    monitor.emit('thermal-state-change', { state: 'nominal' });
    monitor.emit('on-ac');
    monitor.emit('speed-limit-change', { limit: 80 });
    monitor.emit('speed-limit-change', { limit: 80 });
    expect(lines.slice(2)).toEqual(['Processor speed limit: 80%']);
  });

  it('coalesces a signal that flaps: its first change at once, then at most one line each coalescing time, saying how often it changed', async () => {
    const { monitor, lines } = start('win32');
    await wait(COALESCE_MS);
    // A loose charger: battery, mains, battery… every second for a minute and a half, then quiet.
    for (let s = 0; s < 90; s++) {
      monitor.emit(s % 2 === 0 ? 'on-battery' : 'on-ac');
      await wait(1000);
    }
    // The first change at once; then, at the end of each coalescing time, where it stood and how often it changed.
    expect(lines).toEqual([
      'Power: on mains power',
      'Power: on battery',
      'Power: on mains power (it changed 29 times since its last line)',
      'Power: on mains power (it changed 30 times since its last line)',
      'Power: on mains power (it changed 30 times since its last line)',
    ]);
    // Quiet: nothing more, however long.
    await wait(10 * 60_000);
    expect(lines).toHaveLength(5);
  });

  it('says only fixed words: a thermal state it does not know is "unknown", and a limit that is not a number is not said', async () => {
    const { monitor, lines } = start('darwin', (s) => {
      s.thermal = 'placeholder-not-a-state';
    });
    expect(lines).toEqual(['Power: on mains power', 'Thermal state: unknown']);
    await wait(COALESCE_MS);
    monitor.emit('thermal-state-change', { state: 'made-up\nline' });
    monitor.emit('speed-limit-change', { limit: Number.NaN });
    monitor.emit('speed-limit-change', {});
    expect(lines).toHaveLength(2);
  });

  it('stops listening when stopped, first saying a change it was still holding', async () => {
    const { monitor, lines } = start('darwin');
    await wait(COALESCE_MS);
    monitor.emit('on-battery');
    monitor.emit('on-ac');
    expect(lines).toEqual(['Power: on mains power', 'Thermal state: nominal', 'Power: on battery']);
    stop?.();
    stop = null;
    expect(lines.at(-1)).toBe('Power: on mains power (it changed 1 time since its last line)');
    for (const event of watched) expect(monitor.listenerCount(event)).toBe(0);
    monitor.emit('on-battery');
    await wait(COALESCE_MS * 2);
    expect(lines).toHaveLength(4);
  });

  it('still listens when a first reading fails, and says what it could read', async () => {
    const { monitor, lines } = start('darwin', (s) => {
      s.getCurrentThermalState = () => {
        throw new Error('placeholder: no thermal state');
      };
    });
    expect(lines).toEqual(['Power: on mains power']);
    await wait(COALESCE_MS);
    monitor.emit('thermal-state-change', { state: 'critical' });
    expect(lines.at(-1)).toBe('Thermal state: critical');
  });

  it('says the first real change at once, even soon after start: the start reading holds nothing back (review N, ui1)', async () => {
    const { monitor, lines } = start('darwin');
    // Unplugged 10 s after start, and warm at once.
    await wait(10_000);
    monitor.emit('on-battery');
    monitor.emit('thermal-state-change', { state: 'serious' });
    expect(lines).toEqual([
      'Power: on mains power',
      'Thermal state: nominal',
      'Power: on battery',
      'Thermal state: serious',
    ]);
  });

  it('holds a change no longer than the coalescing time when the wall clock steps back: it times by a monotonic clock (review S, ui1)', async () => {
    const { monitor, lines } = start('win32');
    await wait(COALESCE_MS);
    monitor.emit('on-battery');
    // The wall clock steps back an hour (the network's time, or set by hand after a sleep); a change comes.
    vi.setSystemTime(Date.now() - 60 * 60_000);
    monitor.emit('on-ac');
    await wait(COALESCE_MS);
    expect(lines).toEqual([
      'Power: on mains power',
      'Power: on battery',
      'Power: on mains power (it changed 1 time since its last line)',
    ]);
  });
});
