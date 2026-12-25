import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as FirstKinds from './first-kinds';

/* What the graphics chip is asked for before a show (alpha.31): one kind at a time, let go of at once, gone on with later. */

const hands = vi.hoisted(() => ({ off: () => Promise.resolve(), atStart: 0 }));
vi.mock('./hands-off', () => ({
  handsOff: (ms: number) => {
    hands.atStart = ms;
    return hands.off();
  },
}));

class StandIn {
  static made: StandIn[] = [];
  onmessage: (() => void) | null = null;
  asked = 0;
  ended = false;
  constructor() {
    StandIn.made.push(this);
  }
  postMessage(): void {
    if (!this.ended) this.asked++;
  }
  terminate(): void {
    this.ended = true;
  }
}
/** A pen that takes every word: what is drawn is the window test's (tests/e2e/operator-window/first-kinds.strict.ts). */
const pen: object = new Proxy({}, { get: () => () => pen, set: () => true });

let kinds: typeof FirstKinds;
beforeEach(async () => {
  vi.resetModules();
  hands.off = () => Promise.resolve();
  StandIn.made = [];
  vi.stubGlobal('Worker', StandIn);
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
  vi.stubGlobal('createImageBitmap', () => Promise.resolve({ close: () => undefined }));
  performance.clearMarks();
  kinds = await import('./first-kinds');
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const settled = () => new Promise((resolve) => setImmediate(resolve));
/** The worker says the one it was asked for is through. */
const through = async (worker: StandIn | undefined) => {
  worker?.onmessage?.();
  await settled();
};

describe('the kinds of drawing made before a show', () => {
  it('names each once', () => {
    const names = kinds.FIRST_KINDS.map((kind) => Object.values(kind).join(' '));
    expect(new Set(names).size).toBe(names.length);
  });

  it('are made one at a time, each once nobody is at work, and said once all are through', async () => {
    kinds.makeFirstKinds();
    await settled();
    const [worker] = StandIn.made;
    expect(worker?.asked).toBe(1);
    // One on its way can hold a press up: at the start, when most are left, nobody is to have pressed for longer.
    expect(hands.atStart).toBe(10_000);
    let free: () => void = () => undefined;
    hands.off = () => new Promise((resolve) => (free = resolve));
    await through(worker);
    expect(worker?.asked).toBe(1);
    free();
    hands.off = () => Promise.resolve();
    await settled();
    expect(worker?.asked).toBe(2);
    for (let i = 1; i < kinds.FIRST_KINDS.length; i++) {
      expect(performance.getEntriesByName(kinds.FIRST_KINDS_MARK)).toHaveLength(0);
      await through(worker);
    }
    expect(worker?.asked).toBe(kinds.FIRST_KINDS.length);
    expect(worker?.ended).toBe(true);
    expect(performance.getEntriesByName(kinds.FIRST_KINDS_MARK)).toHaveLength(1);
    // All made, it asks for none again.
    kinds.makeFirstKinds();
    expect(StandIn.made).toHaveLength(1);
  });

  it('stop at once as something goes up, and go on from there', async () => {
    const stop = kinds.makeFirstKinds();
    await settled();
    await through(StandIn.made[0]);
    stop();
    expect(StandIn.made[0]?.ended).toBe(true);
    kinds.makeFirstKinds();
    const [, again] = StandIn.made;
    await settled();
    // The first is through: one fewer than all of them is left.
    for (let i = 1; i < kinds.FIRST_KINDS.length; i++) await through(again);
    expect(again?.asked).toBe(kinds.FIRST_KINDS.length - 1);
    expect(performance.getEntriesByName(kinds.FIRST_KINDS_MARK)).toHaveLength(1);
  });
});
