/**
 * swap-cross (rework): two independent blank reading planes settle beneath a straight upper rail, hung on abstract
 * connectors. Parts: p0 rail, p1 connectors, p2 name plane, p3 role plane. Keyframes come from the pinned JSON data;
 * only geometry the JSON leaves open is a named constant below. Words stay native and never rotate.
 */
import { paintBoundsMorph29, paintConnectorMorph29, type Rect29 } from '../lower-third-rework-lt4-paint-29';
import {
  registerRw4,
  rw4FromOffset,
  rw4LineWidth,
  rw4Moved,
  rw4PartRect,
  rw4Points,
  rw4Rotate,
  rw4RectPts,
  type Pt,
  type Rw4Node,
} from './rw4-kit';

/** Not in the JSON: how many connectors p1 draws (the part only gives its bounds). */
export const SWAP_CROSS_CONNECTORS = 4;
/** Not in the JSON: connector stroke, 1080p px. */
export const SWAP_CROSS_CONNECTOR_PX = 2;
/** Not in the JSON: length of one reflected rail segment, as a fraction of the drawn rail. */
export const SWAP_CROSS_SEGMENT_LENGTH = 0.08;
/** Not in the JSON: the loop's segments are drawn in the text ink so they read as reflections on the accent rail. */
export const SWAP_CROSS_SEGMENT_INK = 'text';
/** Not in the JSON: the planes hinge about their own centre; out flattens them onto their bottom edge. */
export const SWAP_CROSS_FLATTEN_EDGE = 'bottom';

interface State {
  railScale: number;
  railOp: number;
  segOp: number;
  segPos: number;
  connScale: number;
  /** Connector x positions override (takeover); null = this item's own. */
  connXs: readonly number[] | null;
  railRect: Rect29 | null;
  rot2: number;
  rot3: number;
  sy2: number;
  sy3: number;
  /** Takeover only: how far the planes and the connector ends still stand toward the outgoing band's place, band px. */
  off?: Pt;
  /** Takeover only: the outgoing look's share of the rail's (and its segments') colour, 0..1. */
  railFromInk?: number;
  /** Takeover only: the outgoing look's share of the connectors' colour, 0..1. */
  connFromInk?: number;
}

const unit = (n: number): number => Math.min(1, Math.max(0, n));

const ownXs = (x: number, w: number): number[] =>
  Array.from({ length: SWAP_CROSS_CONNECTORS }, (_, i) => x + (w * i) / (SWAP_CROSS_CONNECTORS - 1));

