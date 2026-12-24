import type { Figure, P, Plane } from './iso';
import { arc, drawing, plane, X, Y } from './iso';

/** The movement of a clock: its wheels go on by three teeth. */
const wheel = (on: Plane, a: number, b: number, r: number, teeth: number, turn: number): P[] =>
  Array.from({ length: teeth * 4 }, (_, i) => {
    const far = i % 4 === 1 || i % 4 === 2 ? r + 3 : r - 1;
    const share = [0, 0.18, 0.42, 0.6][i % 4] ?? 0;
    const angle = ((Math.floor(i / 4) + share) / teeth) * 2 * Math.PI + turn;
    return on(a + far * Math.cos(angle), b + far * Math.sin(angle));
  });

export const figure: Figure = (t) => {
  const pen = drawing();
  const at = (z: number) => plane([0, 0, z], X, Y);
  const disc = (z: number, thick: number, a: number, b: number, r: number, steps = 40) => {
    pen.solid([...arc(at(z), a, b, r, 0, 360, steps), ...arc(at(z + thick), a, b, r, 0, 360, steps)], 'left');
    pen.face(arc(at(z + thick), a, b, r, 0, 360, steps), 'up');
  };
  disc(0, 4, 0, 0, 52, 56);
  pen.line(arc(at(4), 0, 0, 47, 0, 360, 56), 'low');
  for (const [a, b] of [
    [34, 22],
    [-30, 28],
    [-4, -41],
  ] as const)
    pen.line(arc(at(4), a, b, 2.6, 0, 360, 12), 'mid');
  // Three teeth of the larger one.
  const step = (6 * Math.PI) / 20;
  const cog = (z: number, a: number, b: number, r: number, teeth: number, turn: number, spokes: number) => {
    const low = wheel(at(z), a, b, r, teeth, turn);
    const high = wheel(at(z + 3), a, b, r, teeth, turn);
    // Its teeth are not round about, so its side is its own shape, drawn lower.
    pen.face(low, 'left', 'mid');
    pen.face(high, 'up', 'edge');
    pen.line(arc(at(z + 3), a, b, r * 0.72, 0, 360, 32), 'low');
    for (let i = 0; i < spokes; i++) {
      const angle = (i / spokes) * 2 * Math.PI + turn;
      const p = (far: number) => at(z + 3)(a + far * Math.cos(angle), b + far * Math.sin(angle));
      pen.line([p(r * 0.2), p(r * 0.72)], 'low');
    }
    pen.line(arc(at(z + 3), a, b, r * 0.2, 0, 360, 16), 'mid');
  };
  cog(6, 24, -14, 14, 12, -step * (20 / 12) * t + 0.12, 3);
  cog(6, -10, 4, 25, 20, step * t, 5);
  disc(9, 6, -10, 4, 4, 20);
  // Its one hand.
  const turn = -0.9 + step * t;
  const hand = (far: number, wide: number) => {
    const [x, y] = [Math.cos(turn), Math.sin(turn)];
    return at(17)(-10 + far * x - wide * y, 4 + far * y + wide * x);
  };
  pen.face([hand(-9, 0), hand(0, 2.6), hand(42, 0), hand(0, -2.6)], 'up', 'gold');
  return pen.strokes;
};
