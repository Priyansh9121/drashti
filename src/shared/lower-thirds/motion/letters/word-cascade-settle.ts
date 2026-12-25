/**
 * word-cascade-settle ("Suspended line"): an overhead rule draws, connectors extend to word-sized cells, the cells
 * settle 12px. Words stay native and only fade (native.name / native.role).
 * Geometry: authored x/width of per-word parts map onto each word (padded 0.35em), y/height onto the band height.
 */
import {
  paintDashDetach29,
  morphPoints29,
  paintHighlight29,
} from '../../rework/lower-third-rework-painters-rw3';
import {
  registerLtMotion29,
  ltLoopMs29,
  type LtBox29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionPhase29,
  type LtNode29,
  type LtNodeFrame29,
} from '../kit/contract';
import {
  CALM_IN_MS_29,
  CALM_OUT_MS_29,
  CALM_TAKEOVER_MS_29,
  CELL_EDGE_PX_29,
  CELL_RADIUS_PX_29,
  DASH_COUNT_29,
  DASH_DROP_PX_29,
  HIGHLIGHT_PEAK_29,
  shaOf,
  at,
  authoredMs,
  centreX,
  emOf,
  highlightDash,
  keysOf,
  liftOf,
  modeOf,
  nativeOf,
  padRuns,
  panelAt,
  translateOf,
} from '../kit/rw3a-kit';
import { ltOutFromLoop29 } from '../ground/out-from-loop';

const ID = 'word-cascade-settle';
const K = {
  inRule: keysOf(ID, 'in', 'p0', 'scaleX'),
  inConn: keysOf(ID, 'in', 'p1[*word]', 'scaleY'),
  inCell: keysOf(ID, 'in', 'p2[*word]', 'translateYpx'),
  inName: keysOf(ID, 'in', 'name', 'opacity'),
  inRole: keysOf(ID, 'in', 'role', 'opacity'),
  outDash: keysOf(ID, 'out', 'p1[*word]', 'dashDetach'),
  outCell: keysOf(ID, 'out', 'p2[*word]', 'opacity'),
  outRule: keysOf(ID, 'out', 'p0', 'opacity'),
  outName: keysOf(ID, 'out', 'name', 'opacity'),
  outRole: keysOf(ID, 'out', 'role', 'opacity'),
  toMorph: keysOf(ID, 'takeover', 'shared.connectors', 'endpointMorph'),
  toCell: keysOf(ID, 'takeover', 'to.p2[*word]', 'opacity'),
  toFrom: keysOf(ID, 'takeover', 'from.words', 'opacity'),
  toTo: keysOf(ID, 'takeover', 'to.words', 'opacity'),
  loopHl: keysOf(ID, 'loop', 'p0+p1', 'contourHighlight'),
  loopOp: keysOf(ID, 'loop', 'p0+p1', 'opacity'),
};
const IN_MS = 700;
const OUT_MS = 420;
const TAKEOVER_MS = 600;
const LOOP_MS = 12000;
const CALM_ORNAMENT_OP = 0.1;
const RULE = { y: 0.02, h: 0.008 };
const CONN = { y: 0.06, h: 0.22 };

interface Geo {
  W: number;
  H: number;
  px: number;
  /** The rule's left end: 0 (a takeover starts it where the outgoing band is drawn). */
  ruleX: number;
  ruleY: number;
  ruleW: number;
  connY1: number;
  connY2: number;
  centres: number[];
  cells: { x: number; y: number; width: number; height: number }[];
  radius: number;
}
function geo(box: LtBox29): Geo {
  const line = box.lines[0];
  const words = line?.words ?? [];
  // Cells sit on the measured words (x, y, width, height), padded 0.35em; only the rule is band-relative.
  const cells = padRuns(words, emOf(line), box).map((r) => ({
    x: r.x,
    y: r.y,
    width: r.width,
    height: r.height,
  }));
  const connY1 = CONN.y * box.height;
  const top = Math.min(...cells.map((c) => c.y), Number.POSITIVE_INFINITY);
  return {
    W: box.width,
    H: box.height,
    px: box.px,
    ruleX: 0,
    ruleY: (RULE.y + RULE.h / 2) * box.height,
    ruleW: RULE.h * box.height,
    connY1: CONN.y * box.height,
    connY2: Number.isFinite(top) ? Math.max(connY1 + box.px, top) : (CONN.y + CONN.h) * box.height,
    centres: cells.map(centreX),
    cells,
    radius: CELL_RADIUS_PX_29 * box.px,
  };
}

