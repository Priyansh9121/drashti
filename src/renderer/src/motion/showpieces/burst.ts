import { besideLive31 } from './beside-live';
import { flourish31, showpiece31 } from './showpiece';

/*
 * A burst of small bright pieces from a place on the window (alpha.31, the owner's 23 Dec picture of 20: "Confetti
 * burst" and "Like button"): paper in the colour's own six paints when files have all come in or the setup is done, and
 * a few gold sparks when a heart is given. One small picture, gone with its last piece; never while anything is live.
 */

interface Piece {
  /** Its way out, in pixels a second, its spin, its size and which paint it is. */
  x: number;
  y: number;
  spin: number;
  size: number;
  paint: number;
}
interface Burst {
  pieces: number;
  ms: number;
  /** How hard it is thrown, how wide (in turns) and which way (0 is up), and the pull down. */
  speed: number;
  spread: number;
  fall: number;
  size: number;
  /** The picture's reach round the place it starts at. */
  reach: { x: number; up: number; down: number };
}
export const BURSTS31 = {
  confetti: {
    pieces: 170,
    ms: 2200,
    speed: 1500,
    spread: 0.36,
    fall: 900,
    size: 9,
    reach: { x: 600, up: 560, down: 520 },
  },
  sparks: {
    pieces: 20,
    ms: 640,
    speed: 230,
    spread: 1,
    fall: 150,
    size: 4,
    reach: { x: 90, up: 90, down: 90 },
  },
} as const satisfies Record<string, Burst>;

/** What the colour paints its jobs with: Next, a switch, what is chosen, a level, the hand's. */
const JOBS = ['nx', 'tg', 'ch', 'sl', 'h2', 'live'];
const GOLD = ['#f6d77a', '#e9b949', '#fff3cf', '#c88f1c'];

/** The pieces of a burst: the same however often it is asked for, with `luck` its only chance. */
export function piecesOf31(burst: Burst, paints: number, luck: () => number = Math.random): Piece[] {
  return Array.from({ length: burst.pieces }, (_, i) => {
    const way = (luck() - 0.5) * burst.spread * Math.PI * 2;
    const speed = burst.speed * (0.45 + 0.55 * luck());
    return {
      x: Math.sin(way) * speed,
      y: -Math.cos(way) * speed,
      spin: (luck() - 0.5) * 16,
      size: burst.size * (0.6 + 0.6 * luck()),
      paint: i % paints,
    };
  });
}

/** Where a piece is `s` seconds after it was thrown: the air slows it, and it falls. */
export function thrown31(piece: Piece, fall: number, s: number): { x: number; y: number } {
  const slowed = (1 - Math.exp(-2.6 * s)) / 2.6;
  return { x: piece.x * slowed, y: piece.y * slowed + (fall * s * s) / 3.4 };
}

/** Throw it from the middle of `from` (a part of the window, or how to find it); nothing while something is live, or where movement is not wanted. */
export function burst31(kind: keyof typeof BURSTS31, from: Element | string | null): void {
  try {
    // The heart's few sparks are a small answer, drawn on a slow computer too.
    const may = kind === 'sparks' ? flourish31 : showpiece31;
    if (typeof document !== 'undefined' && may()) throwIt(kind, from, may);
  } catch {
    // What it is thrown for is done all the same.
  }
}
function throwIt(kind: keyof typeof BURSTS31, from: Element | string | null, may: () => boolean): void {
  const box = (typeof from === 'string' ? document.querySelector(from) : from)?.getBoundingClientRect();
  if (!box || box.width === 0) return;
  const pen = document.createElement('canvas').getContext('2d');
  if (!pen) return;
  const burst: Burst = BURSTS31[kind];
  const { reach } = burst;
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const room = besideLive31(box);
  const left = Math.max(room.left, x - reach.x);
  const top = Math.max(room.top, y - reach.up);
  const width = Math.min(room.right, x + reach.x) - left;
  const height = Math.min(room.bottom, y + reach.down) - top;
  // Paper is as good at one picture point to a point; a spark is small, and drawn sharp.
  const scale = kind === 'sparks' ? Math.min(2, devicePixelRatio || 1) : 1;
  const { canvas } = pen;
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset['showpiece'] = kind;
  canvas.style.cssText = `position:fixed;left:${String(left)}px;top:${String(top)}px;width:${String(width)}px;height:${String(height)}px;pointer-events:none;z-index:60`;
  const style = getComputedStyle(document.body);
  // A job's paint may be a shaded one: its middle colour is the one seen.
  const own = (kind === 'confetti' ? JOBS : []).flatMap((job) => {
    const all = style.getPropertyValue(`--console-${job}`).match(/#[0-9a-f]{6}/giu) ?? [];
    return all[all.length >> 1] ?? [];
  });
  const paints = [...own, ...GOLD];
  const pieces = piecesOf31(burst, paints.length);
  let start = 0;
  const frame = (now: number): void => {
    start ||= now;
    const at = (now - start) / burst.ms;
    if (at >= 1 || !may()) {
      canvas.remove();
      return;
    }
    const s = (now - start) / 1000;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.globalAlpha = Math.min(1, (1 - at) * 3);
    for (const piece of pieces) {
      const to = thrown31(piece, burst.fall, s);
      // Paper turns over as it falls, so its width comes and goes; a spark only shrinks.
      const turn = kind === 'sparks' ? 1 - at * 0.8 : Math.abs(Math.cos(piece.spin * s + piece.paint));
      const angle = piece.spin * s * 0.4;
      const cos = Math.cos(angle) * scale;
      const sin = Math.sin(angle) * scale;
      pen.setTransform(cos, sin, -sin, cos, (x - left + to.x) * scale, (y - top + to.y) * scale);
      pen.fillStyle = paints[piece.paint] ?? '#e9b949';
      const long = kind === 'sparks' ? piece.size * turn : piece.size * 1.5;
      pen.fillRect((-piece.size * turn) / 2, -long / 2, piece.size * turn, long);
    }
    requestAnimationFrame(frame);
  };
  document.body.append(canvas);
  requestAnimationFrame(frame);
}
