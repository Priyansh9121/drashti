import { joinConjuncts, letters as wholeLetters, readsRightToLeft } from '../../../../../shared/words/text';
import { clamp, type FilmRow } from './film';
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
  readonly faces: Mesh;
  readonly sides: readonly Mesh[];
  readonly texture: WebGLTexture;
  /** Has every letter cut whose turn in its row (0 to 1) has come: a few a frame, so that none waits for a long name. */
  until(turn: number): void;
  free(): void;
}

const fontOf = (row: FilmRow): string => `${String(row.weight)} ${String(row.size)}px ${row.family}`;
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
    : joinConjuncts(wholeLetters()?.segment(text) ?? []).map(({ segment }) => ({ segment }));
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
 * of the picture, its middle and its turn in the row) and its sides. None is cut yet (`until`).
 */
export function solidLetters(
  gl: WebGL2RenderingContext,
  rows: readonly FilmRow[],
  scale: number,
): SolidLetters {
  const room = Math.ceil(ROOM * scale);
  const start = Math.min(...rows.map((row) => row.x)),
    width = Math.max(1, ...rows.map((row) => row.width));
  let x = 0,
    y = 0,
    rowHigh = 0,
    across = 4,
    most = 1;
  const cells = rows
    .flatMap((row) => cutLetters(row.text, fontOf(row)).map((letter) => ({ letter, row })))
    .map(({ letter, row }) => {
      const m = measure(fontOf(row), letter.text);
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
      const homeX = row.x + letter.x - left - room / scale,
        homeY = row.baseline - up - room / scale;
      const middle = homeX + wide / scale / 2;
      // Its turn is its place along the row: of two rows, both go together.
      const order = [middle, clamp((middle - start) / width)] as const;
      const cell = { text: letter.text, row, x, y, wide, high, left, up, homeX, homeY, order };
      x += wide;
      rowHigh = Math.max(rowHigh, high);
      across = Math.max(across, x);
      most = Math.max(most, wide);
      return cell;
    });
  const down = Math.max(4, y + rowHigh);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(across, down))) + 1, gl.RGBA8, across, down);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const corners = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
  const faces = new Mesh(gl)
    .data(0, [2], corners)
    .indexed(new Uint16Array([0, 1, 2, 2, 1, 3]))
    .data(
      1,
      [4, 4, 2],
      new Float32Array(
        cells.flatMap((c) => [
          ...[c.homeX, c.homeY, c.wide / scale, c.high / scale],
          ...[c.x / across, c.y / down, c.wide / across, c.high / down, ...c.order],
        ]),
      ),
      true,
    );
  const sides: Mesh[] = [];
  const waiting = [...cells].sort((a, b) => b.order[1] - a.order[1]);
  const pens = softPens(most, Math.max(1, ...cells.map((cell) => cell.high)));
  return {
    faces,
    sides,
    texture,
    until(turn) {
      const pieces: number[] = [];
      gl.bindTexture(gl.TEXTURE_2D, texture);
      // The first at once: its drawing is made ready with it.
      const due = (cell: (typeof cells)[number]) => cell.order[1] <= turn || waiting.length === cells.length;
      for (let cell = waiting.at(-1); cell && due(cell); cell = waiting.at(-1)) {
        const { row, text, left, up, homeX, homeY } = cell;
        waiting.pop();
        const seen = pens?.(cell.wide, cell.high, 1.6 * scale, 5 * scale, (pen) => {
          pen.font = fontOf(row);
          pen.direction = row.direction;
          pen.textAlign = 'left';
          pen.setTransform(scale, 0, 0, scale, room + left * scale, room + up * scale);
          pen.fillText(text, 0, 0);
        });
        if (!seen) continue;
        gl.texSubImage2D(
          ...([gl.TEXTURE_2D, 0, cell.x, cell.y, cell.wide, cell.high] as const),
          ...([gl.RGBA, gl.UNSIGNED_BYTE, seen] as const),
        );
        outline(
          seen,
          cell.wide,
          { x: 0, y: 0, wide: cell.wide, high: cell.high },
          (px, py) => [homeX + px / scale, homeY + py / scale],
          cell.order,
          pieces,
        );
      }
      if (pieces.length === 0) return;
      gl.generateMipmap(gl.TEXTURE_2D);
      sides.push(new Mesh(gl).data(0, [2], corners).data(1, [4, 4, 2], new Float32Array(pieces), true));
    },
    free() {
      faces.free();
      for (const some of sides) some.free();
      gl.deleteTexture(texture);
    },
  };
}

/** Draws white letters on nothing and gives them back as their drawing needs them. */
type SoftPens = (
  wide: number,
  high: number,
  near: number,
  far: number,
  write: (pen: CanvasRenderingContext2D) => void,
) => Uint8ClampedArray;

/**
 * Red how much of a letter is here, green the same a little blurred (its edge's slope, `near` pixels wide), blue much
 * blurred (its shadow, `far`). Null without a page.
 */
function softPens(mostWide: number, mostHigh: number): SoftPens | null {
  const words = penOn(mostWide, mostHigh),
    one = penOn(mostWide, mostHigh),
    all = penOn(mostWide, mostHigh);
  if (!words || !one || !all) return null;
  words.fillStyle = '#fff';
  return (wide, high, near, far, write) => {
    words.setTransform(1, 0, 0, 1, 0, 0);
    words.clearRect(0, 0, mostWide, mostHigh);
    write(words);
    all.globalCompositeOperation = 'copy';
    all.fillStyle = '#000';
    all.fillRect(0, 0, wide, high);
    all.globalCompositeOperation = 'lighter';
    for (const [colour, blur] of [
      ['#f00', 0],
      ['#0f0', near],
      ['#00f', far],
    ] as const) {
      one.globalCompositeOperation = 'copy';
      one.filter = blur > 0 ? `blur(${blur.toFixed(2)}px)` : 'none';
      one.drawImage(words.canvas, 0, 0);
      one.filter = 'none';
      one.globalCompositeOperation = 'source-in';
      one.fillStyle = colour;
      one.fillRect(0, 0, wide, high);
      all.drawImage(one.canvas, 0, 0);
    }
    return all.getImageData(0, 0, wide, high).data;
  };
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
