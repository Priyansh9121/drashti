import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToDevice } from '../../../shared/phones/network';
import type * as Feed from './feed';

/*
 * A phone whose Wi-Fi broke, or that slept (alpha.31's hard tests): its WebSocket still says it is open, and nothing
 * comes any more. The page finds out by itself, and never says "Connected" over an old slide.
 */

class FakeSocket {
  static readonly OPEN = 1;
  static made: FakeSocket[] = [];
  /** The Wi-Fi: what is sent while it is away is not answered, and nobody is told. */
  static away = false;
  readyState = FakeSocket.OPEN;
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor() {
    FakeSocket.made.push(this);
    if (!FakeSocket.away) setTimeout(() => this.onopen?.(), 20);
  }
  send(text: string): void {
    if (FakeSocket.away || this.closed) return;
    const said = JSON.parse(text) as { type: string; t0: number };
    setTimeout(() => {
      if (said.type === 'hello')
        this.hear({ type: 'welcome', device: { name: 'Placeholder phone', kind: 'remote' } });
      if (said.type === 'clock') this.hear({ type: 'clock', t0: said.t0, server: Date.now() });
    }, 20);
  }
  /** As a browser's on a dead connection: its closing waits for an answer that never comes, so no onclose. */
  close(): void {
    this.closed = true;
  }
  hear(message: ToDevice): void {
    if (!FakeSocket.away && !this.closed) this.onmessage?.({ data: JSON.stringify(message) });
  }
}

class Page extends EventTarget {
  visibilityState: 'visible' | 'hidden' = 'visible';
  show(state: 'visible' | 'hidden'): void {
    this.visibilityState = state;
    this.dispatchEvent(new Event('visibilitychange'));
  }
}

let feed: typeof Feed;
let page: Page;

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  FakeSocket.made = [];
  FakeSocket.away = false;
  page = new Page();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('location', {
    host: 'drashti.test:8740',
    protocol: 'http:',
    replace: vi.fn(),
    reload: vi.fn(),
  });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', page);
  vi.stubGlobal('localStorage', {
    getItem: () => JSON.stringify({ token: 'placeholder-token', name: 'Placeholder phone', kind: 'remote' }),
    setItem: () => undefined,
    removeItem: () => undefined,
  });
  feed = await import('./feed');
  feed.startFeed();
  vi.advanceTimersByTime(1000);
  expect(feed.useFeed.getState().state).toBe('online');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('what a page asked for as its Wi-Fi broke (alpha.33)', () => {
  /** A request that went out without Wi-Fi gets no answer, and nobody is told: the browser waits on for minutes. */
  const asked: string[] = [];
  beforeEach(() => {
    asked.length = 0;
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      asked.push(url);
      return new Promise<Response>((answer, fail) => {
        if (!FakeSocket.away) setTimeout(() => answer(new Response('{"ok":true}')), 20);
        init?.signal?.addEventListener('abort', () => fail(new DOMException('Aborted', 'AbortError')));
      });
    });
  });
  const breakAndCome = async () => {
    await vi.advanceTimersByTimeAsync(45_000);
    FakeSocket.away = false;
    await vi.advanceTimersByTimeAsync(9000);
    expect(feed.useFeed.getState().state).toBe('online');
  };

  it('its lists: had as soon as it is connected again', async () => {
    const { api } = await import('./device');
    let answer: unknown = null;
    FakeSocket.away = true;
    void api('/api/v1/hall').then((r) => (answer = r));
    await breakAndCome();
    expect(answer, 'it says Connected, and still waits for what it asked before').toMatchObject({ ok: true });
  });

  it('its pictures: three on their way hold up no other', async () => {
    const { networkPreviews } = await import('./previews');
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:placeholder');
    const pictures = networkPreviews();
    const had: string[] = [];
    FakeSocket.away = true;
    for (const id of ['a', 'b', 'c']) void pictures.load(id, 320).then((url) => url && had.push(id));
    await breakAndCome();
    void pictures.load('live', 320).then((url) => url && had.push('live'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(had.sort()).toEqual(['a', 'b', 'c', 'live']);
  });

  it('its lists and pictures, broken off in the middle: had as soon as it is connected again', async () => {
    const { api } = await import('./device');
    const { networkPreviews } = await import('./previews');
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:placeholder');
    // The first of each begins to come, and its rest never does.
    const begun = new Set<string>();
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      if (begun.has(url)) return Promise.resolve(new Response('{"ok":true}'));
      begun.add(url);
      const rest = () =>
        new Promise<never>((_, fail) => {
          init?.signal?.addEventListener('abort', () => fail(new DOMException('Aborted', 'AbortError')));
        });
      return Promise.resolve({ ok: true, status: 200, json: rest, blob: rest });
    });
    let answer: unknown = null;
    let picture: string | null = null;
    FakeSocket.away = true;
    void api('/api/v1/hall').then((r) => (answer = r));
    void networkPreviews()
      .load('a', 320)
      .then((url) => (picture = url));
    await breakAndCome();
    expect(answer).toMatchObject({ ok: true });
    expect(picture).toBe('blob:placeholder');
  });

  it('a press is never sent twice by the page itself', async () => {
    const { api } = await import('./device');
    FakeSocket.away = true;
    void api('/api/v1/trigger/next', { method: 'POST', body: { rev: 1 } });
    await breakAndCome();
    expect(asked).toEqual(['/api/v1/trigger/next']);
  });

  it('a slow answer over a good connection is waited for, and asked for once', async () => {
    const { api } = await import('./device');
    FakeSocket.away = true;
    void api('/api/v1/hall');
    FakeSocket.away = false;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(asked).toEqual(['/api/v1/hall']);
  });
});

