import { picture } from '../kit';
import { ART, ROOM } from './elephant-art';

/*
 * Elephant's bath, the room (alpha.32): deep blue tiles in the light of a warm lamp that hangs to his left, out of sight, and
 * the wet floor. It comes to nothing on every side, so the corners of the picture stay open, and is quiet where the numbers
 * stand.
 */

/** At the size it is seen, made once: a computer without a graphics chip takes as long to scale it as to draw all else. */
const wall = (u: number): HTMLCanvasElement =>
  picture(`elephant wall ${u.toFixed(1)}`, ROOM.w * u, ROOM.h * u, (c, w, h) => {
    c.drawImage(ART.room, 0, 0, w, h);
  });
/** The wall and the floor behind him, `x` and `floor` his middle on the floor, `u` pixels a unit. */
export function room(ctx: CanvasRenderingContext2D, x: number, floor: number, u: number): void {
  ctx.drawImage(wall(u), Math.round(x + ROOM.x * u), Math.round(floor + ROOM.y * u));
}

/** The dark under the tub. */
export const shade = (): HTMLCanvasElement =>
  picture('elephant shade', 256, 40, (c) => {
    c.scale(1, 40 / 256);
    const g = c.createRadialGradient(128, 128, 10, 128, 128, 128);
    g.addColorStop(0, 'rgba(2, 5, 18, 0.85)');
    g.addColorStop(0.6, 'rgba(2, 5, 18, 0.5)');
    g.addColorStop(1, 'rgba(2, 5, 18, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
  });
