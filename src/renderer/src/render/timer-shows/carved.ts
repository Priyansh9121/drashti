import type { Box, ShowFrame } from './frame';
import { cells, fontOf, type Metal, metalFill, put, remembered, tone, unit } from './kit';

/*
 * The numbers of the lotus and of the mandir (alpha.31): each character cut from thick metal, lit from the upper left,
 * with the dark of the night close around it, so it is read before anything light. Made once for its size and colour.
 */

const made = remembered<HTMLCanvasElement>(24);
/** Room round a character for its thickness and the dark about it, as a share of its height. */
const ROOM = 0.5;

function carved(f: ShowFrame, ch: string, h: number, metal: Metal): HTMLCanvasElement {
  // A picture made before the look's font has come is not the one kept.
  const key = [ch, h, metal[1], f.font, document.fonts.check(fontOf(f, 20))].join('|');
  return made(key, () => carve(f, ch, h, metal));
}
function carve(f: ShowFrame, ch: string, h: number, metal: Metal): HTMLCanvasElement {
  const room = Math.ceil(h * ROOM);
  const at = { x: room, y: room, w: Math.ceil(h * 0.7), h };
  const sheet = (): [HTMLCanvasElement, CanvasRenderingContext2D | null] => {
    const c = document.createElement('canvas');
    c.width = at.w + 2 * room;
    c.height = h + 2 * room;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.font = fontOf(f, h);
      ctx.lineJoin = 'round';
    }
    return [c, ctx];
  };
  const [face, on] = sheet();
  const [whole, ctx] = sheet();
  if (on && ctx) {
    // The face: metal, its upper left edge catching the light, its lower right turned away.
    on.fillStyle = metalFill(on, metal, at.y + h * 0.08, h * 0.84);
    put(on, ch, at);
    on.globalCompositeOperation = 'source-atop';
    const edge = h * 0.013;
    const line = (color: string, by: number): void => {
      on.strokeStyle = color;
      on.lineWidth = edge * 2;
      const size = h * 1.12;
      on.strokeText(ch, at.x + at.w / 2 + by, at.y + h / 2 + size * 0.357 + by);
    };
    line(tone(metal[4], -0.1), -edge * 0.7);
    line(tone(metal[0], 0.35), edge * 0.7);
    // The dark about it, then its thickness, away from the light.
    ctx.shadowColor = 'rgba(18, 7, 3, 0.95)';
    ctx.fillStyle = '#120703';
    for (const soft of [0.32, 0.22, 0.1]) {
      ctx.shadowBlur = h * soft;
      put(ctx, ch, at);
    }
    ctx.shadowColor = 'transparent';
    const deep = Math.max(2, Math.round(h * 0.045));
    for (let i = deep; i > 0; i--) {
      ctx.fillStyle = tone(metal[4], -0.62 + 0.5 * (1 - i / deep));
      put(ctx, ch, { ...at, x: at.x + i * 0.55, y: at.y + i });
    }
    ctx.drawImage(face, 0, 0);
  }
  return whole;
}

/** How a character comes and how it goes: `come` 0 to 1 as it arrives. */
export type Change = (come: number) => { dy: number; alpha: number; scale: number };

/** The time in `box`; a character that changes goes as `leave` says while the new one comes as `arrive` says. */
export function drawCarved(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  box: Box,
  metal: Metal,
  arrive: Change,
  leave: Change,
  gap = 0.02,
): void {
  for (const cell of cells(f, box, gap)) {
    const h = Math.max(8, Math.round(cell.h));
    const one = (ch: string, how: { dy: number; alpha: number; scale: number }): void => {
      if (ch.trim() === '' || how.alpha <= 0) return;
      const pic = carved(f, ch, h, metal);
      ctx.save();
      ctx.globalAlpha *= unit(how.alpha);
      ctx.translate(cell.x + cell.w / 2, cell.y + cell.h / 2 + how.dy * h);
      ctx.scale(how.scale, how.scale);
      ctx.drawImage(pic, -pic.width / 2, -pic.height / 2);
      ctx.restore();
    };
    if (cell.changed && f.since < 450) {
      one(cell.was, leave(unit(f.since / 220)));
      one(cell.ch, arrive(unit(f.since / 300)));
    } else one(cell.ch, { dy: 0, alpha: 1, scale: 1 });
  }
}
