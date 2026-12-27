import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { oneChip } from './one-chip';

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
