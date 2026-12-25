import { chance, clear, mix, picture, smooth, unit } from '../kit';

/*
 * Elephant's bath, the room (alpha.31): deep blue tiles in the light of a warm lamp that hangs to his left, out of sight. It
 * comes to nothing on every side, so the corners of the picture stay open, and is quiet where the numbers stand.
 */

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const blend = (a: string, b: string, p: number): string =>
  `#${rgb(a)
    .map((v, i) =>
      Math.round(mix(v, rgb(b)[i] ?? v, unit(p)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** How much of the wall is seen, in units from the floor's middle under the tub: to the left, up, to the right, down. */
const [LEFT, UP, RIGHT, DOWN] = [5.6, 11, 11.4, 1.1];
/** The lamp: low to the left and well away from his head, whose light must never look like a crown of rays. */
const LAMP = [-4, -3.4] as const;
const TILE = 1.15;

const wall = (u: number): HTMLCanvasElement =>
  picture(`elephant wall ${u.toFixed(1)}`, (LEFT + RIGHT) * u, (UP + DOWN) * u, (c, w, h) => {
    c.scale(w / (LEFT + RIGHT), h / (UP + DOWN));
    c.translate(LEFT, UP);
    const lit = (x: number, y: number) =>
      Math.exp(-(((x - LAMP[0]) / 6.4) ** 2) - ((y - LAMP[1]) / 5.4) ** 2);
    c.fillStyle = '#060c20';
    c.fillRect(-LEFT, -UP, LEFT + RIGHT, UP + DOWN);
    for (let j = -10; j < 0; j++)
      for (let i = -6; i < 11; i++) {
        const [x, y] = [i * TILE + 0.3, (j + 0.2) * TILE];
        const light = lit(x + TILE / 2, y + TILE / 2);
        const own = 0.1 * (chance(i * 31 + j, 7) - 0.5);
        const deep = blend('#0b1a45', '#1a3a86', 0.3 + light + own);
        // Blue tiles in amber light: by way of grey, never of mauve.
        const p = 0.95 * light ** 1.35;
        const warm = p < 0.3 ? blend(deep, '#40424a', p / 0.3) : blend('#40424a', '#f79b41', (p - 0.3) / 0.7);
        // Glazed: each tile brighter towards the lamp.
        const g = c.createLinearGradient(x, y + TILE, x + TILE, y);
        g.addColorStop(0, blend(warm, '#ffd08a', 0.26 * light + 0.03));
        g.addColorStop(1, blend(warm, '#050a1c', 0.3));
        c.fillStyle = g;
        c.beginPath();
        c.roundRect(x + 0.035, y + 0.035, TILE - 0.07, TILE - 0.07, 0.09);
        c.fill();
        c.lineWidth = 0.028;
        c.strokeStyle = clear(blend('#6f93dd', '#ffe2bd', light), 0.12 + 0.4 * light);
        c.beginPath();
        c.moveTo(x + 0.09, y + 0.16);
        c.lineTo(x + 0.09, y + TILE - 0.09);
        c.lineTo(x + TILE - 0.2, y + TILE - 0.09);
        c.stroke();
      }
    // The floor, wet: the lamp lies in it.
    const floor = c.createLinearGradient(0, -0.95, 0, DOWN);
    floor.addColorStop(0, '#0a1638');
    floor.addColorStop(0.5, '#132a66');
    floor.addColorStop(1, '#081230');
    c.fillStyle = floor;
    c.fillRect(-LEFT, -0.92, LEFT + RIGHT, DOWN + 0.92);
    c.save();
    c.translate(LAMP[0] + 0.6, 0);
    c.scale(1, 0.16);
    const lying = c.createRadialGradient(0, 0, 0, 0, 0, 5);
    lying.addColorStop(0, 'rgba(255, 182, 118, 0.6)');
    lying.addColorStop(1, 'rgba(255, 170, 100, 0)');
    c.fillStyle = lying;
    c.fillRect(-6, -6, 12, 12);
    c.restore();
    // To nothing on every side.
    c.globalCompositeOperation = 'destination-in';
    c.save();
    c.translate(0.6, -4.6);
    c.scale(1, 0.62);
    const gone = c.createRadialGradient(0, 0, 0, 0, 0, 10.6);
    for (let k = 0; k <= 10; k++)
      gone.addColorStop(
        k / 10,
        `rgba(0, 0, 0, ${(0.9 * (1 - smooth(unit((k / 10 - 0.18) / 0.82)))).toFixed(3)})`,
      );
    c.fillStyle = gone;
    c.fillRect(-20, -20, 40, 40);
    c.restore();
  });
/** The wall and the floor behind him, `x` and `floor` his middle on the floor, `u` pixels a unit. */
export function room(ctx: CanvasRenderingContext2D, x: number, floor: number, u: number): void {
  ctx.drawImage(wall(u), Math.round(x - LEFT * u), Math.round(floor - UP * u));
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
