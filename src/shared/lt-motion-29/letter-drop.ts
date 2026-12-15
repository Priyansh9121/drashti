/**
 * letter-drop ("Cluster cells"): round dots expand into whole-grapheme reading cells, a role line draws.
 * Words stay native and only fade. Geometry: authored x/width of per-grapheme parts map onto each grapheme of the
 * name line (padded 0.35em at the line's ends), y/height onto the band height; p2 spans the role line.
 */
import {
  paintCellToDot29,
  paintDotToCell29,
  paintDraw29,
  paintHighlight29,
  paintRelay29,
  morphRects29,
} from '../lower-third-rework-painters-29-rw3';
import {
  registerLtMotion29,
  ltLoopMs29,
  type LtBox29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionPhase29,
  type LtNode29,
  type LtNodeFrame29,
  type LtRect29,
} from './contract';
import {
  CALM_IN_MS_29,
  CALM_OUT_MS_29,
  CALM_TAKEOVER_MS_29,
  CELL_EDGE_PX_29,
  CELL_RADIUS_PX_29,
  HIGHLIGHT_PEAK_29,
  at,
  authoredMs,
  centreX,
  emOf,
  highlightDash,
  keysOf,
  modeOf,
  nativeOf,
  outline,
  padRuns,
  shaOf,
} from './rw3a-kit';

const ID = 'letter-drop';
const K = {
  inDot: keysOf(ID, 'in', 'p0[*grapheme]', 'opacity'),
  inCell: keysOf(ID, 'in', 'p1[*grapheme]', 'dotToCell'),
  inLine: keysOf(ID, 'in', 'p2', 'drawProgress'),
  inName: keysOf(ID, 'in', 'name', 'opacity'),
  inRole: keysOf(ID, 'in', 'role', 'opacity'),
  outCell: keysOf(ID, 'out', 'p1[*grapheme]', 'cellToDot'),
  outDot: keysOf(ID, 'out', 'p0[*grapheme]', 'opacity'),
  outName: keysOf(ID, 'out', 'name', 'opacity'),
  outRole: keysOf(ID, 'out', 'role', 'opacity'),
  toMorph: keysOf(ID, 'takeover', 'shared.cells', 'graphemeContourMorph'),
  toCell: keysOf(ID, 'takeover', 'to.p1[*grapheme]', 'opacity'),
  toFrom: keysOf(ID, 'takeover', 'from.words', 'opacity'),
  toTo: keysOf(ID, 'takeover', 'to.words', 'opacity'),
  loopRelay: keysOf(ID, 'loop', 'p1[*grapheme].edge', 'relayProgress'),
  loopOp: keysOf(ID, 'loop', 'p1[*grapheme].edge', 'opacity'),
};
const IN_MS = 700;
const OUT_MS = 420;
const TAKEOVER_MS = 600;
const LOOP_MS = 12000;
const CALM_ORNAMENT_OP = 0.1;
const DOT = { y: 0.2, h: 0.02 };
const CELL = { y: 0.08, h: 0.46 };
const LINE = { y: 0.75, h: 0.008 };

interface Geo {
  px: number;
  cells: LtRect29[];
  dotY: number;
  dotR: number;
  radius: number;
  lineY: number;
  lineX1: number;
  lineX2: number;
  lineW: number;
}
const cellRects = (box: LtBox29): LtRect29[] => {
  const line = box.lines[0];
  return padRuns(line?.graphemes ?? [], emOf(line), box.width).map((r) => ({
    x: r.x,
    y: CELL.y * box.height,
    width: r.width,
    height: CELL.h * box.height,
  }));
};
function geo(box: LtBox29): Geo {
  const role = box.lines[1]?.rect;
  return {
    px: box.px,
    cells: cellRects(box),
    dotY: (DOT.y + DOT.h / 2) * box.height,
    dotR: (DOT.h / 2) * box.height,
    radius: CELL_RADIUS_PX_29 * box.px,
    lineY: (LINE.y + LINE.h / 2) * box.height,
    lineX1: role ? role.x : 0,
    lineX2: role ? role.x + role.width : box.width,
    lineW: LINE.h * box.height,
  };
}

interface State {
  dotOp: number;
  /** 'in' dotToCell value, or the out cellToDot value, or a ready rect list from a takeover morph. */
  cell: { kind: 'in' | 'out'; v: number } | { kind: 'rects'; rects: readonly LtRect29[] };
  cellOp: number;
  draw: number;
  relay: number;
  edgeOp: number;
}
const LANDED: State = { dotOp: 0, cell: { kind: 'in', v: 1 }, cellOp: 1, draw: 1, relay: 0, edgeOp: 0 };

function cellPaint(g: Geo, s: State, i: number, r: LtRect29): LtRect29 & { rx: number } {
  const dot = { x: centreX(r), y: g.dotY };
  if (s.cell.kind === 'rects') {
    const m = s.cell.rects[i] ?? r;
    return { x: m.x, y: m.y, width: m.width, height: m.height, rx: g.radius };
  }
  const p = (s.cell.kind === 'in' ? paintDotToCell29 : paintCellToDot29)(s.cell.v, dot, g.dotR, r, g.radius);
  return { x: p.x, y: p.y, width: p.width, height: p.height, rx: p.rx };
}

