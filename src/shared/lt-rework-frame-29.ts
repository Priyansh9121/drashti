import type { ReworkItem29 } from './lt-rework-scene-29';
import type { ReworkPhaseName29 } from './lt-rework-tracks-29';
import { reworkPoseAt29 } from './lt-rework-tracks-29';
import {
  arcPath29,
  boundaryMapMorph29,
  centreMorph29,
  curveFlatten29,
  dashPaint29,
  depositClip29,
  drainToBottom29,
  mergeToRibbon29,
  pathMorph29,
  radiusScale29,
  relayChain29,
  relayTravel29,
  spacingMorph29,
  wordBoundaryPoint29,
  type DashPaint29,
  type Pt29,
  type Rect29,
} from './lt-rework-painters-29';

/** One scene node, fully painted for a phase and time. Only the fields a channel touched are present. */
export interface PaintedNode29 {
  readonly id: string;
  readonly opacity: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly origin?: 'left' | 'right';
  readonly strokeProgress?: number;
  readonly dash?: DashPaint29;
  readonly d?: string;
  readonly clipPath?: string;
  readonly rect?: Rect29;
  readonly ellipse?: { readonly cx: number; readonly cy: number; readonly rx: number; readonly ry: number };
  readonly point?: Pt29;
}
export interface ReworkFrame29 {
  readonly id: string;
  readonly phase: ReworkPhaseName29;
  readonly ms: number;
  readonly nodes: readonly PaintedNode29[];
  /** Outgoing words' opacity (takeover only; 1 otherwise is not implied, it is simply absent). */
  readonly fromWords?: number;
}
/** What the incoming design's geometry is, for takeover morphs; absent means "same as this scene". */
export interface ReworkIncoming29 {
  readonly points?: Readonly<Record<string, readonly Pt29[]>>;
  readonly centres?: Readonly<Record<string, Pt29>>;
  readonly xs?: Readonly<Record<string, readonly number[]>>;
}

