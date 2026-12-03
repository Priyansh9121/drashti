import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerHost } from '../server';
import type { FromNetworkWorker } from './protocol';
import { runNetworkWorker } from './run';

/*
 * The network worker's questions to the main process (pairsafe27 858-B, the :858 hang): a question Main does not answer
 * in 10 s is answered "Drashti is busy: try again." for it. For a pairing that is not the end of it: Main may still
 * finish the pairing late, using up the code and listing a device whose token nobody holds, while the device was told
 * to try again. So when the worker gives up on a pairing, it says so to Main, which undoes it
 * (network-service.test.ts has Main's side). The worker's server is a stand-in here; placeholder codes only.
 */

const seen = vi.hoisted(() => ({ host: null as ServerHost | null }));
vi.mock('../server', () => ({
  NetworkServer: class {
    readonly host: ServerHost;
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

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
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
