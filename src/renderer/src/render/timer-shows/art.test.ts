import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIMER_SHOWS } from '../../../../shared/messages-and-timers/timer-look';
import type * as Art from './art';

/** What was asked for, what was let go, and the files that do not come. */
let asked: string[] = [];
let closed: string[] = [];
const missing = new Set<string>();
let art: typeof Art;

beforeEach(async () => {
  asked = [];
  closed = [];
  missing.clear();
  vi.stubGlobal('fetch', (src: string) => {
    asked.push(src);
    return missing.has(src)
      ? Promise.reject(new Error('no such file'))
      : Promise.resolve({ blob: () => Promise.resolve({ src }) });
  });
  vi.stubGlobal(
    'Image',
    class {
      src = '';
      decode = () => (this.src.startsWith('data:') ? Promise.resolve() : Promise.reject(new Error('held')));
    },
  );
  vi.stubGlobal('createImageBitmap', ({ src }: { src: string }) =>
    Promise.resolve({ src, width: 8, height: 4, close: () => closed.push(src) }),
  );
  vi.resetModules();
  art = await import('./art');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const [a, b, c, d] = TIMER_SHOWS;

describe('the rendered pictures of an animated timer', () => {
  it('are here once all are decoded, asked for once however many wait', async () => {
    const own = art.art(a, { body: 'body.webp', eyes: 'eyes.webp' });
    expect(art.artHere(a)).toBe(false);
    expect(own.body.width).toBe(1);
    await Promise.all([art.loadArt(a), art.loadArt(a)]);
    expect(art.artHere(a)).toBe(true);
    expect(own).toMatchObject({ body: { src: 'body.webp' }, eyes: { src: 'eyes.webp' } });
    expect(asked).toEqual(['body.webp', 'eyes.webp']);
  });

  it('a small one that is written in the script is decoded without asking for it', async () => {
    const own = art.art(a, { body: 'body.webp', dot: 'data:image/webp;base64,AA' });
    await art.loadArt(a);
    expect(own).toMatchObject({ body: { src: 'body.webp' }, dot: { src: 'data:image/webp;base64,AA' } });
    expect(asked).toEqual(['body.webp']);
  });

  it('with something more to make ready is here only once that is done, and lets go of it with its pictures', async () => {
    let done = (): void => undefined;
    const ready = vi.fn(() => new Promise<void>((resolve) => (done = resolve)));
    const letGo = vi.fn();
    art.art(a, { body: 'body.webp' }, { ready, letGo });
    const coming = art.loadArt(a);
    await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
    expect(art.artHere(a)).toBe(false);
    done();
    await coming;
    expect(art.artHere(a)).toBe(true);
    expect(letGo).not.toHaveBeenCalled();
    art.letGoArt(() => false);
    expect(letGo).toHaveBeenCalledOnce();
    // Not here any more, there is nothing to let go a second time.
    art.letGoArt(() => false);
    expect(letGo).toHaveBeenCalledOnce();
    expect(closed).toEqual(['body.webp']);
  });

  it('those that only the chip draws from are let go once it has them', async () => {
    const ready = vi.fn(() => Promise.resolve());
    const own = art.art(a, { clouds: 'clouds.webp', still: 'still.webp' }, { ready, letGo: vi.fn() }, [
      'still',
    ]);
    art.art(b, { whole: 'whole.webp', map: 'map.webp' }, { ready, letGo: vi.fn() });
    await art.loadArt(a);
    expect(closed).toEqual(['clouds.webp']);
    expect(own.still).toMatchObject({ src: 'still.webp' });
    art.letGoArt(() => false);
    expect(closed, 'each once').toEqual(['clouds.webp', 'still.webp']);
    closed.length = 0;
    // One that does not say so keeps all of its own.
    await art.loadArt(b);
    expect(closed).toEqual([]);
  });

  it('whose chip was taken away is made ready with it again, its own pictures there all the while', async () => {
    vi.useFakeTimers();
    let lost = false;
    const ready = vi.fn(() => {
      lost = false;
      return Promise.resolve();
    });
    const letGo = vi.fn();
    const own = art.art(
      a,
      { clouds: 'clouds.webp', still: 'still.webp' },
      { ready, letGo, lost: () => lost },
      ['still'],
    );
    const come = vi.fn();
    art.holdArt(a, come);
    await vi.advanceTimersByTimeAsync(100);
    expect(ready).toHaveBeenCalledOnce();
    lost = true;
    for (let frame = 0; frame < 60; frame++) {
      expect(art.artHere(a)).toBe(true);
      expect(own.still).toMatchObject({ src: 'still.webp' });
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(ready).toHaveBeenCalledTimes(2);
    expect(letGo).not.toHaveBeenCalled();
    // Drawn anew where it stands still too; and what was here before is closed, once.
    expect(come).toHaveBeenCalledTimes(2);
    expect(closed).toEqual(['clouds.webp', 'clouds.webp', 'still.webp']);
  });

  it('whose chip is taken away again and again is left at its still after the third time', async () => {
    vi.useFakeTimers();
    const ready = vi.fn(() => Promise.resolve());
    art.art(a, { still: 'still.webp' }, { ready, letGo: vi.fn(), lost: () => true });
    art.holdArt(a, vi.fn());
    for (let second = 0; second < 60; second++) {
      art.artHere(a);
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(ready).toHaveBeenCalledTimes(4);
    expect(art.artHere(a)).toBe(true);
  });

  it('let go while it is made ready again, it is not here, and comes whole the next time', async () => {
    let lost = false;
    let done = (): void => undefined;
    const ready = vi.fn(() => (lost ? new Promise<void>((resolve) => (done = resolve)) : Promise.resolve()));
    art.art(a, { still: 'still.webp' }, { ready, letGo: vi.fn(), lost: () => lost });
    await art.loadArt(a);
    lost = true;
    art.artHere(a);
    await vi.waitFor(() => expect(ready).toHaveBeenCalledTimes(2));
    art.letGoArt(() => false);
    lost = false;
    done();
    await vi.waitFor(() => expect(closed.filter((file) => file === 'still.webp')).toHaveLength(2));
    expect(art.artHere(a)).toBe(false);
    await art.loadArt(a);
    expect(art.artHere(a)).toBe(true);
    expect(ready).toHaveBeenCalledTimes(3);
  });

  it('a show without any can always be drawn', async () => {
    await art.loadArt(a);
    expect(art.artHere(a)).toBe(true);
  });

  it('one that does not come leaves the time alone, and is asked for again, not in every frame', async () => {
    vi.useFakeTimers();
    art.art(a, { body: 'body.webp', eyes: 'eyes.webp' });
    missing.add('body.webp');
    // Drawn sixty times a second, as it is while it is up (paint.ts).
    for (let frame = 0; frame < 240; frame++) {
      expect(art.artHere(a)).toBe(false);
      await art.loadArt(a);
      await vi.advanceTimersByTimeAsync(16);
    }
    expect(asked).toEqual(['body.webp', 'eyes.webp']);
    // What did come is not kept for nothing.
    expect(closed).toEqual(['eyes.webp']);
    missing.clear();
    await vi.advanceTimersByTimeAsync(5000);
    // Nobody shows it: it is asked for the next time somebody does.
    expect(asked).toHaveLength(2);
    await art.loadArt(a);
    expect(art.artHere(a)).toBe(true);
  });

  it('comes later by itself to where it is up, standing still too, and tells it once', async () => {
    vi.useFakeTimers();
    art.art(a, { body: 'body.webp' });
    missing.add('body.webp');
    const come = vi.fn();
    const down = art.holdArt(a, come);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(asked).toHaveLength(3);
    expect(come).not.toHaveBeenCalled();
    missing.clear();
    await vi.advanceTimersByTimeAsync(5000);
    expect(art.artHere(a)).toBe(true);
    expect(come).toHaveBeenCalledTimes(1);
    down();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toHaveLength(4);
  });

  it('goes to the graphics chip ahead one large one at a time, each once; small ones wait for the drawing', async () => {
    const large = ['silk.webp', 'plate.webp'];
    const asPicture = vi.fn();
    vi.stubGlobal('createImageBitmap', (from: { src?: string }) => {
      const side = large.includes(from.src ?? '') ? 1200 : 300;
      if (from.src === undefined) asPicture();
      return Promise.resolve({ ...from, width: side, height: side, close: () => undefined });
    });
    const laid: unknown[] = [];
    const sheet = {
      canvas: { width: 1920, height: 1080 },
      setTransform: () => undefined,
      drawImage: ({ src }: { src: string }, ...to: number[]) => laid.push([src, ...to]),
    } as unknown as CanvasRenderingContext2D;
    art.art(a, { silk: 'silk.webp', dot: 'dot.webp', plate: 'plate.webp' });
    expect(art.layNext(sheet, a)).toBe(false);
    await art.loadArt(a);
    expect([1, 2, 3, 4].map(() => art.layNext(sheet, a))).toEqual([true, true, false, false]);
    expect(laid).toEqual(large.map((src) => [src, 0, 0, 1920, 1080]));
    // The sheet is asked for each time, or the chip would get them with the first frame, both at once.
    expect(asPicture).toHaveBeenCalledTimes(2);
    expect(art.layNext(sheet, b)).toBe(false);
  });

  it('that never comes is asked for no more once it is down', async () => {
    vi.useFakeTimers();
    art.art(a, { body: 'body.webp' });
    missing.add('body.webp');
    art.holdArt(a, vi.fn())();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toHaveLength(1);
  });

  it('here already it is not told, and a show without any needs no holding', async () => {
    art.art(a, { body: 'body.webp' });
    await art.loadArt(a);
    const come = vi.fn();
    art.holdArt(a, come)();
    art.holdArt(b, come)();
    await Promise.resolve();
    expect(come).not.toHaveBeenCalled();
  });

  it('all go that need not stay, but for one that is up', async () => {
    for (const show of [a, b, c]) art.art(show, { body: `${show}.webp` });
    const down = art.holdArt(b, vi.fn());
    for (const show of [a, b, c]) await art.loadArt(show);
    art.letGoArt(() => false);
    expect(closed).toEqual([`${a}.webp`, `${c}.webp`]);
    down();
    art.letGoArt(() => false);
    expect(closed).toHaveLength(3);
    // And they come again when they are wanted.
    await art.loadArt(a);
    expect(art.artHere(a)).toBe(true);
  });

  it('one that is up keeps its own, though it is drawn no more: paused, under a Black-out, with less movement', async () => {
    for (const show of [a, b, c, d]) art.art(show, { body: `${show}.webp` });
    const down = art.holdArt(a, vi.fn());
    // On a second screen of the same page as well.
    const second = art.holdArt(a, vi.fn());
    for (const show of [a, b, c, d]) await art.loadArt(show);
    expect(closed).toEqual([`${b}.webp`, `${c}.webp`]);
    down();
    await art.loadArt(b);
    expect(closed).toEqual([`${b}.webp`, `${c}.webp`, `${d}.webp`]);
    second();
    await art.loadArt(c);
    expect(closed).toEqual([`${b}.webp`, `${c}.webp`, `${d}.webp`, `${a}.webp`]);
  });

  it('those of the two last used stay: the one that is up is never let go for the one made ready', async () => {
    for (const show of [a, b, c]) art.art(show, { body: `${show}.webp` });
    for (const show of [a, b]) await art.loadArt(show);
    // It is up: drawn in every frame.
    expect(art.artHere(a)).toBe(true);
    await art.loadArt(c);
    expect(closed).toEqual([`${b}.webp`]);
    expect([a, b, c].filter((show) => art.artHere(show))).toEqual([a, c]);
    await art.loadArt(b);
    expect(art.artHere(b)).toBe(true);
  });
});
