/**
 * word-cascade-fade (Light relay), reworks, owns in / out / still / takeover.
 * p0 one opaque cell per measured word of the name line, p1 the relay dot riding the word boundaries,
 * p2 the boundary path. Keyframes: the rw2 data file (sha256 ab6fbb31...), sampled through ltSample29.
 * Painters: depositClip29 / wordBoundaryPoint29 / mergeToRibbon29 / boundaryMapMorph29 from lt-rework-painters-29.
 */
import {
  boundaryMapMorph29,
  depositClip29,
  mergeToRibbon29,
  wordBoundaryPoint29,
  type Pt29,
} from '../../rework/lt-rework-painters';
import { LT_REWORK_WORD_CASCADE_FADE_29 as design } from '../../rework/lt-rework-word-cascade-fade';
import type { ReviewedPoseFrame } from '../../lower-third';
import {
  registerLtMotion29,
  type LtBox29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNode29,
  type LtNodeFrame29,
} from '../kit/contract';
import { rw2bAway, rw2bClock, rw2bFromPlace, rw2bNum, rw2bOrnament, rw2bValue } from '../kit/rw2b-common';
import { ltOutFromLoop29 } from '../ground/out-from-loop';
import { lerp } from '../../../lerp';

/** Not in the JSON: the relay dot's opacity while it rides during in / takeover (the loop's own ceiling, 0.2). */
export const WORD_CASCADE_FADE_RELAY_OPACITY = 0.2;
/** Not in the JSON: the boundary path's stroke, 1080p px (rw2 scene value). */
export const WORD_CASCADE_FADE_PATH_STROKE_PX = 3;
/** Not in the JSON: the ribbon the cells merge into, 1080p px thick, centred on the boundary path (rw2 value). */
export const WORD_CASCADE_FADE_RIBBON_PX = 4;
/** Not in the JSON: a cell's corner radius, 1080p px (rw2 scene value). */
export const WORD_CASCADE_FADE_CELL_RX_PX = 6;
/** Not in the JSON: one em measured against the line height (the matra padding is JSON text.matraPaddingEm). */
export const WORD_CASCADE_FADE_EM_PER_LINE_HEIGHT = 1 / 1.2;
/** JSON text.matraPaddingEm. */
export const WORD_CASCADE_FADE_MATRA_PADDING_EM = 0.35;

const part = (id: string) => {
  const p = design.parts.find((q) => q.id === id);
  if (!p) throw new Error(`word-cascade-fade has no part ${id}`);
  return p;
};
const [P0, P1, P2] = [part('p0'), part('p1'), part('p2')];

interface Cell {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * One cell per measured word of the name line (whole words):
 * - in x, padded for the matras, but never past half the gap to the next word, so a cell never ends inside the next
 *   word's first cluster (or starts inside the previous word's last);
 * - in y, the authored P0 band grown to cover the measured name line and the word itself (the font's full height,
 *   where the tails of 'ુ', 'ૃ' and '્ર' hang), but never into the role line's box.
 */
