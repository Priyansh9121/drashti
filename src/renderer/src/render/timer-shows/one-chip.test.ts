import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { oneChip, layOn, roomFor } from './one-chip';

const chipless = vi.hoisted(() => ({ is: false }));
vi.mock('../lower-third/chipless', () => ({ drawsWithoutChip: () => chipless.is }));
const report = vi.hoisted(() => vi.fn());
vi.mock('../../ui/panels/render-errors', () => ({ reportAnimation: report }));

/** A drawing that is ready when the test says so. */
function drawing() {
  let [here, fail] = [(): void => undefined, (): void => undefined];
  const ready = new Promise<void>((resolve, reject) => {
    here = resolve;
    fail = () => {
      reject(new Error('no chip'));
    };
  });
  return {
    canvas: {} as HTMLCanvasElement,
    lost: false,
    ready: () => ready,
    dispose: vi.fn<() => void>(),
    here,
    fail,
  };
}

describe('one drawing with the graphics chip for a show', () => {
  beforeEach(() => {
    chipless.is = false;
    vi.stubGlobal('WebGL2RenderingContext', vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    report.mockClear();
  });

  it('is there once ready, and given back when it is let go', async () => {
    const one = drawing();
    const chip = oneChip('space', () => one);
    const coming = chip.ready([]);
    expect(chip.here()).toBeNull();
    one.here();
    await coming;
    expect(chip.here()).toBe(one);
    chip.letGo();
    expect(chip.here()).toBeNull();
    expect(one.dispose).toHaveBeenCalledOnce();
  });

  it('let go while it was made ready, and asked for again: the first is given back, the second stays', async () => {
    const made = [drawing(), drawing()] as const;
    let n = 0;
    const chip = oneChip('space', () => made[n++ as 0 | 1]);
    const first = chip.ready([]);
    chip.letGo();
    const second = chip.ready([]);
    made[1].here();
    await second;
    made[0].here();
    await first;
    expect(chip.here()).toBe(made[1]);
    expect(made[0].dispose).toHaveBeenCalledOnce();
    expect(made[1].dispose).not.toHaveBeenCalled();
  });

  it('taken away by the chip it says so until another is ready in its place, one that fails not', async () => {
    const made = [drawing(), drawing(), drawing()] as const;
    let n = 0;
    const chip = oneChip('space', () => made[n++ as 0 | 1 | 2]);
    expect(chip.lost()).toBe(false);
    made[0].here();
    await chip.ready([]);
    expect(chip.lost()).toBe(false);
    made[0].lost = true;
    expect(chip.lost()).toBe(true);
    made[1].fail();
    await chip.ready([]);
    expect(chip.lost()).toBe(true);
    const third = chip.ready([]);
    // Until then the show has the one that draws nothing any more, and with it its still.
    expect(chip.here()).toBe(made[0]);
    made[2].here();
    await third;
    expect(chip.here()).toBe(made[2]);
    expect(chip.lost()).toBe(false);
    expect(made.map((one) => one.dispose.mock.calls.length)).toEqual([1, 1, 0]);
  });

  it('that fails is told once and given back; where there is no chip nothing is made', async () => {
    const one = drawing();
    const chip = oneChip('space', () => one);
    one.fail();
    await chip.ready([]);
    expect(chip.here()).toBeNull();
    expect(report).toHaveBeenCalledOnce();
    expect(one.dispose).toHaveBeenCalledOnce();
    chipless.is = true;
    const make = vi.fn(drawing);
    await oneChip('space', make).ready([]);
    expect(make).not.toHaveBeenCalled();
  });
});

it('two sizes of one show take turns on its canvas without setting it anew: each is laid from its lower left', () => {
  const sizes: string[] = [];
  let [wide, high] = [2, 2];
  const canvas = {
    get width() {
      return wide;
    },
    set width(to: number) {
      wide = to;
      sizes.push(`${String(to)} wide`);
    },
    get height() {
      return high;
    },
    set height(to: number) {
      high = to;
      sizes.push(`${String(to)} high`);
    },
  } as HTMLCanvasElement;
  const drawImage = vi.fn();
  const ctx = { drawImage } as unknown as CanvasRenderingContext2D;
  for (let frame = 0; frame < 3; frame++)
    for (const [w, h] of [
      [672, 378],
      [324, 182],
    ] as const) {
      roomFor(canvas, w, h);
      layOn(ctx, canvas, w, h);
    }
  expect(sizes).toEqual(['672 wide', '378 high']);
  expect(drawImage).toHaveBeenLastCalledWith(canvas, 0, 196, 324, 182, 0, 0, 324, 182);
});
