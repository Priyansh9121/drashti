/**
 * type-both ("Double impression"): two flat grounds are pressed (name, then role) over a faint depth face before
 * the ink reaches full opacity. No caret, no second text node, no sequential typing: words only fade natively.
 * Geometry: authored normalised part rects map onto the band (x by width, y by height).
 */
import {
  morphRect29,
  paintBlockErase29,
  paintHighlight29,
  paintPress29,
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
  type LtRect29,
} from '../kit/contract';
import {
  CALM_IN_MS_29,
  CALM_OUT_MS_29,
  CALM_TAKEOVER_MS_29,
  CELL_EDGE_PX_29,
  HIGHLIGHT_PEAK_29,
  PRESS_DEPTH_PX_29,
  at,
  authoredMs,
  highlightDash,
  keysOf,
  liftOf,
  modeOf,
  nativeOf,
  outline,
  panelAt,
  shaOf,
  translateOf,
} from '../kit/rw3a-kit';
import { ltOutFromLoop29 } from '../ground/out-from-loop';

const ID = 'type-both';
const K = {
  inName: keysOf(ID, 'in', 'p0', 'pressProgress'),
  inRole: keysOf(ID, 'in', 'p1', 'pressProgress'),
  inDepth: keysOf(ID, 'in', 'p2', 'opacity'),
  inNameFace: keysOf(ID, 'in', 'name', 'opacity'),
  inRoleFace: keysOf(ID, 'in', 'role', 'opacity'),
  outX: keysOf(ID, 'out', 'p2', 'translateXpx'),
  outY: keysOf(ID, 'out', 'p2', 'translateYpx'),
  outErase: keysOf(ID, 'out', 'p0+p1', 'blockErase'),
  outNameFace: keysOf(ID, 'out', 'name', 'opacity'),
  outRoleFace: keysOf(ID, 'out', 'role', 'opacity'),
  toMorph: keysOf(ID, 'takeover', 'shared.depth', 'boundsMorph'),
  toPress: keysOf(ID, 'takeover', 'to.p0+p1', 'pressProgress'),
  toFrom: keysOf(ID, 'takeover', 'from.words', 'opacity'),
  toTo: keysOf(ID, 'takeover', 'to.words', 'opacity'),
  loopHl: keysOf(ID, 'loop', 'p2.edge', 'highlightProgress'),
  loopOp: keysOf(ID, 'loop', 'p2.edge', 'opacity'),
};
const IN_MS = 700;
const OUT_MS = 420;
const TAKEOVER_MS = 600;
const LOOP_MS = 12000;
const CALM_ORNAMENT_OP = 0.1;
/** The depth face's landed opacity: the last authored 'in' key of p2. */
const DEPTH_REST_OP = 0.08;
const PART = {
  p0: { x: 0, y: 0.06, w: 0.92, h: 0.4 },
  p1: { x: 0.08, y: 0.62, w: 0.92, h: 0.25 },
  p2: { x: 0.02, y: 0.1, w: 0.96, h: 0.78 },
};
/** A part on the band; an outgoing band (ctx.from) carries its place in x, y, so its depth face stands there. */
const rectOf = (box: LtBox29, p: { x: number; y: number; w: number; h: number }): LtRect29 => ({
  x: (box.x ?? 0) + p.x * box.width,
  y: (box.y ?? 0) + p.y * box.height,
  width: p.w * box.width,
  height: p.h * box.height,
});

interface Geo {
  px: number;
  p0: LtRect29;
  p1: LtRect29;
  p2: LtRect29;
}
/**
 * The two grounds take their y and height from the measured line they sit behind, grown to its measured graphemes
 * (the font's full height: the tops and tails of Gujarati vowel signs reach past the line box) but never into the
 * other line's box, so the name and role grounds still meet at one edge; x/width stay authored.
 */
const onLine = (box: LtBox29, p: (typeof PART)['p0'], index: number): LtRect29 => {
  const r = rectOf(box, p);
  const line = box.lines[index];
  if (!line) return r;
  const above = box.lines[index - 1]?.rect;
  const below = box.lines[index + 1]?.rect;
  const lineFoot = line.rect.y + line.rect.height;
  const top = Math.max(
    Math.min(line.rect.y, ...line.graphemes.map((g) => g.y)),
    above ? Math.min(line.rect.y, above.y + above.height) : Number.NEGATIVE_INFINITY,
  );
  const bottom = Math.min(
    Math.max(lineFoot, ...line.graphemes.map((g) => g.y + g.height)),
    below ? Math.max(lineFoot, below.y) : Number.POSITIVE_INFINITY,
  );
  return { ...r, y: top, height: bottom - top };
};
const geo = (box: LtBox29): Geo => ({
  px: box.px,
  p0: onLine(box, PART.p0, 0),
  p1: onLine(box, PART.p1, 1),
  p2: rectOf(box, PART.p2),
});

