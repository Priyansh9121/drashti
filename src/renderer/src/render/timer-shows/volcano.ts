import type { DrawShow } from './frame';
import { cells, fontOf, metalFill, metalFor, put } from './kit';

/** Not drawn yet: the time in polished metal. */
export const volcano: DrawShow = (ctx, f) => {
  const metal = metalFor(f);
  for (const cell of cells(f)) {
    ctx.font = fontOf(f, cell.h);
    ctx.fillStyle = metalFill(ctx, metal, cell.y, cell.h);
    put(ctx, cell.ch, cell);
  }
};
