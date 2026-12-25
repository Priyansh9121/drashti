import { describe, expect, it } from 'vitest';
import { NEAR_MAX_DELTA, pictureDelta, pngWidth } from '../../e2e/appearance/appearance-near';

/*
 * appearance.spec's audience screens (alpha.29, as29k-proof): two pictures of the same screen that differ only by
 * antialiasing rounding (Monsoon Glass's stage screen once: 11,314 pixels, all in its words, none off by more than
 * 2/255) are near, said in an APPEARANCE-NEAR line; anything more is a change, failed as before.
 */

/** A width × height picture in raw RGBA, every pixel the same grey, opaque. */
function picture(width: number, height: number, grey = 120): Buffer {
  const out = Buffer.alloc(width * height * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = grey;
    out[i + 1] = grey;
    out[i + 2] = grey;
    out[i + 3] = 255;
  }
  return out;
}

/** A copy of the picture with one value of the pixel at (x, y) moved by `by`. */
function nudged(base: Buffer, width: number, x: number, y: number, channel: number, by: number): Buffer {
  const out = Buffer.from(base);
  const at = (y * width + x) * 4 + channel;
  out[at] = (out[at] ?? 0) + by;
  return out;
}

describe('two pictures of one audience screen, near or changed', () => {
  it('says the same picture is near, with nothing differing', () => {
    const base = picture(4, 3);
    expect(pictureDelta(base, Buffer.from(base), 4)).toEqual({
      sameSize: true,
      differing: 0,
      maxDelta: 0,
      bbox: null,
      near: true,
    });
  });

  it('passes a delta-2 picture as near: its differing pixels, the largest difference and their box', () => {
    const base = picture(4, 3);
    const after = nudged(nudged(base, 4, 1, 0, 0, 2), 4, 3, 2, 2, -1);
    expect(NEAR_MAX_DELTA).toBe(2);
    expect(pictureDelta(base, after, 4)).toEqual({
      sameSize: true,
      differing: 2,
      maxDelta: 2,
      bbox: { x0: 1, y0: 0, x1: 3, y1: 2 },
      near: true,
    });
  });

  it('fails a delta-3 picture: one value off by 3 is a change, not rounding', () => {
    const base = picture(4, 3);
    const after = nudged(base, 4, 2, 1, 1, -3);
    expect(pictureDelta(base, after, 4)).toEqual({
      sameSize: true,
      differing: 1,
      maxDelta: 3,
      bbox: { x0: 2, y0: 1, x1: 2, y1: 1 },
      near: false,
    });
  });

  it('fails a colour change however small its area, and compares red, green and blue, not alpha', () => {
    const base = picture(4, 3);
    expect(pictureDelta(base, picture(4, 3, 200), 4)).toMatchObject({
      differing: 12,
      maxDelta: 80,
      near: false,
    });
    const seeThrough = nudged(base, 4, 0, 0, 3, -200);
    expect(pictureDelta(base, seeThrough, 4)).toMatchObject({ differing: 0, maxDelta: 0, near: true });
  });

  it('fails pictures of different sizes', () => {
    expect(pictureDelta(picture(4, 3), picture(4, 2), 4)).toMatchObject({ sameSize: false, near: false });
  });

  it("reads a PNG's width from its header, and refuses anything else", () => {
    const head = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
    head.writeUInt32BE(13, 8);
    head.write('IHDR', 12, 'latin1');
    head.writeUInt32BE(1920, 16);
    head.writeUInt32BE(1016, 20);
    expect(pngWidth(head)).toBe(1920);
    expect(() => pngWidth(Buffer.from('not a picture at all'))).toThrow(/not a PNG/u);
  });
});
