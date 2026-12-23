import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIMER_SHOWS } from '../../../../shared/timer-look';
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
  vi.stubGlobal(
    'Image',
    class {
      src = '';
      decode() {
        asked.push(this.src);
        return missing.has(this.src) ? Promise.reject(new Error('no such file')) : Promise.resolve();
      }
    },
  );
  vi.stubGlobal('createImageBitmap', ({ src }: { src: string }) =>
    Promise.resolve({ src, width: 8, height: 4, close: () => closed.push(src) }),
  );
  vi.resetModules();
  art = await import('./art');
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const [a, b, c, d, e] = TIMER_SHOWS;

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

  it('a show without any can always be drawn', async () => {
    await art.loadArt(a);
    expect(art.artHere(a)).toBe(true);
  });

  it('one that does not come leaves the time alone, and is asked for again', async () => {
    art.art(a, { body: 'body.webp' });
    missing.add('body.webp');
    await art.loadArt(a);
    expect(art.artHere(a)).toBe(false);
    missing.clear();
    await art.loadArt(a);
    expect(art.artHere(a)).toBe(true);
  });

  it('those of the four last used stay: the one that is up is never let go for the ones made ready', async () => {
    for (const show of [a, b, c, d, e]) art.art(show, { body: `${show}.webp` });
    for (const show of [a, b, c, d]) await art.loadArt(show);
    // It is up: drawn in every frame.
    expect(art.artHere(a)).toBe(true);
    await art.loadArt(e);
    expect(closed).toEqual([`${b}.webp`]);
    expect([a, b, c, d, e].filter((show) => art.artHere(show))).toEqual([a, c, d, e]);
    await art.loadArt(b);
    expect(art.artHere(b)).toBe(true);
  });
});
