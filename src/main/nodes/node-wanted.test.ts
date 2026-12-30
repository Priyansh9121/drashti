import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MediaWant } from '../../shared/nodes/nodes';
import { controllerTest } from './controller-testing';

/* What a node should copy, told after a change of the show without holding the show (alpha.33). */

const file = (id: string): MediaWant => ({ id, sha256: 'a'.repeat(64), bytes: 1, ext: 'jpg' });

/** A Main whose lists are read only when the test lets them be. */
function main() {
  const reads: ((id: string) => void)[] = [];
  const wanted = vi.fn(() => [file('at-once')]);
  const h = controllerTest(
    {},
    {
      lists: {
        wanted,
        wantedSoon: () =>
          new Promise((resolve) => {
            reads.push((id) => {
              resolve([file(id)]);
            });
          }),
      },
    },
  );
  const told = () => h.messages.flatMap((m) => (m.type === 'media' ? m.wanted.map((w) => w.id) : []));
  return { h, reads, wanted, told };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('what a node copies, after a change of the show', () => {
  it('is never read on the press itself, and a change that comes meanwhile is followed next', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { h, reads, wanted, told } = main();
    // As the link starts: at once, so a node that comes back is known.
    expect(told()).toEqual(['at-once']);
    wanted.mockClear();
    h.engine.dispatch({ type: 'setBlackout', on: true });
    vi.advanceTimersByTime(500);
    expect(reads).toHaveLength(1);
    h.engine.dispatch({ type: 'setBlackout', on: false });
    vi.advanceTimersByTime(5000);
    // One list at a time, however long it takes.
    expect(reads).toHaveLength(1);
    reads[0]?.('first');
    await vi.waitFor(() => expect(told()).toEqual(['at-once', 'first']));
    vi.advanceTimersByTime(500);
    expect(reads).toHaveLength(2);
    reads[1]?.('second');
    await vi.waitFor(() => expect(told()).toEqual(['at-once', 'first', 'second']));
    vi.advanceTimersByTime(5000);
    expect(reads).toHaveLength(2);
    expect(wanted).not.toHaveBeenCalled();
    await h.close();
  });

  it('is dropped when a newer one was sent meanwhile, or when Drashti quits', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { h, reads, told } = main();
    h.engine.dispatch({ type: 'setBlackout', on: true });
    vi.advanceTimersByTime(500);
    h.service.setEverything(h.node.id, true);
    reads[0]?.('older');
    await new Promise(setImmediate);
    expect(told()).toEqual(['at-once']);
    h.engine.dispatch({ type: 'setBlackout', on: false });
    vi.advanceTimersByTime(500);
    await h.close();
    reads[1]?.('too late');
    await new Promise(setImmediate);
    expect(told()).toEqual(['at-once']);
  });

  it('is told again when the link stopped by itself and starts again', async () => {
    const lists: MediaWant[][] = [];
    let stops: (code: number) => void = () => undefined;
    const h = controllerTest(
      {},
      {
        lists: {
          wanted: () => [file('same')],
          spawn: () => ({
            send: (m) => {
              if (m.type === 'media') lists.push(m.wanted);
            },
            onMessage: () => undefined,
            onExit: (listener) => {
              stops = listener;
            },
            kill: () => undefined,
          }),
        },
      },
    );
    expect(lists).toEqual([[file('same')]]);
    stops(1);
    // It starts a second later.
    await vi.waitFor(() => expect(lists).toEqual([[file('same')], [file('same')]]), { timeout: 5000 });
    void h.service.close();
  });
});
