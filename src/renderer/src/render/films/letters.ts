import { joinConjuncts, readsRightToLeft } from '../../../../shared/text';
import type { FilmRow } from './film';
import { Mesh } from './solid';

/*
 * Letters as solid things: each whole syllable of a line cut out by itself, its face from a picture of it, its sides
 * from the very outline of that picture.
 */

/** A letter that moves by itself, and where it starts in its row. */
export interface Letter {
  text: string;
  x: number;
}

export interface SolidLetters {
  faces: Mesh;
  sides: Mesh;
  texture: WebGLTexture;
  free(): void;
}

const fontOf = (row: FilmRow): string => `${String(row.weight)} ${String(row.size)}px ${row.family}`;
const segmenter = new Intl.Segmenter('gu', { granularity: 'grapheme' });
/** A canvas to draw on, its numbers read back; null without a page (a unit test). */
function penOn(width: number, height: number): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d', { willReadFrequently: true });
}
let measuring: CanvasRenderingContext2D | null = null;
const measure = (font: string, text: string): TextMetrics | null => {
  measuring ??= penOn(1, 1);
  if (!measuring) return null;
  measuring.font = font;
  return measuring.measureText(text);
};

/** A row's letters, a joined Gujarati or Hindi one never cut; a row in Hebrew or Arabic is one (its letters join). */
export function cutLetters(text: string, font: string): Letter[] {
  const units = readsRightToLeft(text)
    ? [{ segment: text }]
    : joinConjuncts(segmenter.segment(text)).map(({ segment }) => ({ segment }));
  const letters: Letter[] = [];
  let before = '';
  for (const { segment } of units) {
    before += segment;
    if (segment.trim() === '') continue;
    // From what stands before it, its own width taken off: the font's own closing up of pairs is kept.
    const end = measure(font, before)?.width ?? 0;
    letters.push({ text: segment, x: end - (measure(font, segment)?.width ?? 0) });
  }
  return letters;
}

/** Room round each letter in its picture, for its shadow. */
const ROOM = 16;
const WIDEST = 2048;

/**
 * The rows' letters as solids, in units from the plate's top left: each letter's face (an instance: its place, its cut
 * of the picture, its middle and its turn in the row) and its sides.
 */
export function solidLetters(
  gl: WebGL2RenderingContext,
  rows: readonly FilmRow[],
  scale: number,
): SolidLetters {
  const room = Math.ceil(ROOM * scale);
  const letters = rows.flatMap((row) =>
    cutLetters(row.text, fontOf(row)).map((letter) => ({ ...letter, row })),
  );
  let x = 0,
    y = 0,
    rowHigh = 0,
    widest = 4;
  const cells = letters.map(({ text, row }) => {
    const m = measure(fontOf(row), text);
    const left = Math.max(0, m?.actualBoundingBoxLeft ?? 0),
      right = Math.max(m?.actualBoundingBoxRight ?? 0, m?.width ?? 0);
    const up = Math.max(row.size, m?.actualBoundingBoxAscent ?? 0),
      down = Math.max(row.size * 0.3, m?.actualBoundingBoxDescent ?? 0);
    const wide = Math.ceil((left + right) * scale) + room * 2,
      high = Math.ceil((up + down) * scale) + room * 2;
    if (x + wide > WIDEST && x > 0) {
      y += rowHigh;
      x = rowHigh = 0;
    }
    const cell = { x, y, wide, high, left, up };
    x += wide;
    rowHigh = Math.max(rowHigh, high);
    widest = Math.max(widest, x);
    return cell;
  });
  const [across, down] = [widest, Math.max(4, y + rowHigh)];
  const to = penOn(across, down);
  letters.forEach(({ text, row }, i) => {
    const cell = cells[i];
    if (!cell || !to) return;
    to.fillStyle = '#fff';
    to.font = fontOf(row);
    to.setTransform(scale, 0, 0, scale, cell.x + room + cell.left * scale, cell.y + room + cell.up * scale);
    to.fillText(text, 0, 0);
  });
  const map = to && softened(to.canvas, 1.6 * scale, 5 * scale);
  const seen = map?.getContext('2d')?.getImageData(0, 0, across, down).data;
  const start = Math.min(...rows.map((row) => row.x)),
    width = Math.max(1, ...rows.map((row) => row.width));
  const faces: number[] = [],
    sides: number[] = [];
  letters.forEach((letter, i) => {
    const cell = cells[i];
    if (!cell) return;
    const { row } = letter;
    const homeX = row.x + letter.x - cell.left - room / scale,
      homeY = row.baseline - cell.up - room / scale;
    const middle = homeX + cell.wide / scale / 2;
    // Its turn is its place along the row: of two rows, both go together.
    const order = [middle, Math.min(1, Math.max(0, (middle - start) / width))] as const;
    faces.push(homeX, homeY, cell.wide / scale, cell.high / scale);
    faces.push(cell.x / across, cell.y / down, cell.wide / across, cell.high / down, ...order);
    const place = (px: number, py: number): [number, number] => [homeX + px / scale, homeY + py / scale];
    if (seen) outline(seen, across, cell, place, order, sides);
  });
  const corners = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
  const texture = picture(gl, map);
  const made = {
    faces: new Mesh(gl)
      .data(0, [2], corners)
      .indexed(new Uint16Array([0, 1, 2, 2, 1, 3]))
      .data(1, [4, 4, 2], new Float32Array(faces), true),
    sides: new Mesh(gl).data(0, [2], corners).data(1, [4, 4, 2], new Float32Array(sides), true),
  };
  return {
    ...made,
    texture,
    free() {
      made.faces.free();
      made.sides.free();
      gl.deleteTexture(texture);
    },
  };
}