/** One frame's numbers; every node is repainted in full each frame so a seek never leaves stale paint. */
interface State {
  ruleSx: number;
  ruleOp: number;
  connSy: number;
  connOp: number;
  connX?: readonly number[];
  dash?: { dashArray: string; dashOffset: number; transform: string };
  cellTy: number;
  cellOp: number;
  hl: number;
  hlOp: number;
}
const LANDED: State = { ruleSx: 1, ruleOp: 1, connSy: 1, connOp: 1, cellTy: 0, cellOp: 1, hl: 0, hlOp: 0 };

function paint(g: Geo, s: State, mul: number): LtNodeFrame29[] {
  const nodes: LtNodeFrame29[] = [
    {
      id: 'p0',
      opacity: s.ruleOp * mul,
      x1: g.ruleX,
      y1: g.ruleY,
      x2: g.ruleX + g.W,
      y2: g.ruleY,
      transform: `scaleX(${s.ruleSx})`,
      origin: '0% 50%',
    },
    { id: 'p0-hl', ...hlPaint(s), x1: g.ruleX, y1: g.ruleY, x2: g.ruleX + g.W, y2: g.ruleY },
  ];
  g.cells.forEach((cell, i) => {
    const cx = s.connX?.[i] ?? g.centres[i] ?? centreX(cell);
    nodes.push(
      {
        id: `p1-${i}`,
        opacity: s.connOp * mul,
        x1: cx,
        y1: g.connY1,
        x2: cx,
        y2: g.connY2,
        transform: s.dash ? s.dash.transform : `scaleY(${s.connSy})`,
        origin: '50% 0%',
        dashArray: s.dash ? s.dash.dashArray : '1 0',
        dashOffset: s.dash ? s.dash.dashOffset : 0,
      },
      { id: `p1-hl-${i}`, ...hlPaint(s), x1: cx, y1: g.connY1, x2: cx, y2: g.connY2 },
      {
        id: `p2-${i}`,
        opacity: s.cellOp * mul,
        ...cell,
        rx: g.radius,
        transform: translateOf(0, s.cellTy * g.px),
      },
    );
  });
  return nodes;
}
function hlPaint(s: State) {
  const h = paintHighlight29(s.hl);
  return {
    opacity: s.hlOp * (h.opacity / HIGHLIGHT_PEAK_29),
    dashArray: highlightDash,
    dashOffset: h.strokeDashoffset,
  };
}