describe('a phone whose connection died without a word', () => {
  it('says so within 15 seconds, and is back within seconds of the Wi-Fi', () => {
    FakeSocket.away = true;
    vi.advanceTimersByTime(15_000);
    expect(feed.useFeed.getState().state, 'it says Connected over an old slide').not.toBe('online');
    vi.advanceTimersByTime(20_000);
    FakeSocket.away = false;
    vi.advanceTimersByTime(24_000);
    expect(feed.useFeed.getState().state).toBe('online');
  });

  it('has the show again within 6 seconds of waking, though its old connection still looks open', () => {
    page.show('hidden');
    // Asleep: Drashti let its feed go, and the phone was never told.
    FakeSocket.away = true;
    vi.advanceTimersByTime(100);
    const asleep = FakeSocket.made.at(-1);
    if (asleep) asleep.closed = true;
    FakeSocket.away = false;
    page.show('visible');
    vi.advanceTimersByTime(6000);
    expect(FakeSocket.made.length, 'it went on with the connection it had before it slept').toBe(2);
    expect(feed.useFeed.getState().state).toBe('online');
  });

  it('is let connect over a slow Wi-Fi, though it is put away and looked at again meanwhile', () => {
    FakeSocket.away = true;
    vi.advanceTimersByTime(15_000);
    // The next connection is under way, and takes ten seconds.
    const connecting = FakeSocket.made.at(-1);
    const made = FakeSocket.made.length;
    vi.advanceTimersByTime(1000);
    page.show('hidden');
    page.show('visible');
    vi.advanceTimersByTime(9000);
    expect(FakeSocket.made.length, 'the connection under way was cut off').toBe(made);
    FakeSocket.away = false;
    connecting?.onopen?.();
    vi.advanceTimersByTime(1000);
    expect(feed.useFeed.getState().state).toBe('online');
  });

  it('is let connect over a slow Wi-Fi that takes ten seconds, though it is looked at every six', () => {
    FakeSocket.away = true;
    vi.advanceTimersByTime(15_000);
    const connecting = FakeSocket.made.at(-1);
    const made = FakeSocket.made.length;
    // The next connection has just begun.
    page.show('hidden');
    page.show('visible');
    vi.advanceTimersByTime(6000);
    page.show('hidden');
    page.show('visible');
    vi.advanceTimersByTime(4000);
    expect(FakeSocket.made.length, 'the connection under way was cut off').toBe(made);
    FakeSocket.away = false;
    connecting?.onopen?.();
    vi.advanceTimersByTime(1000);
    expect(feed.useFeed.getState().state, 'not in after 11 seconds').toBe('online');
  });

  // Four seconds until the old connection is let go, and the page's own wait before its next try: two.
  it('put away while it was connecting, and that connection dead, has the show at its first look of 8 seconds', () => {
    FakeSocket.away = true;
    vi.advanceTimersByTime(15_000);
    page.show('hidden');
    vi.advanceTimersByTime(5 * 60_000);
    FakeSocket.away = false;
    page.show('visible');
    vi.advanceTimersByTime(8000);
    expect(feed.useFeed.getState().state, 'it waits for a connection begun minutes ago').toBe('online');
  });

  it('has the show within 7 seconds of the Wi-Fi coming back, though an older connection was still being made', () => {
    FakeSocket.away = true;
    vi.advanceTimersByTime(15_000);
    vi.advanceTimersByTime(1000);
    FakeSocket.away = false;
    window.dispatchEvent(new Event('online'));
    vi.advanceTimersByTime(7000);
    expect(feed.useFeed.getState().state, 'it waits for a connection begun without Wi-Fi').toBe('online');
  });

  it('keeps a good connection through an hour of a quiet show, seen or put away, and through waking', () => {
    vi.advanceTimersByTime(30 * 60_000);
    page.show('hidden');
    vi.advanceTimersByTime(30 * 60_000);
    page.show('visible');
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.made.length).toBe(1);
    expect(feed.useFeed.getState().state).toBe('online');
  });
});
