import {
  morphPoints29,
  morphRect29,
  morphRects29,
  paintBlockErase29,
  paintBranch29,
  paintCellToDot29,
  paintDashDetach29,
  paintDotToCell29,
  paintDraw29,
  paintErase29,
  paintHighlight29,
  paintJointSplit29,
  paintPress29,
  paintRelay29,
  paintRotateX29,
  type Point29,
  type Rect29,
} from './lower-third-rework-painters-29-rw3';
import { reworkSnapshot29 } from './lower-third-rework-29-rw3';
import { reworkPaintTracks29 } from './lower-third-rework-paint-29-rw3';
import type { ReworkMode29 } from './lower-third-rework-29-rw3';
import type { ReworkDesign29, ReworkPhase29 } from './lower-third-rework-types-29-rw3';

/** Native geometry the view supplies for one authored target (from layout commit; the view owns the measuring). */
export interface ReworkGeometry29 {
  readonly rect?: Rect29;
  readonly cells?: readonly Rect29[];
  readonly from?: readonly Rect29[];
  readonly to?: readonly Rect29[];
  readonly points?: { readonly from: readonly Point29[]; readonly to: readonly Point29[] };
  readonly dot?: { readonly centre: Point29; readonly radius: number; readonly cellRadius: number };
  readonly joint?: { readonly centre: Point29; readonly dashLength: number; readonly travel: number };
}

export type ReworkOutput29 = unknown;
/** Channel -> pure painter. Every unpainted rework property of the five items has one. */
export const REWORK_CHANNEL_PAINTERS_29: Readonly<
  Record<string, (value: number, geometry: ReworkGeometry29) => ReworkOutput29>
> = {
  rotateXdeg: (v) => paintRotateX29(v),
  drawProgress: (v) => paintDraw29(v),
  eraseProgress: (v) => paintErase29(v),
  dashDetach: (v) => paintDashDetach29(v),
  dotToCell: (v, g) =>
    g.dot && g.rect && paintDotToCell29(v, g.dot.centre, g.dot.radius, g.rect, g.dot.cellRadius),
  cellToDot: (v, g) =>
    g.dot && g.rect && paintCellToDot29(v, g.dot.centre, g.dot.radius, g.rect, g.dot.cellRadius),
  pressProgress: (v) => paintPress29(v),
  blockErase: (v) => paintBlockErase29(v),
  jointSplit: (v, g) => g.joint && paintJointSplit29(v, g.joint.centre, g.joint.dashLength, g.joint.travel),
  boundsMorph: (v, g) => g.from?.[0] && g.to?.[0] && morphRect29(v, g.from[0], g.to[0]),
  wordBoundsMorph: (v, g) => g.from && g.to && morphRects29(v, g.from, g.to),
  graphemeContourMorph: (v, g) => g.from && g.to && morphRects29(v, g.from, g.to),
  endpointMorph: (v, g) => g.points && morphPoints29(v, g.points.from, g.points.to),
  contourHighlight: (v) => paintHighlight29(v),
  highlightProgress: (v) => paintHighlight29(v),
  relayProgress: (v, g) => paintRelay29(v, g.cells?.length ?? 1),
  branchProgress: (v) => paintBranch29(v),
};

/**
 * Sample every unpainted-by-template channel of a phase at `ms` and run its painter.
 * Keys are `"<target>|<property>"`. A channel whose geometry is missing yields `undefined` (never a guessed box).
 */
export function reworkChannelOutputs29(
  design: ReworkDesign29,
  phase: ReworkPhase29,
  ms: number,
  geometry: (target: string, property: string) => ReworkGeometry29,
  mode: ReworkMode29 = 'full',
): ReadonlyMap<string, ReworkOutput29> {
  const values = reworkSnapshot29(design, phase, ms, mode),
    out = new Map<string, ReworkOutput29>();
  for (const track of reworkPaintTracks29(design, phase).unpainted) {
    const key = `${track.target}|${track.property}`,
      value = values.get(key),
      painter = REWORK_CHANNEL_PAINTERS_29[track.property];
    if (value === undefined) continue;
    out.set(key, painter?.(value, geometry(track.target, track.property)));
  }
  return out;
}
