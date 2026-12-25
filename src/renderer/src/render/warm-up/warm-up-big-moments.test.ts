import { afterEach, describe, expect, it } from 'vitest';
import { BIG_MOMENTS_30 } from '../../../../shared/wallpapers/big-moments';
import { HALL_DEPTHS, HALL_MOVES } from '../../../../shared/slides/hall-moves';
import { bigMoments } from '../transition/big-moments/big-moments-load';
import { setDrawsWithoutChip } from '../lower-third/chipless';
import { warmBigMoments } from './WarmUp';

/*
 * A hall screen's and the stream's warm-up paints every Big moment, "Water, glass and light", the doors and the passage
 * part-way before the first show: what draws them (a piece of its own, alpha.31) is there before it draws. One that came
 * with the drawing up would leave them a fade.
 */
afterEach(() => {
  setDrawsWithoutChip(false);
});

describe("the warm-up's Big moments", () => {
  it('are left alone on the LIVE picture, and without a graphics chip: neither paints one', async () => {
    await warmBigMoments('live');
    setDrawsWithoutChip(true);
    await warmBigMoments('output');
    expect(bigMoments.now()).toBeNull();
  });

  it('have what draws each of them before a hall screen’s warm-up draws', async () => {
    await warmBigMoments('output');
    expect(Object.keys(bigMoments.now()?.BIG_MOMENT_BACKENDS ?? {}).sort()).toEqual(
      [...BIG_MOMENTS_30, ...HALL_MOVES, ...HALL_DEPTHS].map((item) => item.kind).sort(),
    );
  });
});
