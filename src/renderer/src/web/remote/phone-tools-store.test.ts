import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { READ_AGAIN_MS } from '../read-again';
import type * as PhoneTools from './phone-tools-store';

/*
 * The presentations of a long playlist's rows on a phone (alpha.31): asked for all at once, those past the 66th were
 * refused, and their rows said "could not be read now" until the page was opened again.
 */
const feed = vi.hoisted(() => ({ state: 'online' }));
vi.mock('../feed', () => ({ onOnline: () => () => undefined, useFeed: { getState: () => feed } }));

const rows = (count: number, from = 1): PlaylistItemInfo[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `row-${from + i}`,
    kind: 'presentation',
    label: `Placeholder ${from + i}`,
    presentationId: `${from + i}`,
    presentationName: `Placeholder ${from + i}`,
    order: { mode: 'presentation' },
    arrangementName: null,
    timers: [],
    phonePlays: true,
  }));

let tools: typeof PhoneTools;
/** The presentations asked for, in order, and how each is answered now. */
let reads: string[];
let status: (id: string) => number;
let reading: number;
let atOnce: number;
/** What Drashti lets one phone ask, its presses with its reads (src/main/network/server/server.ts, perDevice). */
let left: { asks: number; at: number };
const allowed = () => {
  const now = performance.now();
  left = { asks: Math.min(40, left.asks + ((now - left.at) / 1000) * 20), at: now };
  if (left.asks < 1) return false;
  left.asks -= 1;
  return true;
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  feed.state = 'online';
  reads = [];
  status = () => 200;
  reading = atOnce = 0;
  left = { asks: 40, at: performance.now() };
  vi.stubGlobal('fetch', async (url: string) => {
    const id = url.slice('/api/v1/presentations/'.length);
    reads.push(id);
    atOnce = Math.max(atOnce, ++reading);
    await new Promise((resolve) => setTimeout(resolve, 5));
    reading--;
    const says = allowed() ? status(id) : 429;
    return new Response(JSON.stringify({ ok: says === 200, presentation: { id } }), { status: says });
  });
  tools = await import('./phone-tools-store');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const docs = () => tools.usePhoneTools.getState().docs;

it('150 rows: every one read, in their order and a few at a time, and this phone’s own Next is never refused', async () => {
  tools.readDocsFor(rows(150));
  const refused = [];
  for (let ms = 0; ms < 12_000; ms += 250) {
    await vi.advanceTimersByTimeAsync(250);
    if (!allowed()) refused.push(ms);
  }
  expect([...docs().values()].filter((doc) => doc !== null)).toHaveLength(150);
  expect(refused).toEqual([]);
  expect(reads).toEqual(rows(150).map((_, i) => `${i + 1}`));
  expect(atOnce).toBe(2);
});

it('the row the person opens is read before the others still waiting', async () => {
  const items = rows(100);
  tools.readDocsFor(items);
  await vi.advanceTimersByTimeAsync(20);
  tools.readFirst(items[89]);
  const before = reads.length;
  await vi.advanceTimersByTimeAsync(20);
  expect(reads[before]).toBe('90');
  await vi.advanceTimersByTimeAsync(12_000);
  expect(reads).toHaveLength(100);
});

it('one that could not be had for now is asked for again until it is; never one that is gone, or with the feed down', async () => {
  let busy = true;
  status = (id) => (id === '3' ? 404 : id === '1' ? 200 : busy ? 503 : 200);
  tools.readDocsFor(rows(4));
  await vi.advanceTimersByTimeAsync(READ_AGAIN_MS * 3.5);
  expect(docs().get('2')).toBeNull();
  expect(reads.filter((id) => id === '2')).toHaveLength(3);
  feed.state = 'offline';
  await vi.advanceTimersByTimeAsync(READ_AGAIN_MS * 9);
  expect(reads.filter((id) => id === '2')).toHaveLength(3);
  // The next connection lets go of every row, and they are read afresh.
  feed.state = 'online';
  tools.forgetDocs();
  tools.readDocsFor(rows(4));
  await vi.advanceTimersByTimeAsync(20);
  busy = false;
  reads = [];
  await vi.advanceTimersByTimeAsync(READ_AGAIN_MS * 3);
  expect(reads).toEqual(['2', '4']);
  expect([...docs().values()].map((doc) => doc?.id ?? null).sort()).toEqual(['1', '2', '4', null]);
});

it('a broken one is asked for less and less often, and holds back no other', async () => {
  status = (id) => (id === '1' ? 500 : 200);
  tools.readDocsFor(rows(1));
  await vi.advanceTimersByTimeAsync(60 * 60_000);
  // 3, 6, 12, 24, 48 s, then once a minute.
  expect(reads.length).toBeLessThan(67);
  expect(reads.length).toBeGreaterThan(60);
  status = (id) => (id === '1' || reads.filter((read) => read === id).length === 1 ? 500 : 200);
  tools.readDocsFor(rows(2));
  await vi.advanceTimersByTimeAsync(READ_AGAIN_MS * 1.5);
  expect(docs().get('2')).toMatchObject({ id: '2' });
});

it('let go while they wait (Simple Mode, another connection): none of them is asked for', async () => {
  let may = true;
  tools.gateDocs(() => may);
  tools.readDocsFor(rows(100));
  await vi.advanceTimersByTimeAsync(2);
  may = false;
  await vi.advanceTimersByTimeAsync(5000);
  expect(reads).toEqual(['1', '2']);
  tools.forgetDocs();
  may = true;
  tools.readDocsFor(rows(3, 200));
  await vi.advanceTimersByTimeAsync(5000);
  expect(reads.slice(2)).toEqual(['200', '201', '202']);
  expect(docs().size).toBe(3);
});
