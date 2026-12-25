import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ApiAnswer } from './device';
import { READ_AGAIN_MOST_MS, READ_AGAIN_MS, ReadAgain } from './read-again';

/*
 * A read that failed for now asked for again (alpha.31), less and less often while the same thing fails: a whole hall's
 * phones may be asking for one broken presentation for a whole sabha, and each time writes to Drashti's log.
 */
const feed = vi.hoisted(() => ({ online: [] as (() => void)[], state: 'online' }));
vi.mock('./feed', () => ({
  useFeed: { getState: () => feed },
  onOnline: (listener: () => void) => feed.online.push(listener),
}));

const LOST = { ok: false, status: 500, message: 'Placeholder' } as const;
let answer: ApiAnswer<object>;
let asked: number[];
const again = new ReadAgain();
const read = () => {
  asked.push(performance.now());
  again.after(answer, read);
};
/** How long after the one before each was asked, over this long. */
const waits = async (ms: number) => {
  const from = asked.length - 1;
  await vi.advanceTimersByTimeAsync(ms);
  return asked.slice(from + 1).map((at, i) => at - (asked[from + i] ?? 0));
};
beforeEach(() => {
  vi.useFakeTimers();
  again.stop();
  answer = LOST;
  asked = [];
});
afterEach(() => {
  again.stop();
  vi.useRealTimers();
});

it('waits twice as long each time, up to a minute', async () => {
  read();
  expect(await waits(4 * 60_000)).toEqual([3000, 6000, 12_000, 24_000, 48_000, 60_000, 60_000]);
  expect([READ_AGAIN_MS, READ_AGAIN_MOST_MS]).toEqual([3000, 60_000]);
});

it('starts over after a good read, and on a new connection', async () => {
  read();
  await waits(50_000);
  answer = { ok: true };
  read();
  expect(await waits(120_000)).toEqual([]);
  answer = LOST;
  read();
  expect(await waits(10_000)).toEqual([3000, 6000]);
  for (const connected of feed.online) connected();
  read();
  expect(await waits(10_000)).toEqual([3000, 6000]);
});
