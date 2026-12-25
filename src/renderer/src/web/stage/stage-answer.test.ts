import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { NetworkChange } from '../../../../shared/phones/network';
import { READ_AGAIN_MS } from '../read-again';
import { followStage } from './stage-answer';

/*
 * What a tablet on the stage is told beside the show (alpha.31): a read lost as it opened left it with every language, a
 * black hall box and its own clock until the screens changed.
 */
const feed = vi.hoisted(() => ({
  online: new Set<() => void>(),
  changed: new Set<(what: NetworkChange) => void>(),
  state: 'online',
}));
vi.mock('../feed', () => {
  const on =
    <T>(listeners: Set<T>) =>
    (listener: T) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    };
  return {
    onOnline: on(feed.online),
    onListsChanged: on(feed.changed),
    useFeed: { getState: () => ({ state: feed.state }) },
  };
});

const told = { ok: true, groupId: 'g-stage', clock: null, hall: null };
const fetcher = vi.fn<typeof fetch>();
const says = (status: number) =>
  fetcher.mockImplementation(() =>
    status === 0
      ? Promise.reject(new TypeError('Placeholder: not reached'))
      : Promise.resolve(new Response(JSON.stringify(status === 200 ? told : { ok: false }), { status })),
  );

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetcher);
  fetcher.mockReset();
  feed.state = 'online';
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([0, 429, 500, 503])('a first read lost (%i) is asked for again until it is there', async (status) => {
  const heard = vi.fn();
  const leave = followStage(heard);
  says(status);
  for (const connected of feed.online) connected();
  await vi.advanceTimersByTimeAsync(READ_AGAIN_MS * 1.5);
  expect(heard).not.toHaveBeenCalled();
  says(200);
  await vi.advanceTimersByTimeAsync(READ_AGAIN_MS * 2);
  expect(heard).toHaveBeenCalledExactlyOnceWith(told);
  leave();
});

it('never again after Drashti’s own no, with the feed down, or once the page is left', async () => {
  const before = feed.online.size;
  const leave = followStage(() => undefined);
  const connect = async (status: number) => {
    says(status);
    for (const connected of feed.online) connected();
    await vi.advanceTimersByTimeAsync(0);
    fetcher.mockClear();
  };
  await connect(403);
  await vi.advanceTimersByTimeAsync(READ_AGAIN_MS * 3);
  expect(fetcher).not.toHaveBeenCalled();
  await connect(503);
  feed.state = 'offline';
  await vi.advanceTimersByTimeAsync(READ_AGAIN_MS * 3);
  expect(fetcher).not.toHaveBeenCalled();
  feed.state = 'online';
  await connect(503);
  leave();
  await vi.advanceTimersByTimeAsync(READ_AGAIN_MS * 3);
  expect(fetcher).not.toHaveBeenCalled();
  expect([feed.online.size, feed.changed.size]).toEqual([before, 0]);
});
