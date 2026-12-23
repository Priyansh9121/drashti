import { describe, expect, it } from 'vitest';
import { type EngineState, initialEngineState } from '../../../shared/engine/state';
import { PLAIN, type PictureLook } from '../../../shared/picture-look';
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
    expect(knownPictures(first, state('a'))).toEqual({ pictures: {}, opaque: [] });
  });

  it('says the same thing while nothing changes, so nothing is drawn again', () => {
    const first = knownPictures(null, state('a', { a: bright }, ['a']));
    const after = state('b', {}, ['b']);
    const then = knownPictures(first, after);
    expect(knownPictures(then, after)).toBe(then);
    expect(knownPictures(then, { ...after, blackout: true })).toBe(then);
  });
});
