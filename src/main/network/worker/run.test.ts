import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { killAllLetGo, letGo, letGoCount } from '../../system/let-go';
import { termDeafChild } from '../../testing/processes/term-deaf-child';
import type { NetworkServer, ServerHost } from '../server/server';
import type { FromNetworkWorker } from './protocol';
import { runNetworkWorker } from './run';

/*
 * The network worker's questions to the main process (pairsafe27 858-B, the :858 hang): a question Main does not answer
 * in 10 s is answered "Drashti is busy: try again." for it. For a pairing that is not the end of it: Main may still
 * finish the pairing late, using up the code and listing a device whose token nobody holds, while the device was told
 * to try again. So when the worker gives up on a pairing, it says so to Main, which undoes it
 * (network-service.test.ts has Main's side). The worker's server is a stand-in here; placeholder codes only.
 */

const seen = vi.hoisted(() => ({
  host: null as ServerHost | null,
  stop: vi.fn<NetworkServer['stop']>(),
}));
vi.mock('../server/server', () => ({
  NetworkServer: class {
    readonly host: ServerHost;
    readonly stop = seen.stop;
    constructor(host: ServerHost) {
      this.host = host;
      seen.host = host;
    }
  },
}));

const BUSY = { ok: false, status: 503, message: 'Drashti is busy: try again.' };

function worker() {
  const sent: FromNetworkWorker[] = [];
  const toWorker = runNetworkWorker((m) => sent.push(m));
  const host = seen.host;
  if (!host) throw new Error('no server made');
  const asked = () => sent.filter((m) => m.type === 'ask');
  return { sent, toWorker, host, asked };
}

/** A maker's deadline uses its worker's child handling, or the ordinary letGo used before that was supplied. */
const letGoFor = (host: ServerHost): typeof letGo =>
  (host as ServerHost & { letGo?: typeof letGo }).letGo ?? letGo;

beforeEach(() => {
  vi.useFakeTimers();
  seen.stop.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  killAllLetGo();
  vi.useRealTimers();
});

describe('the network worker stops its children before Main can end it', () => {
  it('kills children let go even when a file keeps stop pending past Main’s 2 s cap', async () => {
    const { sent, toWorker } = worker();
    let finishStop: () => void = () => undefined;
    seen.stop.mockReturnValue(
      new Promise<void>((resolve) => {
        finishStop = resolve;
      }),
    );
    const child = termDeafChild();
    letGo(child);
    expect(child.signals).toEqual(['SIGTERM']);

    toWorker({ type: 'stop', reason: 'network-off' });
    expect(seen.stop).toHaveBeenCalledExactlyOnceWith('network-off');
    // The server's file never closes during Main's existing cap; the child's own 3 s kill is later still.
    await vi.advanceTimersByTimeAsync(2000);
    const signalsAtCap = [...child.signals];
    const keptAtCap = letGoCount();
    const sentAtCap = [...sent];
    finishStop();
    await Promise.resolve();

    expect(signalsAtCap).toEqual(['SIGTERM', 'SIGKILL']);
    expect(keptAtCap).toBe(0);
    expect(sentAtCap).not.toContainEqual({ type: 'stopped' });
    expect(sent).toEqual([{ type: 'stopped' }]);
    expect(child.signals).toEqual(['SIGTERM', 'SIGKILL']);
  });

  it('waits for stop and kills children let go during it before telling Main it stopped', async () => {
    const { sent, toWorker } = worker();
    let finishStop: () => void = () => undefined;
    seen.stop.mockReturnValue(
      new Promise<void>((resolve) => {
        finishStop = resolve;
      }),
    );

    toWorker({ type: 'stop', reason: 'network-off' });
    const child = termDeafChild();
    letGo(child);
    expect(child.signals).toEqual(['SIGTERM']);
    expect(sent).toEqual([]);
    finishStop();
    await Promise.resolve();

    expect(child.signals).toEqual(['SIGTERM', 'SIGKILL']);
    expect(letGoCount()).toBe(0);
    expect(sent).toEqual([{ type: 'stopped' }]);
  });

  it('kills a child first let go 500 ms into a stop that stays pending through Main’s cap', async () => {
    const { sent, toWorker, host } = worker();
    const child = termDeafChild();
    let finishStop: () => void = () => undefined;
    seen.stop.mockImplementation(() => {
      // An existing preview or rendition reaches its deadline while an unrelated file keeps stop pending.
      setTimeout(() => letGoFor(host)(child), 500);
      return new Promise<void>((resolve) => {
        finishStop = resolve;
      });
    });

    toWorker({ type: 'stop', reason: 'network-off' });
    await vi.advanceTimersByTimeAsync(500);
    const signalsAtDeadline = [...child.signals];
    await vi.advanceTimersByTimeAsync(1500);
    const signalsAtCap = [...child.signals];
    const keptAtCap = letGoCount();
    const sentAtCap = [...sent];
    finishStop();
    await Promise.resolve();

    expect(signalsAtDeadline).toContain('SIGKILL');
    expect(signalsAtCap).toEqual(signalsAtDeadline);
    expect(keptAtCap).toBe(0);
    expect(sentAtCap).toEqual([]);
    expect(sent).toEqual([{ type: 'stopped' }]);
  });

  it('keeps a fresh worker’s child handling separate from an older worker’s pending stop', async () => {
    const older = worker();
    let finishStop: () => void = () => undefined;
    seen.stop.mockReturnValue(
      new Promise<void>((resolve) => {
        finishStop = resolve;
      }),
    );
    older.toWorker({ type: 'stop', reason: 'network-off' });

    const fresh = worker();
    const child = termDeafChild();
    const delayed = termDeafChild();
    letGoFor(fresh.host)(child);
    letGoFor(fresh.host)(delayed, 1000);
    const signalsInFreshWorker = [...child.signals];
    const beforeTermDelay = [...delayed.signals];
    await vi.advanceTimersByTimeAsync(1000);
    const afterTermDelay = [...delayed.signals];
    finishStop();
    await Promise.resolve();

    expect(signalsInFreshWorker).toEqual(['SIGTERM']);
    expect(beforeTermDelay).toEqual([]);
    expect(afterTermDelay).toEqual(['SIGTERM']);
  });
});