/** The full painted frame for an item at a phase and time (ms into the phase; the loop wraps). Pure. */
export function reworkFrame29(
  item: ReworkItem29,
  phase: ReworkPhaseName29,
  ms: number,
  incoming: ReworkIncoming29 = {},
): ReworkFrame29 {
  const pose = reworkPoseAt29(item.design, phase, ms);
  const nodeById = new Map(item.scene.nodes.map((node) => [node.id, node]));
  const get = (keys: readonly string[]): number | undefined => {
    for (const key of keys) {
      const value = pose.get(key);
      if (value !== undefined) return value;
    }
    return undefined;
  };
  const wordOpacity = (slot: number): number =>
    get(phase === 'takeover' ? ['to.words.opacity'] : [slot === 0 ? 'name.opacity' : 'role.opacity']) ??
    (phase === 'out' ? 0 : 1);
  const partNodes = (part: string) =>
    [...item.refs].filter(([, ref]) => ref.part === part).map(([id, ref]) => ({ id, ref }));
  const nodes: PaintedNode29[] = [];
  for (const node of item.scene.nodes) {
    const ref = item.refs.get(node.id);
    if (!ref) continue;
    if (!ref.part) {
      const slot = node.kind === 'text' ? node.slot : node.id === 'ground-0' ? 0 : 1;
      const words = wordOpacity(slot);
      nodes.push({
        id: node.id,
        opacity: node.kind === 'text' ? words : phase === 'out' ? words : 1,
        scaleX: 1,
        scaleY: 1,
      });
      continue;
    }
    // Instanced targets are authored as p0[*12] (count) or p0[*word]; scalar ones as p0.
    const keyBases =
      ref.count > 1 ? [`${ref.part}[*${String(ref.count)}]`, `${ref.part}[*word]`] : [ref.part];
    const toBases = keyBases.map((b) => `to.${b}`);
    const ch = (prop: string): number | undefined =>
      get([...keyBases, ...(phase === 'takeover' ? toBases : [])].map((b) => `${b}.${prop}`));
    let out: PaintedNode29 = {
      id: node.id,
      opacity: ch('opacity') ?? 1,
      scaleX: ch('scaleX') ?? 1,
      scaleY: ch('scaleY') ?? 1,
    };
    const origin = item.geometry.origins?.[node.id];
    if (origin) out = { ...out, origin };
    const draw = ch('drawProgress'),
      erase = ch('eraseProgress');
    if (draw !== undefined) out = { ...out, strokeProgress: draw };
    if (erase !== undefined) out = { ...out, strokeProgress: 1 - erase };
    const points = node.kind === 'polyline' ? node.points : undefined;
    if (points) {
      const morph = get([
        'shared.contour.pathMorph',
        'shared.path.pathMorph',
        'shared.relay.boundaryMapMorph',
      ]);
      const target = incoming.points?.[node.id] ?? points;
      const bmm = get(['shared.relay.boundaryMapMorph']);
      if (bmm !== undefined) out = { ...out, d: boundaryMapMorph29(points, target, bmm) };
      else if (morph !== undefined) out = { ...out, d: pathMorph29(points, target, morph) };
      const flat = ch('curveFlatten');
      if (flat !== undefined) out = { ...out, d: curveFlatten29(points, item.geometry.baselineY ?? 0, flat) };
    }
    const dashP = ch('dashProgress') ?? ch('highlightProgress');
    if (dashP !== undefined)
      out = { ...out, dash: dashPaint29(dashP, ch('dashOpacity') ?? ch('highlightOpacity') ?? 1) };
    if (node.kind === 'ellipse') {
      let e = { cx: node.cx, cy: node.cy, rx: node.rx, ry: node.ry };
      const arc = ch('arcProgress');
      if (arc !== undefined) {
        const a = item.geometry.arc ?? { startDeg: 0, sweepDeg: 90 };
        out = { ...out, d: arcPath29(e, a.startDeg, a.sweepDeg, arc) };
      }
      const rs = ch('radiusScale');
      if (rs !== undefined) e = { ...e, ...radiusScale29(e.rx, e.ry, rs) };
      const cm = get(['shared.ellipse.centreMorph']);
      if (cm !== undefined) {
        const [cx, cy] = centreMorph29([e.cx, e.cy], incoming.centres?.[node.id] ?? [e.cx, e.cy], cm);
        e = { ...e, cx, cy };
      }
      if (ref.count > 1) {
        const r = ch('relayProgress');
        if (r !== undefined) {
          const max = ch('maxOpacity');
          const lit =
            phase === 'loop'
              ? relayTravel29(ref.index, ref.count, r, max ?? 1)
              : relayChain29(ref.index, ref.count, r);
          out = { ...out, opacity: out.opacity * lit };
        } else if (ch('maxOpacity') !== undefined)
          out = { ...out, opacity: out.opacity * (ch('maxOpacity') ?? 1) };
        const sm = get(['shared.points.spacingMorph']);
        if (sm !== undefined) {
          const xs = item.scene.nodes.flatMap((n) =>
            item.refs.get(n.id)?.part === ref.part && n.kind === 'ellipse' ? [n.cx] : [],
          );
          const moved = spacingMorph29(xs, incoming.xs?.[ref.part] ?? xs, sm);
          if (moved) e = { ...e, cx: moved[ref.index] ?? e.cx };
        }
      }
      out = { ...out, ellipse: e };
      const loopOpacity = phase === 'loop' ? ch('opacity') : undefined;
      if (loopOpacity !== undefined) out = { ...out, opacity: loopOpacity };
    }
    if (node.kind === 'rect') {
      let r: Rect29 = { x: node.x, y: node.y, width: node.width, height: node.height };
      const drain = ch('drainToBottom');
      if (drain !== undefined) {
        const rule = partNodes('p2')[0];
        const ruleNode = rule ? nodeById.get(rule.id) : undefined;
        if (ruleNode?.kind === 'polyline') {
          const y = ruleNode.points[0]?.[1] ?? r.y + r.height;
          r = drainToBottom29(r, { x: r.x, y, width: r.width, height: ruleNode.strokeWidth ?? 1 }, drain);
        }
      }
      const merge = ch('mergeToRibbon');
      if (merge !== undefined && item.geometry.ribbon) r = mergeToRibbon29(r, item.geometry.ribbon, merge);
      const dep = ch('depositProgress');
      if (dep !== undefined) out = { ...out, clipPath: depositClip29(dep) };
      out = { ...out, rect: r };
    }
    const wb = ch('wordBoundaryProgress');
    if (wb !== undefined && node.kind === 'ellipse') {
      const xs = [
        ...new Set(
          item.scene.nodes.flatMap((n) =>
            item.refs.get(n.id)?.part === 'p0' && n.kind === 'rect' ? [n.x, n.x + n.width] : [],
          ),
        ),
      ].sort((a, b) => a - b);
      const point = wordBoundaryPoint29(xs, node.cy, wb);
      if (point)
        out = {
          ...out,
          point,
          ellipse: {
            ...(out.ellipse ?? { cx: 0, cy: 0, rx: node.rx, ry: node.ry }),
            cx: point[0],
            cy: point[1],
          },
        };
    }
    nodes.push(out);
  }
  const fromWords = get(['from.words.opacity']);
  return { id: item.design.id, phase, ms, nodes, ...(fromWords === undefined ? {} : { fromWords }) };
}