function cellsOf(box: LtBox29): readonly Cell[] {
  const line = box.lines[0];
  if (!line) return [];
  const role = box.lines[1]?.rect;
  const pad = WORD_CASCADE_FADE_MATRA_PADDING_EM * line.rect.height * WORD_CASCADE_FADE_EM_PER_LINE_HEIGHT;
  const lineFoot = line.rect.y + line.rect.height;
  const words = line.words;
  return words.map((w, i) => {
    const prev = words[i - 1];
    const next = words[i + 1];
    const left = prev ? Math.max(0, Math.min(pad, (w.x - (prev.x + prev.width)) / 2)) : pad;
    const right = next ? Math.max(0, Math.min(pad, (next.x - (w.x + w.width)) / 2)) : pad;
    const foot = Math.min(
      Math.max(lineFoot, w.y + w.height),
      role ? Math.max(lineFoot, role.y) : Number.POSITIVE_INFINITY,
    );
    const top = Math.min(P0.y * box.height, line.rect.y, w.y);
    const bottom = Math.max((P0.y + P0.height) * box.height, foot);
    return { x: w.x - left, y: top, width: w.width + left + right, height: bottom - top };
  });
}
/** Word boundaries (x): each cell's left then right edge, as in the rw2 scene. */
const boundariesOf = (cells: readonly Cell[]): number[] => cells.flatMap((c) => [c.x, c.x + c.width]);
/** The boundary path's y (an outgoing band, ctx.from, carries its place in y; its word rects already do). */
const pathY = (box: LtBox29) => (box.y ?? 0) + (P2.y + P2.height / 2) * box.height;
const pathPts = (xs: readonly number[], y: number): Pt29[] => xs.map((x): Pt29 => [x, y]);
const pathD = (xs: readonly number[], y: number): string =>
  xs.length < 2
    ? ''
    : xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${String(rw2bNum(x))} ${String(rw2bNum(y))}`).join(' ');
const dotR = (box: LtBox29) => (P1.width * box.width) / 2;
const dotY = (box: LtBox29) => P1.y * box.height + dotR(box);

const cellRect = (c: Cell) => ({
  x: rw2bNum(c.x),
  y: rw2bNum(c.y),
  width: rw2bNum(c.width),
  height: rw2bNum(c.height),
});
const cellNodes = (
  cells: readonly Cell[],
  paint: (c: Cell, i: number) => Partial<LtNodeFrame29>,
): LtNodeFrame29[] => cells.map((c, i) => ({ id: `p0-${String(i)}`, ...paint(c, i) }));

/** The relay dot on the boundaries xs; lift moves it off its own row (a takeover's, toward the outgoing band). */
function relayDot(
  box: LtBox29,
  xs: readonly number[],
  progress: number,
  opacity: number,
  lift = 0,
): LtNodeFrame29 {
  const at = wordBoundaryPoint29(xs, dotY(box) + lift, progress);
  if (!at) return { id: 'p1', opacity: 0 };
  return {
    id: 'p1',
    cx: rw2bNum(at[0]),
    cy: rw2bNum(at[1]),
    r: rw2bNum(dotR(box)),
    opacity: rw2bNum(opacity),
  };
}

/** The native faces; panelAt places the panel (a takeover's, at the outgoing band's place: rw2bFromPlace). */
function native(
  panel: number,
  name: number,
  role: number,
  panelAt: { x?: number; y?: number } = {},
): ReviewedPoseFrame {
  return {
    panel: { op: rw2bNum(panel), ...panelAt },
    accent: { op: 0 },
    flare: { op: 0 },
    name: { op: rw2bNum(name) },
    role: { op: rw2bNum(role) },
  };
}

/** Resample a boundary list to n points (by index fraction). */
function resampleX(list: readonly number[], n: number, i: number): number {
  const f = n > 1 ? i / (n - 1) : 0;
  const k = f * (list.length - 1);
  const lo = Math.floor(k);
  const a = list[lo] ?? 0;
  const b = list[Math.min(list.length - 1, lo + 1)] ?? a;
  return lerp(a, b, k - lo);
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const { box } = ctx;
  const cells = cellsOf(box);
  const xs = boundariesOf(cells);
  const y = pathY(box);
  const v = (target: string, property: string, at: number) => rw2bValue(design, phase, target, property, at);
  const t = rw2bClock(design, phase, ms, ctx);
  const relayOp = rw2bOrnament(WORD_CASCADE_FADE_RELAY_OPACITY, ctx);
  const path = (draw: number, opacity: number): LtNodeFrame29 => ({
    id: 'p2',
    d: pathD(xs, y),
    dashArray: `${String(rw2bNum(draw))} 1`,
    dashOffset: 0,
    opacity: rw2bNum(rw2bOrnament(opacity, ctx)),
  });
  const landed = (): LtMotionFrame29 => ({
    native: native(1, 1, 1),
    nodes: [
      ...cellNodes(cells, (c) => ({ ...cellRect(c), clipPath: '', opacity: 1 })),
      relayDot(box, xs, 1, relayOp),
      path(1, 1),
    ],
  });
  if (ctx.reduced) return phase === 'takeover' ? { ...landed(), fromWords: 0 } : landed();
  if (phase === 'in') {
    const name = v('name', 'opacity', t);
    const deposit = v('p0[*word]', 'depositProgress', t);
    return {
      native: native(name, name, v('role', 'opacity', t)),
      nodes: [
        ...cellNodes(cells, (c) => ({ ...cellRect(c), clipPath: depositClip29(deposit), opacity: 1 })),
        relayDot(box, xs, v('p1', 'wordBoundaryProgress', t), relayOp),
        path(v('p2', 'drawProgress', t), 1),
      ],
    };
  }
  if (phase === 'out') {
    const merge = v('p0[*word]', 'mergeToRibbon', t);
    const fade = v('p2', 'opacity', t);
    const ribbon = {
      y: y - (WORD_CASCADE_FADE_RIBBON_PX * box.px) / 2,
      height: WORD_CASCADE_FADE_RIBBON_PX * box.px,
    };
    const name = v('name', 'opacity', t);
    return {
      native: native(name, name, v('role', 'opacity', t)),
      nodes: [
        // The cells dissolve with the boundary path they merged onto (the JSON gives the dissolve to p2 only).
        ...cellNodes(cells, (c) => ({
          ...cellRect(mergeToRibbon29(c, ribbon, merge)),
          clipPath: '',
          opacity: rw2bNum(fade),
        })),
        relayDot(box, xs, 1, 0),
        path(1, fade),
      ],
    };
  }
  if (phase === 'still') {
    return {
      native: native(1, 1, 1),
      nodes: [
        ...cellNodes(cells, (c) => ({ ...cellRect(c), clipPath: '', opacity: 1 })),
        relayDot(box, xs, v('p1', 'wordBoundaryProgress', t), rw2bOrnament(v('p1', 'opacity', t), ctx)),
        path(1, 1),
      ],
    };
  }
  // takeover: one relay path bridges the outgoing word boundaries to these; the dot rides the bridge.
  const fromCells = ctx.from ? cellsOf(ctx.from) : cells;
  const fromXs = boundariesOf(fromCells);
  const fromY = ctx.from ? pathY(ctx.from) : y;
  const m = v('shared.relay', 'boundaryMapMorph', t);
  const fromShare = rw2bNum(Math.min(1, Math.max(0, 1 - m)));
  // Everything starts at the outgoing band's place (ctx.from x/y) and moves home with the relay. The outgoing word
  // boundaries (fromXs) and fromY already stand there; the cells, the dot's row and the panel get the rest.
  const away = rw2bAway(ctx, m);
  const bridge =
    fromXs.length >= 2 && xs.length >= 2 ? boundaryMapMorph29(pathPts(fromXs, fromY), pathPts(xs, y), m) : '';
  const n = Math.max(fromXs.length, xs.length);
  const morphed = Array.from({ length: n }, (_, i) => lerp(resampleX(fromXs, n, i), resampleX(xs, n, i), m));
  const deposit = v('to.p0[*word]', 'depositProgress', t);
  const to = v('to.words', 'opacity', t);
  return {
    native: native(1, to, to, rw2bFromPlace(ctx, m)),
    fromWords: rw2bNum(v('from.words', 'opacity', t)),
    nodes: [
      ...cellNodes(cells, (c) => ({
        ...cellRect({ ...c, x: c.x + away.x, y: c.y + away.y }),
        clipPath: depositClip29(deposit),
        opacity: 1,
      })),
      // The relay starts on the outgoing word boundaries: its colour goes from the outgoing look's accent with it.
      { ...relayDot(box, morphed, 1, relayOp, away.y), fromInk: fromShare },
      {
        id: 'p2',
        d: bridge,
        dashArray: '1 1',
        dashOffset: 0,
        opacity: rw2bNum(rw2bOrnament(1, ctx)),
        fromInk: fromShare,
      },
    ],
  };
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const cells = cellsOf(box);
  const xs = boundariesOf(cells);
  const at = wordBoundaryPoint29(xs, dotY(box), 1);
  return [
    ...cells.map((c, i): LtNode29 => ({
      id: `p0-${String(i)}`,
      part: 'p0',
      kind: 'rect',
      fill: 'ground',
      rest: { ...cellRect(c), rx: WORD_CASCADE_FADE_CELL_RX_PX * box.px, opacity: 1 },
    })),
    {
      id: 'p2',
      part: 'p2',
      kind: 'path',
      stroke: 'accent',
      strokeWidth: WORD_CASCADE_FADE_PATH_STROKE_PX * box.px,
      rest: { d: pathD(xs, pathY(box)), dashArray: '1 1', dashOffset: 0, opacity: 1 },
    },
    {
      id: 'p1',
      part: 'p1',
      kind: 'dot',
      fill: 'accent',
      rest: {
        cx: rw2bNum(at?.[0] ?? 0),
        cy: rw2bNum(at?.[1] ?? 0),
        r: rw2bNum(dotR(box)),
        opacity: at ? WORD_CASCADE_FADE_RELAY_OPACITY : 0,
      },
    },
  ];
}

export const wordCascadeFade29: LtMotion29 = ltOutFromLoop29({
  id: 'word-cascade-fade',
  kind: 'rework',
  sha256: design.sha256,
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: design.in.durationMs,
  outMs: design.out.durationMs,
  takeoverMs: design.takeover.durationMs,
  loopMs: design.loop.durationMs,
  scene,
  frame,
});
registerLtMotion29(wordCascadeFade29);