/**
 * The letters as their drawing needs them (from white ones on nothing): red how much of a letter is here, green the
 * same a little blurred (its edge's slope, `near` pixels wide), blue much blurred (its shadow, `far`).
 */
function softened(words: HTMLCanvasElement, near: number, far: number): HTMLCanvasElement | null {
  const to = penOn(words.width, words.height);
  const from = penOn(words.width, words.height);
  if (!to || !from) return null;
  to.fillStyle = '#000';
  to.fillRect(0, 0, words.width, words.height);
  to.globalCompositeOperation = 'lighter';
  for (const [colour, blur] of [
    ['#f00', 0],
    ['#0f0', near],
    ['#00f', far],
  ] as const) {
    from.globalCompositeOperation = 'copy';
    from.filter = blur > 0 ? `blur(${blur.toFixed(2)}px)` : 'none';
    from.drawImage(words, 0, 0);
    from.filter = 'none';
    from.globalCompositeOperation = 'source-in';
    from.fillStyle = colour;
    from.fillRect(0, 0, words.width, words.height);
    to.drawImage(from.canvas, 0, 0);
  }
  return to.canvas;
}

/** The letters' picture as a texture, with smaller copies, its edges never wrapping. */
function picture(gl: WebGL2RenderingContext, map: HTMLCanvasElement | null): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  if (map) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, map);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  return texture;
}

/** A letter's outline, piece by piece: each piece's two ends and which way is out there (from the softened picture). */
export function outline(
  seen: ArrayLike<number>,
  width: number,
  cell: { x: number; y: number; wide: number; high: number },
  place: (px: number, py: number) => [number, number],
  order: readonly [number, number],
  out: number[],
): void {
  const at = (x: number, y: number, c: number): number => seen[(y * width + x) * 4 + c] ?? 0;
  const HALF = 127.5;
  const end = (x: number, y: number): void => {
    const i = Math.max(1, Math.min(width - 2, Math.round(x))),
      j = Math.max(1, Math.round(y));
    const nx = at(i - 1, j, 1) - at(i + 1, j, 1),
      ny = at(i, j - 1, 1) - at(i, j + 1, 1);
    const n = Math.hypot(nx, ny) || 1;
    out.push(...place(x - cell.x + 0.5, y - cell.y + 0.5), nx / n, ny / n);
  };
  for (let y = cell.y; y < cell.y + cell.high - 1; y++)
    for (let x = cell.x; x < cell.x + cell.wide - 1; x++) {
      const a = at(x, y, 0),
        b = at(x + 1, y, 0),
        c = at(x + 1, y + 1, 0),
        d = at(x, y + 1, 0);
      const which = (a > HALF ? 1 : 0) | (b > HALF ? 2 : 0) | (c > HALF ? 4 : 0) | (d > HALF ? 8 : 0);
      if (which === 0 || which === 15) continue;
      const part = (p: number, q: number) => (HALF - p) / (q - p);
      const cuts: [number, number][] = [];
      if (a > HALF !== b > HALF) cuts.push([x + part(a, b), y]);
      if (b > HALF !== c > HALF) cuts.push([x + 1, y + part(b, c)]);
      if (d > HALF !== c > HALF) cuts.push([x + part(d, c), y + 1]);
      if (a > HALF !== d > HALF) cuts.push([x, y + part(a, d)]);
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        const from = cuts[i],
          to = cuts[i + 1];
        if (!from || !to) continue;
        end(...from);
        end(...to);
        out.push(...order);
      }
    }
}
