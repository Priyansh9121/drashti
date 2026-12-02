import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';
import { PCM_QUEUE_OBSERVER } from './pcm-queue-observer';
import { longestPcmWait, type PcmDelivery } from './pcm-gaps';

function observer(beginReplyDelay = 0) {
  let wall = 10_000,
    mono = 100;
  let command: (event: { data?: unknown; ports: unknown[] }) => void = () => undefined;
  let deliver: (event: { data: unknown }) => void = () => undefined;
  let pulse = () => undefined;
  const sent: Record<string, unknown>[] = [];
  runInNewContext(PCM_QUEUE_OBSERVER, {
    process: {
      parentPort: {
        on: (_name: string, callback: typeof command) => {
          command = callback;
        },
        postMessage: (value: Record<string, unknown>) => {
          sent.push(structuredClone(value));
          if (value['kind'] === 'begun') {
            wall += beginReplyDelay;
            mono += beginReplyDelay;
          }
        },
      },
    },
    performance: { now: () => mono, timeOrigin: 9900 },
    Date: { now: () => wall },
    setInterval: (callback: () => undefined, interval: number) => {
      expect(interval).toBe(5);
      pulse = callback;
    },
  });
  command({
    ports: [
      {
        on: (_name: string, callback: typeof deliver) => {
          deliver = callback;
        },
        start: () => undefined,
      },
    ],
  });
  const send = (data: string) => command({ data, ports: [] });
  const at = (elapsed: number) => {
    wall = 10_000 + elapsed;
    mono = 100 + elapsed;
  };
  const packet = (ordinal: number, frames = 480) =>
    deliver({
      data: {
        kind: 'audio',
        frames,
        data: new ArrayBuffer(frames * 2 * 4),
        a25PcmDiagnostic: { ordinal, captureUs: ordinal * 10_000, channels: 2 },
      },
    });
  const result = () => {
    send('finish');
    const result = sent.findLast((message) => message['kind'] === 'result');
    if (!result) throw new Error('No observer result');
    return result;
  };
  return { send, at, packet, result, pulse: () => pulse(), sent };
}

it('retains native frame counts and packet ordinals without replacing delivery waits with heartbeat timing', () => {
  const o = observer();
  o.packet(1);
  o.send('begin');
  o.at(10);
  o.packet(2);
  o.pulse();
  o.at(61.402);
  o.pulse();
  o.packet(3, 960);
  o.at(70);
  o.packet(4);
  o.at(500);
  const r = o.result();
  expect(r['frames']).toBe(1920);
  expect(r['elapsed']).toBe(500);
  expect(r['packets']).toEqual([
    { wall: 10010, mono: 110, frames: 480, ordinal: 2, captureUs: 20_000, channels: 2, bytes: 3840 },
    { wall: 10061.402, mono: 161.402, frames: 960, ordinal: 3, captureUs: 30_000, channels: 2, bytes: 7680 },
    { wall: 10070, mono: 170, frames: 480, ordinal: 4, captureUs: 40_000, channels: 2, bytes: 3840 },
  ]);
  // The strict acceptance still sees the whole 430ms final delivery wait, including the watch endpoint.
  expect(longestPcmWait(r['deliveries'] as PcmDelivery[], 10_000, 10_500)).toBe(430);
  expect(r['heartbeats']).toHaveLength(2);
  expect(r['packetDropped']).toBe(0);
  expect(r['heartbeatDropped']).toBe(0);
});

it('keeps both receiver clock domains and reports a utility heartbeat stall independently of sound duration', () => {
  const o = observer();
  o.send('clock');
  expect(o.sent.at(-1)).toEqual({ kind: 'clock', wall: 10_000, mono: 100, timeOrigin: 9900 });
  o.send('begin');
  o.at(5);
  o.pulse();
  o.at(57.916291);
  o.pulse();
  o.packet(1);
  const r = o.result();
  const beats = r['heartbeats'] as PcmDelivery[];
  const [first, last] = beats;
  if (!first || !last) throw new Error('Missing observed heartbeats');
  expect(last.mono - first.mono).toBeCloseTo(52.916291, 6);
  expect(r['frames']).toBe(480);
  expect(r['timeOrigin']).toBe(9900);
});

it('bounds supplemental traces, exposes dropped observations, and never caps the original native frame counter', () => {
  const o = observer();
  o.send('begin');
  for (let i = 1; i <= 4100; i++) {
    o.at(i);
    o.pulse();
    o.packet(i);
  }
  const r = o.result();
  expect(r['packets']).toHaveLength(4096);
  expect(r['heartbeats']).toHaveLength(4096);
  expect(r['packetDropped']).toBe(4);
  expect(r['heartbeatDropped']).toBe(4);
  expect(r['frames']).toBe(4100 * 480);
  o.send('begin');
  const fresh = o.result();
  expect(fresh['packets']).toEqual([]);
  expect(fresh['heartbeats']).toEqual([]);
  expect(fresh['packetDropped']).toBe(0);
  expect(fresh['heartbeatDropped']).toBe(0);
  expect(fresh['frames']).toBe(0);
});

it('retains a forced native begin-reply delay in the original first delivery wait', () => {
  const delay = 43.48175;
  const o = observer(delay);
  o.send('begin');
  o.packet(1);
  for (let at = 50; at <= 500; at += 10) {
    o.at(at);
    o.packet(at);
  }
  const result = o.result();
  expect(result['beginReply']).toEqual({
    before: { wall: 10_000, mono: 100 },
    after: { wall: 10_000 + delay, mono: 100 + delay },
  });
  const wait = longestPcmWait(result['deliveries'] as PcmDelivery[], 10_010, 10_500);
  expect(wait).toBeCloseTo(delay, 6);
  expect(wait).toBeGreaterThan(1000 / 30);
  expect(result['elapsed']).toBe(500);
  expect(result['frames']).toBe(47 * 480);
});