interface State {
  press0: number;
  press1: number;
  depthOp: number;
  depthTx: number;
  depthTy: number;
  depthRect?: LtRect29;
  erase: number;
  hl: number;
  hlOp: number;
}
const LANDED: State = {
  press0: 1,
  press1: 1,
  depthOp: DEPTH_REST_OP,
  depthTx: 0,
  depthTy: 0,
  erase: 0,
  hl: 0,
  hlOp: 0,
};

function ground(g: Geo, id: string, r: LtRect29, press: number, erase: number, mul: number): LtNodeFrame29 {
  const p = paintPress29(press, PRESS_DEPTH_PX_29 * g.px);
  const e = paintBlockErase29(erase);
  return { id, opacity: p.opacity * mul, ...r, rx: 0, transform: p.transform, clipPath: e.clipPath };
}
function paint(g: Geo, s: State, mul: number): LtNodeFrame29[] {
  const depth = s.depthRect ?? g.p2;
  const h = paintHighlight29(s.hl);
  return [
    {
      id: 'p2',
      opacity: s.depthOp * mul,
      ...depth,
      rx: 0,
      transform: translateOf(s.depthTx * g.px, s.depthTy * g.px),
    },
    {
      id: 'p2-edge',
      opacity: s.hlOp * (h.opacity / HIGHLIGHT_PEAK_29),
      d: outline(depth, 0),
      dashArray: highlightDash,
      dashOffset: h.strokeDashoffset,
    },
    ground(g, 'p0', g.p0, s.press0, s.erase, mul),
    ground(g, 'p1', g.p1, s.press1, s.erase, mul),
  ];
}

function sceneNodes(ctx: LtMotionContext29): LtNode29[] {
  const g = geo(ctx.box);
  const rest = new Map(paint(g, LANDED, 1).map((n) => [n.id, n]));
  const out: LtNode29[] = [];
  const add = (id: string, part: string, kind: LtNode29['kind'], extra: Partial<LtNode29>) => {
    const { id: _id, ...paintOf } = rest.get(id) ?? { id };
    out.push({ id, part, kind, rest: paintOf, ...extra });
  };
  add('p2', 'p2', 'rect', { fill: 'accent' });
  add('p2-edge', 'p2', 'path', { stroke: 'text', strokeWidth: ctx.box.px });
  const edge = {
    fill: 'ground' as const,
    stroke: 'accent' as const,
    strokeWidth: CELL_EDGE_PX_29 * ctx.box.px,
  };
  add('p0', 'p0', 'rect', edge);
  add('p1', 'p1', 'rect', edge);
  return out;
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29) {
  const mode = modeOf(ctx);
  const g = geo(ctx.box);

  if (phase === 'in' || phase === 'out') {
    const isIn = phase === 'in';
    const t = authoredMs(mode, ms, isIn ? IN_MS : OUT_MS, isIn ? CALM_IN_MS_29 : CALM_OUT_MS_29);
    const nameK = isIn ? K.inNameFace : K.outNameFace;
    const roleK = isIn ? K.inRoleFace : K.outRoleFace;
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
          { ...LANDED, press0: at(K.inName, t), press1: at(K.inRole, t), depthOp: at(K.inDepth, t) },
          1,
        ),
      };
    }
    return {
      native,
      nodes: paint(
        g,
        { ...LANDED, depthTx: at(K.outX, t), depthTy: at(K.outY, t), erase: at(K.outErase, t) },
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
    if (mode === 'calm') return { native, nodes: paint(g, LANDED, CALM_ORNAMENT_OP), fromWords };
    const from = ctx.from ? rectOf(ctx.from, PART.p2) : g.p2;
    const press = at(K.toPress, t);
    const morph = at(K.toMorph, t);
    // The depth face starts as the outgoing one: its colour goes from the outgoing look's accent with it.
    const fromInk = Math.min(1, Math.max(0, 1 - morph));
    // The depth face (rectOf places it) and the native panel start where the outgoing band is drawn (ctx.from x/y)
    // and ease here with the depth's morph. The pressed grounds are the incoming ones (opacity 0 until 60 ms).
    return {
      native: panelAt(ID, native, liftOf(ctx, morph), ctx.box.px),
      fromWords,
      nodes: paint(
        g,
        { ...LANDED, press0: press, press1: press, depthRect: morphRect29(morph, from, g.p2) },
        1,
      ).map((node) => (node.id === 'p2' ? { ...node, fromInk } : node)),
    };
  }

  const base = { native: nativeOf(1, 1) };
  if (mode === 'reduced') return { ...base, nodes: paint(g, LANDED, 1) };
  if (mode === 'calm') return { ...base, nodes: paint(g, LANDED, CALM_ORNAMENT_OP) };
  const t = ltLoopMs29(ms, LOOP_MS);
  return { ...base, nodes: paint(g, { ...LANDED, hl: at(K.loopHl, t), hlOp: at(K.loopOp, t) }, 1) };
}

export const typeBoth29: LtMotion29 = ltOutFromLoop29({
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
registerLtMotion29(typeBoth29);
