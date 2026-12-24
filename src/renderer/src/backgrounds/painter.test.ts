import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PaintOrder } from './painter';
import { Painter } from './painter';

/** The worker, answering when the test says so. */
class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  asked: PaintOrder[] = [];
  over = false;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(order: PaintOrder) {
    this.asked.push(order);
  }
  terminate() {
    this.over = true;
  }
}
const seeds = (worker: FakeWorker | undefined) => worker?.asked.map((o) => o.ask.seed);
const order = (seed: number) => ({
  ask: { kind: 'felt', colours: 'red', seed, width: 4, height: 4 } as const,
  from: null,
});
const picture = (name: string) => ({ data: { bitmap: name } });

beforeEach(() => {
  FakeWorker.all = [];
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it('paints one at a time, the one waited for before the tiles, and only the newest for a place', async () => {
  const painter = new Painter();
  const tile1 = painter.show('tile 1', order(1));
  const tile2 = painter.show('tile 2', order(2));
  const older = painter.show('sample', order(3), true);
  const newer = painter.show('sample', order(4), true);
  const [worker] = FakeWorker.all;
  expect(seeds(worker)).toEqual([1]);
  await expect(older).resolves.toBeNull();
  worker?.onmessage?.(picture('first tile'));
  await expect(tile1).resolves.toBe('first tile');
  expect(seeds(worker)).toEqual([1, 4]);
  worker?.onmessage?.(picture('sample'));
  await expect(newer).resolves.toBe('sample');
  worker?.onmessage?.(picture('second tile'));
  await expect(tile2).resolves.toBe('second tile');
  expect(FakeWorker.all).toHaveLength(1);
});

it('tells how far the hall’s picture is, and stops with the window', async () => {
  const painter = new Painter();
  const told: number[] = [];
  const kept = painter.keep(order(1), (part) => told.push(part));
  const [worker] = FakeWorker.all;
  worker?.onmessage?.({ data: { part: 0.5 } });
  expect(told).toEqual([0.5]);
  painter.stop();
  expect(worker?.over).toBe(true);
  await expect(kept).resolves.toBeNull();
});

it('goes on with a new worker after one that failed', async () => {
  const painter = new Painter();
  const failed = painter.show('tile 1', order(1));
  const next = painter.show('tile 2', order(2));
  FakeWorker.all[0]?.onerror?.({ message: 'no memory' });
  await expect(failed).rejects.toThrow('no memory');
  FakeWorker.all[1]?.onmessage?.(picture('second tile'));
  await expect(next).resolves.toBe('second tile');
});
