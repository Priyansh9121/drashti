import type { Figure } from './iso';
import { drawing, lean, plane, rect, X, Y, Z } from './iso';

/** A tray of cards, the parts of a sabha in their order: one of them stands up. */
const CARDS = 7;
const CHOSEN = 4;

export const figure: Figure = (t) => {
  const pen = drawing();
  const [wide, deep, high] = [64, 82, 15];
  const [x, y] = [-wide / 2, -deep / 2];
  pen.block([x, y, -3], wide, deep, 3);
  pen.block([x, y, 0], wide, 3, high);
  pen.block([x, y + 3, 0], 3, deep - 3, high);
  const up = lean(Y, Z, 99);
  for (let i = 0; i < CARDS; i++) {
    const chosen = i === CHOSEN;
    const card = plane([x + 6, y + 10 + i * 10.4, chosen ? 24 * t : 0], X, up);
    const tab = 3 + (i % 3) * 16;
    pen.face([card(tab, 33), card(tab + 13, 33), card(tab + 12, 38), card(tab + 1, 38)], 'up', 'mid');
    pen.slab(rect(card, wide - 12, 34, 2), [0, -1, 0], 'up', 'right', chosen ? 'edge' : 'mid');
    pen.line([card(6, 27), card(25, 27)], chosen ? 'gold' : 'low');
    for (const b of [21, 16, 11]) pen.line([card(6, b), card(b === 16 ? 40 : 46, b)], 'low');
  }
  pen.block([-x - 3, y + 3, 0], 3, deep - 3, high);
  pen.block([x, y + deep - 3, 0], wide - 3, 3, high);
  return pen.strokes;
};
