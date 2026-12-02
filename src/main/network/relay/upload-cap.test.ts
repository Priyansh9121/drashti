import { describe, expect, it } from 'vitest';
import { RELAY_UPLOAD_LIMITS, RelayUploadCap } from './upload-cap';
import type { RelayUploadFrame } from './upload-cap';

function setup(
  onAir = true,
  recording = false,
): {
  cap: RelayUploadCap;
  advance: (ms: number) => void;
} {
  let now = 0;
  const cap = new RelayUploadCap(() => now);
  cap.setState({ peers: 1, onAir, recording });
  return {
    cap,
    advance: (ms) => {
      now += ms;
    },
  };
}

function frame(key: string, kind: 'feed' | 'picture' = 'feed', cost = 1000, byte = 1): RelayUploadFrame {
  return { key, kind, cost, bytes: new Uint8Array([byte]) };
}

/** A synchronous test handoff performs both production phases and copies the owned material before commit wipes it. */
function handoff(cap: RelayUploadCap): Readonly<RelayUploadFrame> | null {
  const selected = cap.begin();
  if (!selected) return null;
  const frame = Object.freeze({ ...selected, bytes: new Uint8Array(selected.bytes) });
  return cap.commit(selected.cost) ? frame : null;
}

describe('bounded encrypted-wire relay upload', () => {
  it('uses exactly 1 Mbit/s while on air OR recording and 4 Mbit/s otherwise', () => {
    for (const [onAir, recording, rate] of [
      [true, false, 125_000],
      [false, true, 125_000],
      [true, true, 125_000],
      [false, false, 500_000],
    ] as const) {
      const { cap } = setup(onAir, recording);
      expect(cap.snapshot().peers).toBe(1);
      expect(cap.snapshot().rate).toBe(rate);
    }
  });

  it('begins with no prepaid credit and permits at most one second of idle burst', () => {
    const { cap, advance } = setup(false);
    for (let i = 0; i < 9; i += 1) expect(cap.enqueue(frame(`f-${i}`, 'feed', 62_500))).toBe('queued');
    expect(handoff(cap)).toBeNull();
    advance(10_000);
    expect(cap.snapshot().tokens).toBe(500_000);
    for (let i = 0; i < 8; i += 1) expect(handoff(cap)?.key).toBe(`f-${i}`);
    expect(handoff(cap)).toBeNull();
    expect(cap.snapshot().tokens).toBe(0);
    advance(125);
    expect(handoff(cap)?.key).toBe('f-8');
  });

  it('debits the complete caller-supplied wire cost rather than encrypted bytes alone', () => {
    const { cap, advance } = setup();
    expect(cap.enqueue(frame('a', 'feed', 100_000))).toBe('queued');
    expect(cap.enqueue(frame('b', 'feed', 25_000))).toBe('queued');
    expect(cap.enqueue(frame('c', 'feed', 125))).toBe('queued');
    advance(1000);
    expect(handoff(cap)?.key).toBe('a');
    expect(handoff(cap)?.key).toBe('b');
    expect(handoff(cap)).toBeNull();
    expect(cap.snapshot().tokens).toBe(0);
    advance(1);
    expect(handoff(cap)?.key).toBe('c');
  });

  it('clamps earned idle budget on entering a live mode and never earns old idle time at its old rate', () => {
    const { cap, advance } = setup(false);
    advance(1000);
    cap.setState({ peers: 1, onAir: true, recording: false });
    expect(cap.snapshot().tokens).toBe(125_000);
    expect(cap.enqueue(frame('a', 'feed', 100_000))).toBe('queued');
    expect(cap.enqueue(frame('b', 'feed', 100_000))).toBe('queued');
    expect(handoff(cap)?.key).toBe('a');
    expect(handoff(cap)).toBeNull();
    cap.setState({ peers: 1, onAir: false, recording: false });
    expect(cap.snapshot().tokens).toBe(25_000);
    expect(handoff(cap)).toBeNull();
  });

  it('gives no extra credit on a monotonic clock rollback or a repeated timestamp', () => {
    const { cap, advance } = setup();
    expect(cap.enqueue(frame('a', 'feed', 125_000))).toBe('queued');
    advance(1000);
    expect(handoff(cap)?.key).toBe('a');
    expect(cap.enqueue(frame('b', 'feed', 125))).toBe('queued');
    advance(-100);
    expect(handoff(cap)).toBeNull();
    advance(100);
    expect(handoff(cap)).toBeNull();
    advance(1);
    expect(handoff(cap)?.key).toBe('b');
  });

  it('purges every application frame and all credit immediately with no peers, without reconnect credit', () => {
    const { cap, advance } = setup();
    expect(cap.enqueue(frame('feed'))).toBe('queued');
    expect(cap.enqueue(frame('picture', 'picture'))).toBe('queued');
    advance(1000);
    expect(cap.snapshot().tokens).toBe(125_000);
    cap.setState({ peers: 0, onAir: true, recording: false });
    expect(cap.snapshot().queuedFrames).toBe(0);
    expect(cap.snapshot().queuedBytes).toBe(0);
    expect(cap.snapshot().tokens).toBe(0);
    expect(cap.enqueue(frame('absent-feed'))).toBe('slow');
    expect(cap.enqueue(frame('absent-picture', 'picture'))).toBe('dropped');
    advance(10_000);
    expect(handoff(cap)).toBeNull();
    cap.setState({ peers: 1, onAir: true, recording: false });
    expect(cap.enqueue(frame('new-feed'))).toBe('queued');
    expect(handoff(cap)).toBeNull();
    advance(8);
    expect(handoff(cap)?.key).toBe('new-feed');
  });

  it('prioritizes feed FIFO over pictures and preserves FIFO within each kind', () => {
    const { cap, advance } = setup();
    for (const item of [frame('p-1', 'picture'), frame('f-1'), frame('p-2', 'picture'), frame('f-2')]) {
      expect(cap.enqueue(item)).toBe('queued');
    }
    advance(1000);
    expect([handoff(cap)?.key, handoff(cap)?.key, handoff(cap)?.key, handoff(cap)?.key]).toEqual([
      'f-1',
      'f-2',
      'p-1',
      'p-2',
    ]);
  });

  it('replaces an older queued picture of the same key without touching any feed', () => {
    const { cap, advance } = setup();
    expect(cap.enqueue(frame('page', 'picture', 1000, 1))).toBe('queued');
    expect(cap.enqueue(frame('feed'))).toBe('queued');
    expect(cap.enqueue(frame('page', 'picture', 1000, 2))).toBe('queued');
    expect(cap.snapshot().queuedFrames).toBe(2);
    expect(cap.snapshot().droppedPictures).toBe(1);
    advance(1000);
    expect(handoff(cap)?.key).toBe('feed');
    expect(handoff(cap)?.bytes).toEqual(new Uint8Array([2]));
  });

  it('evicts oldest pictures first when a feed needs bounded queue space', () => {
    const { cap, advance } = setup();
    expect(cap.enqueue(frame('old-picture', 'picture'))).toBe('queued');
    for (let i = 0; i < 31; i += 1) expect(cap.enqueue(frame(`f-${i}`))).toBe('queued');
    expect(cap.enqueue(frame('last-feed'))).toBe('queued');
    expect(cap.snapshot().queuedFrames).toBe(32);
    expect(cap.snapshot().pictureFrames).toBe(0);
    expect(cap.snapshot().droppedPictures).toBe(1);
    advance(1000);
    for (let i = 0; i < 31; i += 1) expect(handoff(cap)?.key).toBe(`f-${i}`);
    expect(handoff(cap)?.key).toBe('last-feed');
  });

  it('returns explicit slow for a full feed queue and never silently discards or reorders accepted feed', () => {
    const { cap, advance } = setup();
    for (let i = 0; i < 32; i += 1) expect(cap.enqueue(frame(`f-${i}`, 'feed', 1000, i))).toBe('queued');
    expect(cap.enqueue(frame('overflow-feed', 'feed', 1000))).toBe('slow');
    expect(cap.enqueue(frame('overflow-picture', 'picture', 1000))).toBe('dropped');
    expect(cap.snapshot().queuedFrames).toBe(32);
    expect(cap.snapshot().slowFeeds).toBe(1);
    advance(1000);
    const output = Array.from({ length: 32 }, () => handoff(cap)?.bytes[0]);
    expect(output).toEqual(Array.from({ length: 32 }, (_, i) => i));
    expect(handoff(cap)).toBeNull();
  });

  it('bounds queued complete wire bytes to one MiB as well as the frame count', () => {
    const { cap } = setup();
    const bytes = new Uint8Array(RELAY_UPLOAD_LIMITS.encryptedFrameBytes);
    for (let i = 0; i < 8; i += 1)
      expect(cap.enqueue({ kind: 'feed', key: `f-${i}`, bytes, cost: 125_000 })).toBe('queued');
    expect(cap.snapshot().queuedBytes).toBe(1_000_000);
    expect(cap.enqueue({ kind: 'feed', key: 'over', bytes, cost: 125_000 })).toBe('slow');
    expect(cap.snapshot().queuedFrames).toBe(8);
    expect(cap.snapshot().queuedBytes).toBeLessThanOrEqual(1024 * 1024);
  });

  it('captures input and state values and returns isolated frame and snapshot objects', () => {
    const { cap, advance } = setup();
    const state = { peers: 1, onAir: true, recording: false };
    cap.setState(state);
    state.onAir = false;
    expect(cap.snapshot().rate).toBe(125_000);
    const bytes = new Uint8Array([7]);
    expect(cap.enqueue({ kind: 'feed', key: 'first', bytes, cost: 1000 })).toBe('queued');
    expect(cap.enqueue({ kind: 'feed', key: 'second', bytes, cost: 1000 })).toBe('queued');
    bytes[0] = 9;
    const snapshot = cap.snapshot();
    expect(Object.isFrozen(snapshot)).toBe(true);
    advance(1000);
    // Exercise production ownership directly. The sealer receives this one owned copy, not a helper-created
    // clone; it stays counted and intact until commit, when production must wipe it before wire handoff.
    const first = cap.begin();
    expect(first?.bytes).toEqual(new Uint8Array([7]));
    expect(Object.isFrozen(first)).toBe(true);
    if (!first) throw new Error('Expected queued relay frame');
    expect(first.bytes).not.toBe(bytes);
    expect(cap.snapshot().queuedFrames).toBe(2);
    expect(cap.snapshot().tokens).toBe(125_000);
    first.bytes[0] = 11;
    expect(first.bytes).toEqual(new Uint8Array([11]));
    expect(cap.begin()).toBeNull();
    expect(cap.commit(1000)).toBe(true);
    expect(first.bytes).toEqual(new Uint8Array([0]));
    expect(handoff(cap)?.bytes).toEqual(new Uint8Array([7]));
    expect(snapshot.queuedFrames).toBe(2);
  });

  it('pops and debits before handing off and offers no refund or automatic resubmission on failure', () => {
    const { cap, advance } = setup();
    expect(cap.enqueue(frame('once', 'feed', 125_000))).toBe('queued');
    advance(1000);
    const taken = handoff(cap);
    expect(taken?.key).toBe('once');
    expect(cap.snapshot().queuedFrames).toBe(0);
    expect(cap.snapshot().tokens).toBe(0);
    expect(handoff(cap)).toBeNull();
    expect(cap.enqueue(frame('after-failed-send', 'feed', 1000))).toBe('queued');
    expect(handoff(cap)).toBeNull();
  });

  it('refuses invalid wire cost, oversized ciphertext or unbounded keys without modifying accepted work', () => {
    const { cap } = setup();
    expect(cap.enqueue(frame('accepted'))).toBe('queued');
    for (const cost of [
      0,
      -1,
      0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      125_001,
    ]) {
      expect(cap.enqueue({ kind: 'feed', key: 'invalid', bytes: new Uint8Array([1]), cost })).toBe('slow');
    }
    expect(cap.enqueue({ kind: 'feed', key: 'under', bytes: new Uint8Array(2), cost: 1 })).toBe('slow');
    expect(cap.enqueue({ kind: 'feed', key: 'large', bytes: new Uint8Array(65_537), cost: 100_000 })).toBe(
      'slow',
    );
    expect(cap.enqueue(frame('x'.repeat(65)))).toBe('slow');
    expect(cap.enqueue(frame('contains space'))).toBe('slow');
    expect(cap.enqueue(frame(''))).toBe('slow');
    expect(cap.snapshot().queuedFrames).toBe(1);
    expect(cap.snapshot().queuedBytes).toBe(1000);
  });

  it('exposes only finite numeric introspection and no queued key or encrypted payload', () => {
    const { cap } = setup();
    expect(cap.enqueue(frame('opaque-private-id'))).toBe('queued');
    const snapshot = cap.snapshot();
    expect(
      Object.values(snapshot).every((value) => typeof value === 'number' && Number.isFinite(value)),
    ).toBe(true);
    expect(JSON.stringify(snapshot)).not.toContain('opaque-private-id');
    expect(Object.keys(snapshot).sort()).toEqual([
      'droppedPictures',
      'feedFrames',
      'peers',
      'pictureFrames',
      'queuedBytes',
      'queuedFrames',
      'rate',
      'slowFeeds',
      'tokens',
    ]);
  });

  it('counts one selected job inside both hard bounds and cannot begin a second until commit', () => {
    const { cap, advance } = setup();
    for (let i = 0; i < 32; i += 1) expect(cap.enqueue(frame(`f-${i}`))).toBe('queued');
    advance(1000);
    const selected = cap.begin();
    expect(selected?.key).toBe('f-0');
    expect(cap.snapshot().queuedFrames).toBe(32);
    expect(cap.snapshot().queuedBytes).toBe(32_000);
    expect(cap.begin()).toBeNull();
    expect(cap.enqueue(frame('overflow'))).toBe('slow');
    expect(cap.commit(1000)).toBe(true);
    expect(selected?.bytes.every((byte) => byte === 0)).toBe(true);
    expect(cap.snapshot().queuedFrames).toBe(31);
  });

  it('protects a selected picture from same-key replacement and later feed priority until its handoff', () => {
    const { cap, advance } = setup();
    expect(cap.enqueue(frame('page', 'picture', 1000, 7))).toBe('queued');
    advance(1000);
    const selected = cap.begin();
    expect(selected?.bytes).toEqual(new Uint8Array([7]));
    expect(cap.enqueue(frame('page', 'picture', 1000, 9))).toBe('queued');
    expect(cap.enqueue(frame('feed'))).toBe('queued');
    expect(cap.snapshot().queuedFrames).toBe(3);
    expect(cap.snapshot().droppedPictures).toBe(0);
    expect(cap.begin()).toBeNull();
    expect(cap.commit(1000)).toBe(true);
    expect(handoff(cap)?.key).toBe('feed');
    expect(handoff(cap)?.bytes).toEqual(new Uint8Array([9]));
  });

  it('bounds owned material plus possible ciphertext while selected and checks actual cost before debit', () => {
    const { cap, advance } = setup();
    for (let i = 0; i < 4; i += 1) {
      expect(
        cap.enqueue({
          ...frame(`f-${i}`, 'feed', 125_000),
          bytes: new Uint8Array(65536),
          materialCost: 262_144,
        }),
      ).toBe('queued');
    }
    expect(cap.snapshot().queuedBytes).toBe(1024 * 1024);
    advance(1000);
    expect(cap.begin()?.key).toBe('f-0');
    expect(cap.enqueue({ ...frame('over'), materialCost: 2 })).toBe('slow');
    expect(cap.snapshot().queuedFrames).toBe(4);
    expect(() => cap.commit(125_001)).toThrow('Relay upload cost refused');
    expect(cap.snapshot().queuedFrames).toBe(4);
    expect(cap.snapshot().tokens).toBe(125_000);
    expect(cap.commit(125_000)).toBe(true);
    expect(cap.snapshot().tokens).toBe(0);
  });
});
