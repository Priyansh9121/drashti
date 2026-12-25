import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EngineMessage, EngineSnapshotMessage, PatchOp } from '../../../shared/engine/protocol';
import { ENGINE_STATE_VERSION, initialEngineState } from '../../../shared/engine/state';
import { connectEngineSource, useEngine } from './engine-store';

/*
 * A page's copy of the show (Session 53), as a phone's or a tablet's keeps it from the network's feed: a page left
 * open while Drashti restarts takes the new run's state, though its revisions start again from 0, and keeps which
 * run its revision counts in, for its Next to say. Placeholder states only.
 */

const run = (rev: number, session: string, blackout: boolean): EngineSnapshotMessage => ({
  kind: 'snapshot',
  version: ENGINE_STATE_VERSION,
  rev,
  state: { ...initialEngineState(), blackout },
  sentAt: 0,
  session,
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a page’s copy of the show', () => {
  it('follows a new run of the engine whatever its revision, and keeps which run it is', () => {
    let send: (message: EngineMessage) => void = () => undefined;
    let resyncs = 0;
    connectEngineSource({
      onMessage: (listener) => {
        send = listener;
      },
      resync: () => {
        resyncs++;
      },
    });
    send(run(57, 'placeholder-run-1', false));
    expect(useEngine.getState()).toMatchObject({ rev: 57, session: 'placeholder-run-1', connected: true });
    // Drashti restarted: the new run, a few revisions in.
    send(run(3, 'placeholder-run-2', true));
    expect(useEngine.getState()).toMatchObject({ rev: 3, session: 'placeholder-run-2' });
    expect(useEngine.getState().state?.blackout).toBe(true);
    // Its changes follow on.
    send({
      kind: 'patch',
      version: ENGINE_STATE_VERSION,
      baseRev: 3,
      rev: 4,
      ops: [{ path: ['blackout'], value: false }],
      sentAt: 0,
    });
    expect(useEngine.getState()).toMatchObject({ rev: 4, session: 'placeholder-run-2' });
    expect(useEngine.getState().state?.blackout).toBe(false);
    expect(resyncs).toBe(0);
  });

  it('draws nothing for the engine’s word of the time, however often it comes, on Windows too (alpha.31)', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance'] });
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/152.0.0.0' });
    vi.resetModules();
    const { connectEngineSource, useEngine } = await import('./engine-store');
    const { onClockJump, waitForClockWord } = await import('../render/timer/clock');
    const { onShowChanged } = await import('./show-changed');
    waitForClockWord();
    let send: (message: EngineMessage) => void = () => undefined;
    const resync = vi.fn();
    connectEngineSource({ onMessage: (listener) => (send = listener), resync });
    send({ ...run(7, 'placeholder-run-4', false), sentAt: Date.now() });
    const drawnAgain = vi.fn();
    const offs = [useEngine.subscribe(drawnAgain), onClockJump(drawnAgain), onShowChanged(drawnAgain)];
    const patch = (rev: number, ops: PatchOp[], sentAt: number) =>
      send({ kind: 'patch', version: ENGINE_STATE_VERSION, baseRev: 7, rev, ops, sentAt });
    // Four hours of them, every 8 s, each a little late.
    for (let i = 0; i < 1800; i += 1) {
      vi.advanceTimersByTime(8000);
      patch(7, [], Date.now() - (i % 60));
    }
    expect(drawnAgain).not.toHaveBeenCalled();
    expect(resync).not.toHaveBeenCalled();
    // A change of the show does draw, and is told to both who wait for one.
    patch(8, [{ path: ['blackout'], value: true }], Date.now());
    expect(drawnAgain).toHaveBeenCalledTimes(2);
    for (const off of offs) off();
  });

  it('has what goes by the time of day drawn again at once when Main’s clock was set, by the show’s new state (alpha.31)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.resetModules();
    const { connectEngineSource, useEngine } = await import('./engine-store');
    const { engineNow, onClockJump } = await import('../render/timer/clock');
    const { wallAhead } = await import('../../../shared/messages-and-timers/wall-clock');
    let send: (message: EngineMessage) => void = () => undefined;
    connectEngineSource({
      onMessage: (listener) => {
        send = listener;
      },
      resync: () => undefined,
    });
    send(run(1, 'placeholder-run-3', false));
    const drawn: { at: number; blackout: boolean | undefined }[] = [];
    const off = onClockJump(() =>
      drawn.push({ at: engineNow() + wallAhead(), blackout: useEngine.getState().state?.blackout }),
    );
    let rev = 1;
    let clockSet = 0;
    const change = (blackout: boolean) =>
      send({
        kind: 'patch',
        version: ENGINE_STATE_VERSION,
        baseRev: rev,
        rev: ++rev,
        ops: [{ path: ['blackout'], value: blackout }],
        sentAt: Date.now(),
        clockSet,
      });
    change(true);
    expect(drawn).toEqual([]);
    for (const by of [-3_600_000, 86_400_000]) {
      const at = Date.now() + by;
      vi.setSystemTime(at);
      clockSet += by;
      change(by < 0);
      change(by < 0);
      expect(drawn.splice(0), 'once, with the show as it is then').toEqual([{ at, blackout: by < 0 }]);
    }
    off();
  });
});
