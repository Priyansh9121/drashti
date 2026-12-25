import { describe, expect, it } from 'vitest';
import { type EngineState, initialEngineState } from '../../../../shared/engine/state';
import { PLAIN, type PictureLook } from '../../../../shared/slides/picture-look';
import { knownPictures } from './known-pictures';

/** A state with `up` as its background picture, and what the engine says of its pictures. */
function state(
  up: string | null,
  pictures: Record<string, PictureLook> = {},
  opaque?: string[],
): EngineState {
  const base = initialEngineState();
  return {
    ...base,
    pictures,
    ...(opaque ? { opaquePictures: opaque } : {}),
    layers: {
      ...base.layers,
      background: up
        ? { kind: 'media', mediaId: up, media: 'image', fit: 'fill', startedAt: 1, startFrom: 0, loop: false }
        : null,
    } as EngineState['layers'],
  };
}
const bright: PictureLook = { ...PLAIN, brightness: 0.3 };

describe('what a screen knows of its pictures (alpha.31)', () => {
  it('one going out keeps its look, and is still known to draw no see-through pixel', () => {
    const first = knownPictures(null, state('a', { a: bright }, ['a']));
    const then = knownPictures(first, state('b', {}, ['b']));
    expect(then.pictures).toEqual({ a: bright });
    expect([...then.opaque].sort()).toEqual(['a', 'b']);
  });

  it('one on the screens is as the state says: a look taken off it goes at once, and a file put in its place too', () => {
    const first = knownPictures(null, state('a', { a: bright }, ['a']));
    expect(knownPictures(first, state('a'))).toEqual({ pictures: {}, opaque: [], zoom: null, shapes: {} });
  });

  it('says the same thing while nothing changes, so nothing is drawn again', () => {
    const first = knownPictures(null, state('a', { a: bright }, ['a']));
    const after = state('b', {}, ['b']);
    const then = knownPictures(first, after);
    expect(knownPictures(then, after)).toBe(then);
    expect(knownPictures(then, { ...after, blackout: true })).toBe(then);
  });

  it('keeps the newest that have left, and no more after an evening of a thousand photos', () => {
    let known = knownPictures(null, state(null));
    for (let n = 0; n < 1000; n++) {
      const id = `p${String(n)}`;
      const now = state(id, { [id]: bright }, [id]);
      known = knownPictures(known, now);
      expect(knownPictures(known, now)).toBe(known);
    }
    const last = Array.from({ length: 13 }, (_, i) => `p${String(987 + i)}`);
    expect(Object.keys(known.pictures)).toEqual(last);
    expect(known.opaque).toEqual(last);
  });

  it('one gone back to, and then left, is among the newest that have left', () => {
    const all = Array.from({ length: 16 }, (_, i) => `p${String(i)}`);
    const show = (now: string, next: string): EngineState => ({
      ...state(now, { [now]: bright, [next]: bright }, [now, next].sort()),
      next: { kind: 'media', itemId: 'i', mediaId: next, media: 'image', label: '' },
    });
    let known = knownPictures(null, state(null));
    for (let n = 0; n < 13; n++) known = knownPictures(known, show(all[n] ?? '', all[n + 1] ?? ''));
    // Back to the second photo, from there to one far on: the second fades out as it was, its crop and light kept.
    known = knownPictures(known, show('p1', 'p2'));
    known = knownPictures(known, show('p14', 'p15'));
    expect(known.pictures['p1']).toBe(bright);
    expect(known.opaque).toContain('p1');
  });

  it('settles at once whatever comes and goes, and what is up or next is as the state says', () => {
    let seed = 1;
    const one = (of: number) => (seed = (seed * 48271) % 2147483647) % of;
    const looks = new Map<string, PictureLook>();
    let known = knownPictures(null, state(null));
    for (let n = 0; n < 4000; n++) {
      const [up, next, edited] = [`p${String(one(20))}`, `p${String(one(20))}`, `p${String(one(20))}`];
      const hand = one(9);
      if (hand < 3) looks.set(edited, { ...PLAIN, brightness: n / 4000 });
      else if (hand < 5) looks.delete(edited);
      const pictures: Record<string, PictureLook> = {};
      for (const id of [up, next]) {
        const look = looks.get(id);
        if (look) pictures[id] = look;
      }
      const opaque = [...new Set([up, next])].filter(() => one(3) > 0).sort();
      const now: EngineState = {
        ...state(up, pictures, opaque),
        next: { kind: 'media', itemId: 'i', mediaId: next, media: 'image', label: '' },
      };
      known = knownPictures(known, now);
      // Asked again while it is drawn, it says the very same: else the screen would draw without end.
      expect(knownPictures(known, now)).toBe(known);
      for (const id of [up, next]) {
        expect(known.pictures[id]).toBe(looks.get(id));
        expect(known.opaque.includes(id)).toBe(opaque.includes(id));
      }
    }
  });
});