export const swapCross29 = registerRw4<State>({
  id: 'swap-cross',
  state(phase, ms, ctx, v, item) {
    const box = ctx.box;
    const base: State = {
      railScale: 1,
      railOp: 1,
      segOp: 0,
      segPos: 0,
      connScale: 1,
      connXs: null,
      railRect: null,
      rot2: 0,
      rot3: 0,
      sy2: 1,
      sy3: 1,
    };
    const loopOp = v('loop', 'p0', 'opacity', 0, 1);
    const loopPos = (t: number) => v('loop', 'p0', 'highlightProgress', t, 0);
    if (phase === 'loop') return { ...base, segOp: v('loop', 'p0', 'opacity', ms, 1), segPos: loopPos(ms) };
    if (phase === 'in') {
      const railScale = v('in', 'p0', 'scaleX', ms, 1);
      return {
        ...base,
        railScale,
        // the segments only exist on the drawn rail: they fade in with it
        segOp: loopOp * railScale,
        rot2: v('in', 'p2', 'rotateZdeg', ms, 0),
        rot3: v('in', 'p3', 'rotateZdeg', ms, 0),
      };
    }
    if (phase === 'out') {
      const railOp = v('out', 'p0', 'opacity', ms, 1);
      return {
        ...base,
        railOp,
        segOp: loopOp * railOp,
        connScale: v('out', 'p1', 'scaleY', ms, 1),
        sy2: v('out', 'p2', 'scaleY', ms, 1),
        sy3: v('out', 'p3', 'scaleY', ms, 1),
      };
    }
    // takeover: the retained rail's bounds and the connector spacing remap from the outgoing band to this item's own
    const own = rw4PartRect(item, 'p0', box);
    const from = ctx.from ?? box;
    const fr = rw4PartRect(item, 'p0', from);
    const railMorph = v('takeover', 'shared.rail', 'boundsMorph', ms, 1);
    const railRect = paintBoundsMorph29(
      railMorph,
      [fr.x, fr.y, fr.width, fr.height],
      [own.x, own.y, own.width, own.height],
    );
    const p1 = rw4PartRect(item, 'p1', box);
    const p1f = rw4PartRect(item, 'p1', from);
    const connMorph = v('takeover', 'to.p1', 'connectorMorph', ms, 1);
    const morph = paintConnectorMorph29(connMorph, ownXs(p1f.x, p1f.width), ownXs(p1.x, p1.width), 0, 1);
    return {
      ...base,
      segOp: loopOp,
      railRect,
      connXs: morph ? morph.xs : null,
      // the planes and the connector ends start where the outgoing band is drawn and come home with the connectors
      off: rw4FromOffset(ctx, connMorph),
      // the retained rail and connectors start as the outgoing ones: their colour goes from the outgoing look's with them
      railFromInk: unit(1 - railMorph),
      connFromInk: unit(1 - connMorph),
      rot2: v('takeover', 'to.p2', 'rotateZdeg', ms, 0),
      rot3: v('takeover', 'to.p3', 'rotateZdeg', ms, 0),
    };
  },
  nodes(s, ctx, item) {
    const box = ctx.box;
    const r0 =
      s.railRect ??
      ((): Rect29 => {
        const r = rw4PartRect(item, 'p0', box);
        return [r.x, r.y, r.width, r.height];
      })();
    const railW = rw4LineWidth(item.parts.find((p) => p.id === 'p0')?.height ?? 0, box);
    const yRail = r0[1] + r0[3] / 2;
    const drawn = r0[2] * s.railScale;
    const sl = drawn * SWAP_CROSS_SEGMENT_LENGTH;
    const reach = Math.max(0, drawn - sl);
    const out: Rw4Node[] = [];
    const off: Pt = s.off ?? [0, 0];

    const plane = (id: string, rot: number, sy: number): Rw4Node => {
      const r = rw4Moved(rw4PartRect(item, id, box), off);
      // flatten onto the bottom edge: scaleY about y + height
      const h = r.height * sy;
      const flat = { x: r.x, y: r.y + r.height - h, width: r.width, height: h };
      const centre = [flat.x + flat.width / 2, flat.y + flat.height / 2] as const;
      return {
        id,
        part: id,
        kind: 'polygon',
        fill: 'ground',
        paint: { points: rw4Points(rw4Rotate(rw4RectPts(flat), rot, centre)), opacity: 1 },
      };
    };
    out.push(plane('p2', s.rot2, s.sy2), plane('p3', s.rot3, s.sy3));

    const c = rw4PartRect(item, 'p1', box);
    const xs = s.connXs ?? ownXs(c.x, c.width);
    xs.forEach((x, i) =>
      out.push({
        id: `p1-${String(i)}`,
        part: 'p1',
        kind: 'line',
        stroke: 'accent',
        strokeWidth: SWAP_CROSS_CONNECTOR_PX * box.px,
        // connectors shorten toward the rail
        paint: {
          x1: x,
          y1: c.y + off[1],
          x2: x,
          y2: c.y + c.height * s.connScale + off[1],
          opacity: s.connScale > 0 ? 1 : 0,
          ...(s.connFromInk !== undefined && { fromInk: s.connFromInk }),
        },
      }),
    );

    out.push({
      id: 'p0',
      part: 'p0',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: railW,
      paint: {
        x1: r0[0],
        y1: yRail,
        x2: r0[0] + drawn,
        y2: yRail,
        opacity: s.railOp,
        ...(s.railFromInk !== undefined && { fromInk: s.railFromInk }),
      },
    });
    // two reflected segments drift along the rail, mirrored
    for (const [i, mirrored] of [false, true].entries()) {
      const a = mirrored ? r0[0] + drawn - sl - reach * s.segPos : r0[0] + reach * s.segPos;
      out.push({
        id: `p0-seg-${String(i)}`,
        part: 'p0',
        kind: 'line',
        stroke: SWAP_CROSS_SEGMENT_INK,
        strokeWidth: railW,
        paint: {
          x1: a,
          y1: yRail,
          x2: a + sl,
          y2: yRail,
          opacity: s.segOp,
          ...(s.railFromInk !== undefined && { fromInk: s.railFromInk }),
        },
      });
    }
    return out;
  },
});
