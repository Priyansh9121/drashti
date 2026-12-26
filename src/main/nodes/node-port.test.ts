import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { START_AGAIN_MS, START_AGAIN_WORDS } from '../network/start-again';
import { controllerTest } from './controller-testing';

/*
 * The nodes' port busy as Drashti starts (alpha.31): it was tried once, so a hall on a node stayed dark until Drashti was
 * started again, though the phones' port beside it came back by itself.
 */
const TAKEN = 'Port 8741 is in use by another program. Close that program, or restart the computer.';
let h: ReturnType<typeof controllerTest>;
beforeEach(() => {
  vi.useFakeTimers();
  h = controllerTest();
});
afterEach(async () => {
  await h.close();
  vi.useRealTimers();
});
const starts = () => h.messages.filter((message) => message.type === 'start').length;
const taken = () => {
  h.emit({ type: 'started', result: { ok: false, message: TAKEN } });
};

it('is tried again a few times, further and further apart, saying why all along; then it rests', () => {
  taken();
  for (const [i, wait] of START_AGAIN_MS.entries()) {
    vi.advanceTimersByTime(wait - 1);
    expect(starts()).toBe(1 + i);
    vi.advanceTimersByTime(1);
    expect(starts()).toBe(2 + i);
    expect(h.service.status()).toMatchObject({ state: 'failed', message: TAKEN + START_AGAIN_WORDS });
    taken();
  }
  // Only then has Drashti to be started again, and it says so.
  expect(h.service.status()).toMatchObject({
    state: 'failed',
    message: `${TAKEN} Then start Drashti again.`,
  });
  vi.advanceTimersByTime(60 * 60_000);
  expect(starts()).toBe(1 + START_AGAIN_MS.length);
});

it('listens as soon as the port is free, and rests then', () => {
  taken();
  vi.advanceTimersByTime(START_AGAIN_MS[0] ?? 0);
  h.emit({ type: 'started', result: { ok: true, port: 8741 } });
  expect(h.service.status()).toMatchObject({ state: 'listening', message: null });
  vi.advanceTimersByTime(60 * 60_000);
  expect(starts()).toBe(2);
});

it('the last node gone while the port is being tried: nothing says it is any more', () => {
  taken();
  vi.advanceTimersByTime(START_AGAIN_MS[0] ?? 0);
  expect(h.service.status()).toMatchObject({ state: 'failed', message: TAKEN + START_AGAIN_WORDS });
  h.service.remove(h.node.id);
  expect(h.service.status()).toMatchObject({ state: 'off', message: null });
});

it('never with no node left, or once Drashti closes', async () => {
  taken();
  h.service.remove(h.node.id);
  expect(h.service.status()).toMatchObject({ state: 'off', message: null });
  vi.advanceTimersByTime(60 * 60_000);
  expect(starts()).toBe(1);
  await h.restart();
  h.service.startPairing();
  taken();
  await h.service.close();
  vi.advanceTimersByTime(60 * 60_000);
  expect(starts()).toBe(2);
});
