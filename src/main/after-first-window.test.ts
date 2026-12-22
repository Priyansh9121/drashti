import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AfterFirstWindow } from './after-first-window';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Three pieces of work, and those done so far. */
function three() {
  const after = new AfterFirstWindow(10_000);
  const done: string[] = [];
  for (const name of ['one', 'two', 'three']) void after.wait().then(() => done.push(name));
  return { after, done };
}

describe('work that waits for the operator window (alpha.31)', () => {
  it('waits until the window has drawn, then is done in order, one piece each turn', async () => {
    const { after, done } = three();
    await vi.advanceTimersByTimeAsync(9000);
    expect(done).toEqual([]);
    after.begin();
    await Promise.resolve();
    expect(done).toEqual(['one']);
    await vi.advanceTimersToNextTimerAsync();
    expect(done).toEqual(['one', 'two']);
    await vi.advanceTimersToNextTimerAsync();
    expect(done).toEqual(['one', 'two', 'three']);
  });

  it('is done in the end though the window never draws, and once only', async () => {
    const { after, done } = three();
    await vi.advanceTimersByTimeAsync(10_100);
    expect(done).toEqual(['one', 'two', 'three']);
    after.begin();
    await vi.runAllTimersAsync();
    expect(done).toEqual(['one', 'two', 'three']);
  });

  it('asked for later, never waits', async () => {
    const { after, done } = three();
    after.begin();
    await vi.runAllTimersAsync();
    void after.wait().then(() => done.push('four'));
    await Promise.resolve();
    expect(done.at(-1)).toBe('four');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is never done once Drashti quits, whether it waited or was asked for then', async () => {
    const { after, done } = three();
    after.drop();
    after.begin();
    void after.wait().then(() => done.push('four'));
    await vi.runAllTimersAsync();
    expect(done).toEqual([]);
  });
});