function sceneNodes(ctx: LtMotionContext29): LtNode29[] {
  const g = geo(ctx.box);
  const rest = paint(g, LANDED, 1);
  const byId = new Map(rest.map((n) => [n.id, n]));
  const out: LtNode29[] = [];
  const add = (id: string, part: string, kind: LtNode29['kind'], extra: Partial<LtNode29>) => {
    const { id: _id, ...paintOf } = byId.get(id) ?? { id };
    out.push({ id, part, kind, rest: paintOf, ...extra });
  };
  add('p0', 'p0', 'line', { stroke: 'accent', strokeWidth: g.ruleW });
  add('p0-hl', 'p0', 'line', { stroke: 'text', strokeWidth: g.ruleW });
  g.cells.forEach((_, i) => {
    add(`p1-${i}`, 'p1', 'line', { stroke: 'accent', strokeWidth: ctx.box.px });
    add(`p1-hl-${i}`, 'p1', 'line', { stroke: 'text', strokeWidth: ctx.box.px });
    add(`p2-${i}`, 'p2', 'rect', {
      fill: 'ground',
      stroke: 'accent',
      strokeWidth: CELL_EDGE_PX_29 * ctx.box.px,
    });
  });
  return out;
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29) {
  const mode = modeOf(ctx);
  const g = geo(ctx.box);
  const calmMul = CALM_ORNAMENT_OP;

  if (phase === 'in' || phase === 'out') {
    const isIn = phase === 'in';
    const len = isIn ? IN_MS : OUT_MS;
    const t = authoredMs(mode, ms, len, isIn ? CALM_IN_MS_29 : CALM_OUT_MS_29);
    const nameK = isIn ? K.inName : K.outName;
    const roleK = isIn ? K.inRole : K.outRole;
    const name = mode === 'reduced' && isIn ? 1 : at(nameK, t);
    const role = mode === 'reduced' && isIn ? 1 : at(roleK, t);
    const native = nativeOf(name, role);
    if (mode === 'reduced') {
      // Landed frame in, a plain fade out: no construct, no detach.
      return { native, nodes: paint(g, LANDED, isIn ? 1 : at(nameK, t)) };
    }
    if (mode === 'calm') return { native, nodes: paint(g, LANDED, calmMul * name) };
    if (isIn) {
      return {
        native,
        nodes: paint(
          g,
          {
            ...LANDED,
            ruleSx: at(K.inRule, t),
            connSy: at(K.inConn, t),
            cellTy: at(K.inCell, t),
          },
          1,
        ),
      };
    }
    const d = paintDashDetach29(at(K.outDash, t), DASH_COUNT_29, DASH_DROP_PX_29 * g.px);
    return {
      native,
      nodes: paint(
        g,
        {
          ...LANDED,
          ruleOp: at(K.outRule, t),
          cellOp: at(K.outCell, t),
          dash: {
            dashArray: d.strokeDasharray,
            dashOffset: d.strokeDashoffset,
            transform: d.transform,
          },
        },
        1,
      ),
    };
  }

  if (phase === 'takeover') {
    const t = authoredMs(mode, ms, TAKEOVER_MS, CALM_TAKEOVER_MS_29);
    if (mode === 'reduced') return { native: nativeOf(1, 1), nodes: paint(g, LANDED, 1), fromWords: 0 };
    const to = at(K.toTo, t);
    const native = nativeOf(to, to);
    const fromWords = at(K.toFrom, t);
    if (mode === 'calm') return { native, nodes: paint(g, LANDED, calmMul), fromWords };
    const fromCentres = (ctx.from?.lines[0]?.words ?? []).map(centreX);
    const own = g.centres;
    const toMorph = at(K.toMorph, t);
    // The connectors start at the outgoing word centres: their colour goes from the outgoing look's with them.
    const fromInk = Math.min(1, Math.max(0, 1 - toMorph));
    // An outgoing band without words: the connectors start at this band's centres, where that band is drawn.
    const fromX = ctx.from?.x ?? 0;
    const morph = morphPoints29(
      toMorph,
      (fromCentres.length ? fromCentres : own.map((x) => x + fromX)).map((x) => ({ x, y: 0 })),
      own.map((x) => ({ x, y: 0 })),
    ).map((p) => p.x);
    // The rule, the connectors and the native panel are drawn from the first frame: they start where the outgoing
    // band is drawn (ctx.from x/y) and ease here with the endpoint morph (the connectors' x come from the outgoing
    // word centres, already there). The incoming cells stay on this band's words (opacity 0 until 80 ms).
    const lift = liftOf(ctx, toMorph);
    const placed: Geo = {
      ...g,
      ruleX: g.ruleX + lift.x,
      ruleY: g.ruleY + lift.y,
      connY1: g.connY1 + lift.y,
      connY2: g.connY2 + lift.y,
    };
    return {
      native: panelAt(ID, native, lift, ctx.box.px),
      fromWords,
      nodes: paint(placed, { ...LANDED, connX: morph, cellOp: at(K.toCell, t) }, 1).map((node) =>
        /^p1-\d+$/u.test(node.id) ? { ...node, fromInk } : node,
      ),
    };
  }

  // still: the landed ornament; the loop is only a highlight and never touches the words.
  const base = { native: nativeOf(1, 1) };
  if (mode === 'reduced') return { ...base, nodes: paint(g, LANDED, 1) };
  if (mode === 'calm') return { ...base, nodes: paint(g, LANDED, calmMul) };
  const t = ltLoopMs29(ms, LOOP_MS);
  return {
    ...base,
    nodes: paint(g, { ...LANDED, hl: at(K.loopHl, t), hlOp: at(K.loopOp, t) }, 1),
  };
}

export const wordCascadeSettle29: LtMotion29 = ltOutFromLoop29({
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
});
registerLtMotion29(wordCascadeSettle29);