describe('the network worker gives up on a question Main does not answer in time (pairsafe27 858-B)', () => {
  it('a pairing Main does not answer in 10 s: the device is told to try again, and Main that the worker gave it up', async () => {
    const { sent, toWorker, host, asked } = worker();
    const answer = host.pair('000000', '192.168.1.50');
    const ask = asked()[0];
    expect(ask).toMatchObject({ type: 'ask', question: { kind: 'pair', code: '000000' } });
    if (ask?.type !== 'ask') throw new Error('not asked');
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(answer).resolves.toEqual(BUSY);
    expect(sent).toContainEqual({ type: 'gave-up', id: ask.id });
    // Main's answer comes after all: the device was already told, so it is dropped.
    toWorker({ type: 'answer', id: ask.id, answer: { ok: false, status: 403, message: 'Placeholder' } });
    await expect(answer).resolves.toEqual(BUSY);
  });

  it('a pairing Main answers in time: its answer, and nothing given up', async () => {
    const { sent, toWorker, host, asked } = worker();
    const answer = host.pair('000000', '192.168.1.50');
    const ask = asked()[0];
    if (ask?.type !== 'ask') throw new Error('not asked');
    const late = { ok: false, status: 403, message: 'Placeholder' };
    toWorker({ type: 'answer', id: ask.id, answer: late });
    await expect(answer).resolves.toEqual(late);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sent.filter((m) => m.type === 'gave-up')).toEqual([]);
  });

  it('a request Main does not answer in 10 s is answered busy, and nothing is given up (only a pairing is undone)', async () => {
    const { sent, host } = worker();
    const answer = host.request({
      address: '192.168.1.50',
      deviceId: 'placeholder-device',
      op: 'state',
      args: {},
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(answer).resolves.toEqual({ status: 503, body: { ok: false, message: BUSY.message } });
    expect(sent.filter((m) => m.type === 'gave-up')).toEqual([]);
  });
});

it('a paired phone that asks without end: Main hears that it was seen once a second, and of every other phone (alpha.33)', async () => {
  vi.useRealTimers();
  const { sent, host } = worker();
  const heard = () => sent.flatMap((m) => (m.type === 'seen' ? [m.deviceId] : []));
  for (let i = 0; i < 1000; i++) host.seen('placeholder-greedy');
  host.seen('placeholder-other');
  expect(heard()).toEqual(['placeholder-greedy', 'placeholder-other']);
  await new Promise((resolve) => setTimeout(resolve, 1050));
  host.seen('placeholder-greedy');
  expect(heard()).toHaveLength(3);
});
