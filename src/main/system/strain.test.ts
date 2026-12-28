import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RELIEF_MS, watchStrain } from './strain';

describe('a computer held back', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is one whose processor’s limit falls, until a while after the last sign, told once each way', () => {
    const signals = new EventEmitter();
    const told: boolean[] = [];
    const strain = watchStrain(
      signals,
      () => told.push(strain.held()),
      () => Date.now(),
    );
    // The few points of any start.
    signals.emit('speed-limit-change', { limit: 95 });
    expect(strain.held()).toBe(false);
    // As the iMac's log has it: down and up again, many times a minute.
    for (const limit of [78, 100, 80, 100, 76, 100]) {
      signals.emit('speed-limit-change', { limit });
      vi.advanceTimersByTime(4000);
      expect(strain.held()).toBe(true);
    }
    expect(told).toEqual([true]);
    vi.advanceTimersByTime(RELIEF_MS);
    expect(strain.held()).toBe(false);
    expect(told).toEqual([true, false]);
    strain.stop();
  });

  it('is one macOS calls seriously hot, and not one that is only warm; what is no word of it says nothing', () => {
    const signals = new EventEmitter();
    const strain = watchStrain(
      signals,
      () => undefined,
      () => Date.now(),
    );
    signals.emit('thermal-state-change', { state: 'fair' });
    signals.emit('speed-limit-change', { limit: 'slow' });
    expect(strain.held()).toBe(false);
    signals.emit('thermal-state-change', { state: 'serious' });
    vi.advanceTimersByTime(2 * RELIEF_MS);
    expect(strain.held()).toBe(true);
    signals.emit('thermal-state-change', { state: 'nominal' });
    expect(strain.held()).toBe(true);
    vi.advanceTimersByTime(RELIEF_MS + 1);
    expect(strain.held()).toBe(false);
    strain.stop();
    signals.emit('thermal-state-change', { state: 'critical' });
    expect(strain.held()).toBe(false);
  });
});