function paint(g: Geo, s: State, mul: number): LtNodeFrame29[] {
  const relay = paintRelay29(s.relay, g.cells.length);
  const nodes: LtNodeFrame29[] = [];
  g.cells.forEach((r, i) => {
    nodes.push({
      id: `p0-${i}`,
      opacity: s.dotOp * mul,
      cx: centreX(r),
      cy: g.dotY,
      r: g.dotR,
    });
  });
  g.cells.forEach((r, i) => {
    // A cell at exactly the dot is the p0 dot's job: it is hidden there so p0's authored opacity is what shows.
    const atDot = s.cell.kind !== 'rects' && (s.cell.kind === 'in' ? s.cell.v <= 0 : s.cell.v >= 1);
    nodes.push({ id: `p1-${i}`, opacity: atDot ? 0 : s.cellOp * mul, ...cellPaint(g, s, i, r) });
  });
  g.cells.forEach((r, i) => {
    const h = relay[i] ?? paintHighlight29(0);
    nodes.push({
      id: `p1-edge-${i}`,
      opacity: s.edgeOp * (h.opacity / HIGHLIGHT_PEAK_29),
      d: outline(r, g.radius),
      dashArray: highlightDash,
      dashOffset: h.strokeDashoffset,
    });
  });
  const line = paintDraw29(s.draw);
  nodes.push({
    id: 'p2',
    opacity: line.opacity * mul,
    x1: g.lineX1,
    y1: g.lineY,
    x2: g.lineX2,
    y2: g.lineY,
    dashArray: line.strokeDasharray,
    dashOffset: line.strokeDashoffset,
  });
  return nodes;
}

function sceneNodes(ctx: LtMotionContext29): LtNode29[] {
  const g = geo(ctx.box);
  const rest = new Map(paint(g, LANDED, 1).map((n) => [n.id, n]));
  const out: LtNode29[] = [];
  const add = (id: string, part: string, kind: LtNode29['kind'], extra: Partial<LtNode29>) => {
    const { id: _id, ...paintOf } = rest.get(id) ?? { id };
    out.push({ id, part, kind, rest: paintOf, ...extra });
  };
  g.cells.forEach((_, i) => add(`p0-${i}`, 'p0', 'dot', { fill: 'accent' }));
  g.cells.forEach((_, i) =>
    add(`p1-${i}`, 'p1', 'rect', {
      fill: 'ground',
      stroke: 'accent',
      strokeWidth: CELL_EDGE_PX_29 * ctx.box.px,
    }),
  );
  g.cells.forEach((_, i) => add(`p1-edge-${i}`, 'p1', 'path', { stroke: 'text', strokeWidth: ctx.box.px }));
  add('p2', 'p2', 'line', { stroke: 'accent', strokeWidth: g.lineW });
  return out;
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29) {
  const mode = modeOf(ctx);
  const g = geo(ctx.box);

  if (phase === 'in' || phase === 'out') {
    const isIn = phase === 'in';
    const t = authoredMs(mode, ms, isIn ? IN_MS : OUT_MS, isIn ? CALM_IN_MS_29 : CALM_OUT_MS_29);
    const nameK = isIn ? K.inName : K.outName;
    const roleK = isIn ? K.inRole : K.outRole;
    const name = mode === 'reduced' && isIn ? 1 : at(nameK, t);
    const role = mode === 'reduced' && isIn ? 1 : at(roleK, t);
    const native = nativeOf(name, role);
    if (mode === 'reduced') return { native, nodes: paint(g, LANDED, isIn ? 1 : at(nameK, t)) };
    if (mode === 'calm') return { native, nodes: paint(g, LANDED, CALM_ORNAMENT_OP * name) };
    if (isIn) {
      return {
        native,
        nodes: paint(
          g,
          {
            ...LANDED,
            dotOp: at(K.inDot, t),
            cell: { kind: 'in', v: at(K.inCell, t) },
            draw: at(K.inLine, t),
          },
          1,
        ),
      };
    }
    return {
      native,
      nodes: paint(g, { ...LANDED, dotOp: at(K.outDot, t), cell: { kind: 'out', v: at(K.outCell, t) } }, 1),
    };
  }

  if (phase === 'takeover') {
    const t = authoredMs(mode, ms, TAKEOVER_MS, CALM_TAKEOVER_MS_29);
    if (mode === 'reduced') return { native: nativeOf(1, 1), nodes: paint(g, LANDED, 1), fromWords: 0 };
    const to = at(K.toTo, t);
    const native = nativeOf(to, to);
    const fromWords = at(K.toFrom, t);
    if (mode === 'calm') return { native, nodes: paint(g, LANDED, CALM_ORNAMENT_OP), fromWords };
    const from = ctx.from ? cellRects(ctx.from) : g.cells;
    const rects = morphRects29(at(K.toMorph, t), from.length ? from : g.cells, g.cells);
    return {
      native,
      fromWords,
      nodes: paint(g, { ...LANDED, cell: { kind: 'rects', rects }, cellOp: at(K.toCell, t) }, 1),
    };
  }

  const base = { native: nativeOf(1, 1) };
  if (mode === 'reduced') return { ...base, nodes: paint(g, LANDED, 1) };
  if (mode === 'calm') return { ...base, nodes: paint(g, LANDED, CALM_ORNAMENT_OP) };
  const t = ltLoopMs29(ms, LOOP_MS);
  return { ...base, nodes: paint(g, { ...LANDED, relay: at(K.loopRelay, t), edgeOp: at(K.loopOp, t) }, 1) };
}

export const letterDrop29: LtMotion29 = {
  id: ID,
  kind: 'rework',
  sha256: shaOf(ID),
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: IN_MS,
  outMs: OUT_MS,
  takeoverMs: TAKEOVER_MS,
  loopMs: LOOP_MS,
  scene: sceneNodes,
  frame,
};
registerLtMotion29(letterDrop29);
