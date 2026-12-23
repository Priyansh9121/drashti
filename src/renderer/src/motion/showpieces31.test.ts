import { describe, expect, it } from 'vitest';
import type { EngineState } from '../../../shared/engine/state';
import { somethingLive } from '../engine/something-live';
import { BURSTS31, burst31, piecesOf31, thrown31 } from './burst31';
import { drawDust31, dustAway31, dustScale31, flight31, gatherBack31, letsGo31 } from './dust31';
import { showpiece31 } from './showpiece31';
import { streamLive31 } from '../stream/stream-store';
import type { StreamStatus } from '../../../shared/stream';

/** A picture for the tests: every place in it the same paint. */
function picture(width: number, height: number, paint: readonly number[] = [0, 0, 0, 0]): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i++) data[i] = paint[i % 4] ?? 0;
  return { width, height, data } as ImageData;
}
const solid = (image: ImageData): number => image.data.filter((v, i) => i % 4 === 3 && v > 0).length;

describe('a deleted row going as gold dust (the owner, 23 Dec: crazy, but never in a live sabha)', () => {
  const row = picture(120, 20, [20, 40, 90, 255]);
  const at = (when: number): ImageData => {
    const out = picture(300, 120);
    drawDust31(out, [{ picture: row, x: 24, y: 60 }], when, 1, [233, 185, 73], [255, 246, 220]);
    return out;
  };

  it('starts as the row itself, in its place, and ends with nothing left', () => {
    const start = at(0);
    expect(solid(start)).toBe(120 * 20);
    expect([...start.data.slice((60 * 300 + 24) * 4, (60 * 300 + 24) * 4 + 4)]).toEqual([20, 40, 90, 255]);
    expect(solid(at(1))).toBe(0);
  });

  it('breaks from one end to the other: half way, the far end still stands and the near end is gold in the air', () => {
    const half = at(0.3);
    const paintAt = (x: number, y: number) => [...half.data.slice((y * 300 + x) * 4, (y * 300 + x) * 4 + 4)];
    expect(paintAt(24 + 118, 70)).toEqual([20, 40, 90, 255]);
    let gold = 0;
    for (let i = 0; i < half.data.length; i += 4)
      if ((half.data[i + 3] ?? 0) > 0 && (half.data[i] ?? 0) > 200 && (half.data[i + 2] ?? 0) < 120) gold++;
    expect(gold).toBeGreaterThan(40);
  });

  it('gives gold for a row with no plate of its own too, unseen until it is in the air', () => {
    const bare = picture(120, 20);
    const out = picture(300, 120);
    const draw = (when: number): number => {
      drawDust31(out, [{ picture: bare, x: 24, y: 60 }], when, 1, [233, 185, 73], [255, 246, 220]);
      return solid(out);
    };
    expect(draw(0)).toBe(0);
    expect(draw(0.5)).toBeGreaterThan(40);
    expect(draw(1)).toBe(0);
  });

  it('every grain has let go and gone out by the end, and flies up and away', () => {
    for (let grain = 0; grain < 500; grain++) {
      expect(letsGo31(1, grain)).toBeLessThanOrEqual(0.54 + 1e-9);
      expect(flight31(grain, 0).seen).toBe(1);
      expect(flight31(grain, 1).seen).toBe(0);
      expect(flight31(grain, 1).x).toBeGreaterThan(30);
    }
  });
});

describe('confetti and the heart’s sparks', () => {
  it('throws paper up in a fan and brings it down, and sparks all round', () => {
    const luck = () => 0.5;
    const [paper] = piecesOf31(BURSTS31.confetti, 6, luck);
    if (!paper) throw new Error('no paper');
    expect(paper.y).toBeLessThan(0);
    const up = thrown31(paper, BURSTS31.confetti.fall, 0.4).y;
    expect(up).toBeLessThan(-100);
    expect(thrown31(paper, BURSTS31.confetti.fall, 1.9).y).toBeGreaterThan(up);
    const paints = new Set(piecesOf31(BURSTS31.confetti, 6).map((p) => p.paint));
    expect(paints.size).toBe(6);
    const sparks = piecesOf31(BURSTS31.sparks, 4);
    expect(sparks.some((p) => p.y > 0) && sparks.some((p) => p.y < 0)).toBe(true);
  });

  it('stays inside its own picture', () => {
    for (const burst of [BURSTS31.confetti, BURSTS31.sparks])
      for (const piece of piecesOf31(burst, 4)) {
        const { x, y } = thrown31(piece, burst.fall, (burst.ms / 1000) * 0.7);
        expect(Math.abs(x)).toBeLessThan(burst.reach.x);
        expect(y).toBeGreaterThan(-burst.reach.up);
      }
  });
});

describe('how finely the dust is drawn', () => {
  it('draws one row as sharp as the screen, several point to a point, and never a picture too large to keep up', () => {
    expect(dustScale31(1, 900, 180, 2)).toBe(2);
    expect(dustScale31(1, 900, 180, 1)).toBe(1);
    expect(dustScale31(4, 900, 400, 2)).toBe(1);
    // The first and the last row of a long list on a large screen.
    const far = dustScale31(2, 1615, 1300, 2);
    expect(1615 * 1300 * far * far).toBeCloseTo(1_600_000);
  });
});

describe('when they may play', () => {
  it('not before the show is known, and nothing they are asked for then does anything', () => {
    expect(showpiece31()).toBe(false);
    expect(() => {
      dustAway31(['a']);
      gatherBack31(['a']);
      burst31('confetti', null);
    }).not.toThrow();
  });

  it('counts anything on the screens, the stream or the sound as live, and nothing else', () => {
    const nothing: EngineState['layers'] = {
      ...({
        slide: null,
        background: null,
        pip: null,
        lowerThird: null,
        audio: null,
      } as EngineState['layers']),
      messages: [],
    };
    expect(somethingLive(nothing)).toBe(false);
    for (const layer of ['slide', 'background', 'pip', 'lowerThird', 'audio', 'timer'])
      expect(somethingLive({ ...nothing, [layer]: {} }), layer).toBe(true);
  });

  it('counts on air and recording as live, though nothing is in the hall', () => {
    const status = (live: string, recording: string) =>
      ({ live: { state: live }, recording: { state: recording } }) as StreamStatus;
    expect(streamLive31(null)).toBe(false);
    expect(streamLive31(status('off', 'off'))).toBe(false);
    for (const live of ['live', 'reconnecting', 'ending'])
      expect(streamLive31(status(live, 'off')), live).toBe(true);
    expect(streamLive31(status('off', 'recording'))).toBe(true);
  });
});
