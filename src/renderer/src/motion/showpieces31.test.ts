import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EngineState } from '../../../shared/engine/state';
import { somethingLive } from '../engine/something-live';
import { BURSTS31, burst31, piecesOf31, thrown31 } from './burst31';
import {
  drawDust31,
  dustAway31,
  dustScale31,
  flight31,
  gatherBack31,
  letsGo31,
  onPixel31,
  topsNear31,
} from './dust31';
import { showpiece31 } from './showpiece31';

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

  it('starts on a whole pixel of the screen, never past where it was asked for (Windows at 125, 150 and 175 %)', () => {
    for (const screen of [1, 1.25, 1.5, 1.75, 2])
      for (let at = 0; at < 300; at += 0.37) {
        const on = onPixel31(at, screen);
        expect(Math.abs(on * screen - Math.round(on * screen))).toBeLessThan(1e-6);
        expect(at - on).toBeGreaterThan(-1e-3);
        expect(at - on).toBeLessThan(1 / screen);
        // Already on one: it stays there.
        expect(onPixel31(on, screen)).toBeCloseTo(on, 6);
      }
  });
});

describe('which rows are asked where they are, as one of them goes', () => {
  const ROW = 40;
  const WINDOW = 800;
  let asked = 0;
  /** A list of `count` rows, one under the other, scrolled so that the row `at` stands at the window's top. */
  const listOf = (count: number, at: number) => {
    vi.stubGlobal('innerHeight', WINDOW);
    asked = 0;
    return Array.from({ length: count }, (_, i) => {
      const top = (i - at) * ROW;
      return {
        getAttribute: (name: string) => (name === 'data-select-id' ? String(i) : null),
        getBoundingClientRect: () => {
          asked += 1;
          return { top, bottom: top + ROW };
        },
      } as unknown as Element;
    });
  };
  const near = (count: number, at: number, gone: readonly number[]) => {
    const list = listOf(count, at);
    // The first of them that is seen; the list's own first, were there none.
    const first = list.find((_, i) => i >= at && gone.includes(i)) ?? list[0];
    if (!first) throw new Error('an empty list');
    return topsNear31(list, first, new Set(gone.map(String)));
  };
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('every one of a short list, in its order, and where it was', () => {
    const tops = near(20, 0, [2]);
    expect([...tops.keys()]).toEqual(
      Array.from({ length: 20 }, (_, i) => String(i)).filter((i) => i !== '2'),
    );
    expect(tops.get('0')).toBe(0);
    expect(tops.get('19')).toBe(19 * ROW);
  });

  it('as many of 2,000 as of 200, and all that are in the window or may come into it', () => {
    const tops = near(200, 100, [103]);
    const few = asked;
    expect([...near(2000, 100, [103])]).toEqual([...tops]);
    expect(asked).toBe(few);
    expect(asked).toBeLessThan(120);
    // The window's own twenty, and those that come into it as one goes, from under it or, at the list's end, from over it.
    for (let i = 98; i <= 122; i++)
      if (i !== 103) expect(tops.get(String(i)), String(i)).toBe((i - 100) * ROW);
  });

  it('when many go at once, those that come up from as far below as all of them are high', () => {
    const tops = near(
      2000,
      100,
      Array.from({ length: 300 }, (_, i) => 103 + i),
    );
    for (let i = 403; i <= 403 + WINDOW / ROW; i++) expect(tops.has(String(i)), String(i)).toBe(true);
    expect(tops.size).toBeLessThan(700);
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
});
