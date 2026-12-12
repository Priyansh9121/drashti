import { describe, expect, it } from 'vitest';
import { isOpeningSound, OpeningSoundSeen, SEEN_KEPT } from './opening-sound-seen';

const SHA = 'a'.repeat(64);
const SOUND = `drashti-media://opening-sound/${SHA}`;

/** A clock the test moves (ms). */
function clock(start = 1000): { now: () => number; move: (ms: number) => void } {
  let t = start;
  return {
    now: () => t,
    move: (ms) => {
      t += ms;
    },
  };
}

describe('the opening sound’s requests as Main saw them (tests only, P10’s evidence)', () => {
  it('knows the opening sound’s address, and only it', () => {
    expect(isOpeningSound(SOUND)).toBe(true);
    expect(isOpeningSound('drashti-media://opening-sound/not-a-sha')).toBe(true);
    expect(isOpeningSound('drashti-media://opening-default/photo')).toBe(false);
    expect(isOpeningSound('drashti-media://media/abc')).toBe(false);
    expect(isOpeningSound('https://opening-sound/x')).toBe(false);
    expect(isOpeningSound('not a url')).toBe(false);
  });

  it('counts each one, with when it came, how long Main took and its status; the request is answered as it was', async () => {
    const c = clock(1000.4);
    const seen = new OpeningSoundSeen(c.now);
    const answer = new Response('bytes', { status: 206 });
    const serve = seen.watch(() => {
      c.move(12.6);
      return Promise.resolve(answer);
    });
    expect(seen.read()).toEqual({ n: 0, now: 1000, asks: [] });
    const got = await serve(new Request(SOUND));
    expect(got).toBe(answer);
    c.move(100);
    expect(seen.read()).toEqual({ n: 1, now: 1113, asks: [[1000, 13, 206]] });
  });

  it('counts the bridge’s answers for the sound’s bytes too (alpha.28, Web Audio): 200 with bytes, 404 with none, 0 if reading threw', async () => {
    const c = clock(500);
    const seen = new OpeningSoundSeen(c.now);
    const bytes = Uint8Array.from([1, 2, 3]);
    expect(
      await seen.answer(() => {
        c.move(4);
        return Promise.resolve(bytes);
      }),
    ).toBe(bytes);
    expect(await seen.answer(() => Promise.resolve(null))).toBeNull();
    await expect(seen.answer(() => Promise.reject(new Error('placeholder')))).rejects.toThrow('placeholder');
    expect(seen.read()).toEqual({
      n: 3,
      now: 504,
      asks: [
        [500, 4, 200],
        [504, 0, 404],
        [504, 0, 0],
      ],
    });
  });

  it('says a request Main has not answered yet, and a refusal’s status', async () => {
    const c = clock(0);
    const seen = new OpeningSoundSeen(c.now);
    let answer: (r: Response) => void = () => undefined;
    const waiting = seen.watch(() => new Promise<Response>((resolve) => (answer = resolve)))(
      new Request(SOUND),
    );
    expect(seen.read().asks).toEqual([[0, null, null]]);
    c.move(40);
    answer(new Response(null, { status: 404 }));
    expect((await waiting).status).toBe(404);
    expect(seen.read().asks).toEqual([[0, 40, 404]]);
  });

  it('a handler that throws: said as status 0, and the error still reaches Chromium', async () => {
    const seen = new OpeningSoundSeen(clock(5).now);
    const boom = new Error('boom');
    await expect(seen.watch(() => Promise.reject(boom))(new Request(SOUND))).rejects.toBe(boom);
    expect(seen.read()).toEqual({ n: 1, now: 5, asks: [[5, 0, 0]] });
  });

  it('never counts another media request, which goes on as it was', async () => {
    const seen = new OpeningSoundSeen(clock().now);
    const answer = new Response('photo');
    const got = await seen.watch(() => Promise.resolve(answer))(new Request('drashti-media://media/abc'));
    expect(got).toBe(answer);
    expect(seen.read()).toEqual({ n: 0, now: 1000, asks: [] });
  });

  it('keeps the first ones with their times and only counts the rest; a read is a copy', async () => {
    const c = clock(0);
    const seen = new OpeningSoundSeen(c.now);
    const serve = seen.watch(() => Promise.resolve(new Response('x', { status: 200 })));
    for (let i = 0; i < SEEN_KEPT + 3; i++) {
      await serve(new Request(SOUND));
      c.move(10);
    }
    const read = seen.read();
    expect(read.n).toBe(SEEN_KEPT + 3);
    expect(read.asks).toHaveLength(SEEN_KEPT);
    expect(read.asks[0]).toEqual([0, 0, 200]);
    expect(read.asks.at(-1)).toEqual([10 * (SEEN_KEPT - 1), 0, 200]);
    (read.asks[0] as unknown as number[])[2] = 999;
    expect(seen.read().asks[0]).toEqual([0, 0, 200]);
  });
});
