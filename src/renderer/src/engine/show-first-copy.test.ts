import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineMessage } from '../../../shared/engine/protocol';
import { ENGINE_STATE_VERSION, initialEngineState, type EngineState } from '../../../shared/engine/state';

/*
 * A window's first copy of the show was taken for a change of it: nothing in the window moved for its first 0.8 s
 * (alpha.31, 23 Dec). Placeholder states only.
 */
describe('the first copy a window gets of the show', () => {
  let send: (message: EngineMessage) => void = () => undefined;
  let quiet: () => boolean = () => false;
  const told = vi.fn();
  const copy = (rev: number, change: Partial<EngineState> = {}) => {
    send({
      kind: 'snapshot',
      version: ENGINE_STATE_VERSION,
      rev,
      state: { ...initialEngineState(), ...change },
      sentAt: 0,
      session: 'placeholder-run',
    });
  };
  beforeEach(async () => {
    vi.resetModules();
    told.mockReset();
    const { connectEngineSource } = await import('./engine-store');
    const { onShowChanged } = await import('./show-changed');
    quiet = (await import('./show-quiet')).showQuiet;
    onShowChanged(told);
    connectEngineSource({
      onMessage: (listener) => {
        send = listener;
      },
      resync: vi.fn(),
    });
  });

  it('is no change of it with nothing up: the window may move from its first moment', () => {
    copy(1);
    expect(told).not.toHaveBeenCalled();
    expect(quiet()).toBe(true);
  });

  it('is one with something up in it', () => {
    const { layers } = initialEngineState();
    const message = { id: 'placeholder' } as unknown as EngineState['layers']['messages'][number];
    copy(1, { layers: { ...layers, messages: [message] } });
    expect(told).toHaveBeenCalledOnce();
    expect(quiet()).toBe(false);
  });

  it('is one with Black-out on', () => {
    copy(1, { blackout: true });
    expect(told).toHaveBeenCalledOnce();
    expect(quiet()).toBe(false);
  });

  it('and every copy after it is one, whatever is in it', () => {
    copy(1);
    copy(2);
    expect(told).toHaveBeenCalledOnce();
    expect(quiet()).toBe(false);
  });
});
