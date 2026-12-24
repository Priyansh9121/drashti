import type { Figure, P } from './iso';
import { arc, drawing, mix, plane, X, Y } from './iso';

/** Two film reels, one on the other: the upper is lifted and turns. */
export const figure: Figure = (t) => {
  const pen = drawing();
  const reel = (x: number, y: number, z: number, turned: number, film: 'gold' | 'mid') => {
    const at = (up: number) => plane([x, y, z + up], X, Y);
    const plate = (up: number) => {
      pen.solid([...arc(at(up), 0, 0, 40, 0, 360, 48), ...arc(at(up + 2), 0, 0, 40, 0, 360, 48)], 'left');
      pen.face(arc(at(up + 2), 0, 0, 40, 0, 360, 48), 'up');
    };
    plate(0);
    pen.solid([...arc(at(2), 0, 0, 33), ...arc(at(11), 0, 0, 33)], 'left', film);
    plate(11);
    for (let i = 0; i < 5; i++) {
      const turn = ((turned + i * 72) * Math.PI) / 180;
      pen.face(arc(at(13), 23 * Math.cos(turn), 23 * Math.sin(turn), 8.6, 0, 360, 24), 'right');
    }
    pen.line(arc(at(13), 0, 0, 7, 0, 360, 24), 'mid');
    pen.line(arc(at(13), 0, 0, 2.4, 0, 360, 12), 'mid');
  };
  // The end of the lower one's film, let go along the floor.
  const tail: P[] = Array.from({ length: 22 }, (_, i) => {
    const s = i / 21;
    return [mix(-14, -30, s) + 4 * Math.sin(s * 5), mix(30, 66, s) - 7 * Math.sin(s * 4), 5];
  });
  reel(0, 0, 0, 10, 'mid');
  pen.line(tail, 'low');
  reel(5 - 3 * t, -4, 14 + 15 * t, 44 * t - 20, 'gold');
  return pen.strokes;
};
